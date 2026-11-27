import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { camVideo } from '../playwright.config';
import pkg from '../package.json' with { type: 'json' };
import { appStore } from '../src/lib/landing';

const { version } = pkg;

// The pages count visits on tj.appsdata.org; tests load the counter but do not report to it.
test.beforeEach(async ({ context }) => {
	await context.route('https://tj.appsdata.org/api/track*', (route) =>
		route.fulfill({ status: 204 })
	);
});

const pages = [
	['/', 'Lumen Code', 'Send files'],
	['/send', 'Send a file — Lumen Code', 'Choose file'],
	['/recv', 'Receive a file — Lumen Code', 'Open camera'],
	['/zh', 'Lumen Code：不联网，也能传文件', '不联网，'],
	['/zh/send', '发送文件 — Lumen Code', '选择文件'],
	['/zh/recv', '接收文件 — Lumen Code', '打开相机'],
	['/privacy', 'Privacy Policy — Lumen Code', 'never uploaded to our servers'],
	['/terms', 'Terms of Service — Lumen Code', 'MIT License'],
	['/zh/privacy', '隐私政策 — Lumen Code', '不会上传到我们的服务器'],
	['/zh/terms', '服务条款 — Lumen Code', 'MIT 许可证']
] as const;

// Search engines and the first paint read the HTML as served: the words must be in it.
for (const [url, title, text] of pages) {
	test(`prerendered ${url}: title, words, language versions, version`, async ({ request }) => {
		const html = await (await request.get(url)).text();
		expect(html).toContain(`<title>${title}`);
		expect(html).toContain(text);
		expect(html).toContain(`<html lang="${url.startsWith('/zh') ? 'zh-CN' : 'en'}"`);
		expect(html).toMatch(/rel="canonical" href="https:\/\/lumencode\.link[^"]*"/);
		expect(html).toContain('hreflang="x-default"');
		expect(html).toContain(
			'<script src="https://tj.appsdata.org/api/script.js" data-site-id="b9594b9f1c70" defer></script>'
		);
		if (url === '/' || url === '/zh') {
			expect(html).not.toContain('data-build');
		} else {
			// the version as in the apps: "1.0.0 · 1a2b3c4 · date"
			expect(html).toMatch(
				new RegExp(`data-build[^>]*>[^<]*${version.replaceAll('.', '\\.')} · [0-9a-f]{7}`)
			);
		}
	});
}

test('home page: pricing, the App Store link, the transfer illustration', async ({ page }) => {
	for (const url of ['/', '/zh']) {
		await page.goto(url);
		const pricing = page.locator('#pricing');
		await expect(pricing.locator('.plan')).toHaveCount(2);
		await expect(pricing.locator('.plan.featured .price')).toContainText('US$2.99');
		await expect(pricing.locator('a.store')).toHaveText(['App Store']);
		await expect(pricing.locator('a.store')).toHaveAttribute('href', appStore('site-pricing'));
		await expect(page.locator('.hero-visual svg[role="img"]')).toBeVisible();
	}
});

test('home page: each app links where to get it', async ({ page }) => {
	await page.goto('/zh');
	const cards = page.locator('#apps li.card');
	await expect(cards).toHaveCount(4);
	await expect(cards.nth(0).locator('a.store')).toHaveText(['发送文件', '接收']);
	await expect(cards.nth(0).locator('a.store').first()).toHaveAttribute('href', '/zh/send');
	await expect(cards.nth(1).locator('a.store')).toHaveText(['App Store']);
	await expect(cards.nth(1).locator('a.store')).toHaveAttribute('href', appStore('site-apps'));
	await expect(cards.nth(2).locator('a.store')).toHaveText(['下载 APK']);
	await expect(cards.nth(2).locator('a.store')).toHaveAttribute(
		'href',
		`https://github.com/mondaylabsltd/lumen-code/releases/download/v${pkg.version}/LumenCode-${pkg.version}-android.apk`
	);
	const files = await cards
		.nth(3)
		.locator('a.store')
		.evaluateAll((as) => as.map((a) => a.getAttribute('href')));
	const v = pkg.version;
	expect(files).toEqual(
		[
			'macos-universal.dmg',
			'windows-x86_64.zip',
			'linux-x86_64.tar.gz',
			'linux-aarch64.tar.gz'
		].map(
			(f) =>
				`https://github.com/mondaylabsltd/lumen-code/releases/download/v${v}/LumenCode-${v}-${f}`
		)
	);
});

test('the home page links the privacy policy and the terms, in its language', async ({ page }) => {
	await page.goto('/zh');
	await page.click('footer >> text=隐私政策');
	await expect(page).toHaveURL(/\/zh\/privacy$/);
	await expect(page.locator('h1')).toHaveText('隐私政策');
	await page.click('footer >> text=服务条款');
	await expect(page).toHaveURL(/\/zh\/terms$/);
	await page.click('#lang');
	await expect(page).toHaveURL(/:4173\/terms$/);
	await expect(page.locator('h1')).toHaveText('Terms of Service');
});

test('the content security policy: no violations while sending and receiving', async ({ page }) => {
	const violations: string[] = [];
	await page.exposeFunction('cspViolation', (v: string) => violations.push(v));
	await page.addInitScript(() =>
		document.addEventListener('securitypolicyviolation', (e) =>
			(window as unknown as { cspViolation(v: string): void }).cspViolation(
				`${e.violatedDirective} ${e.blockedURI}`
			)
		)
	);
	for (const url of ['/', '/zh/privacy', '/send?demo=20000', '/recv']) {
		await page.goto(url);
		await page.waitForTimeout(800);
	}
	const csp = await page
		.locator('meta[http-equiv="content-security-policy"]')
		.getAttribute('content');
	expect(csp).toContain(
		"script-src 'self' 'wasm-unsafe-eval' https://tj.appsdata.org/api/script.js"
	);
	expect(violations).toEqual([]);
});

test('sitemap lists every page in both languages; robots points to it', async ({ request }) => {
	const xml = await (await request.get('/sitemap.xml')).text();
	expect(xml.match(/<loc>/g)?.length).toBe(10);
	expect(await (await request.get('/robots.txt')).text()).toContain(
		'Sitemap: https://lumencode.link/sitemap.xml'
	);
	expect((await request.get('/no-such-page')).status()).toBe(404);
});

function collectErrors(page: Page) {
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
	return errors;
}

for (const [engine, lang] of [
	['wasm', 'en'],
	['js', 'zh']
] as const) {
	test(`receiver (${engine}, ${lang}): the fake camera delivers the file intact`, async ({
		page
	}) => {
		const errors = collectErrors(page);
		const want = createHash('sha256')
			.update(readFileSync(camVideo + '.src'))
			.digest('hex');
		await page.goto(`${lang === 'zh' ? '/zh' : ''}/recv?engine=${engine}`);
		await page.click('#startBtn');
		await expect(page.locator('#done')).toBeVisible({ timeout: 90_000 });
		const got = await page.evaluate(async () => {
			const href = (document.getElementById('saveBtn') as HTMLAnchorElement).href;
			const b = await (await fetch(href)).arrayBuffer();
			return [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))]
				.map((x) => x.toString(16).padStart(2, '0'))
				.join('');
		});
		expect(got).toBe(want);
		// the file card: the numbers start folded; Save comes first, full width, on a phone's first screen
		await expect(page.locator('#statsBtn')).toHaveAttribute('aria-expanded', 'false');
		await expect(page.locator('#doneStats')).toBeHidden();
		await page.setViewportSize({ width: 390, height: 844 });
		const save = (await page.locator('#saveBtn').boundingBox())!;
		const actions = (await page.locator('.file-actions').boundingBox())!;
		expect(Math.abs(save.width - actions.width)).toBeLessThan(1);
		expect(save.width).toBeGreaterThan(300);
		expect(save.y + save.height).toBeLessThanOrEqual(844);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
			390
		);
		await page.click('#statsBtn');
		await expect(page.locator('#doneStats')).toBeVisible();
		await expect(page.locator('#doneStats')).toContainText(engine.toUpperCase());
		expect(errors).toEqual([]);
	});
}

test('home page explains transfers with a static illustration', async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto('/');
	await expect(page.getByRole('img', { name: /Transfer illustration:/ })).toBeVisible();
	await expect(
		page.locator('.hero-visual canvas, .hero-visual img, .hero-visual animate')
	).toHaveCount(0);
	expect(errors).toEqual([]);
});

test('sender: typed text becomes moving frames', async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto('/send');
	await page.click('#srcTabs [data-v="text"]');
	await page.fill('#textInput', 'Lumen Code browser test ' + 'x'.repeat(5000));
	await page.click('#textSend');
	await page.click('#flashPlay'); // first code: the photosensitivity warning
	await expect(page.locator('#codewrap')).toBeVisible();
	await expect
		.poll(() => page.evaluate(() => (document.getElementById('code') as HTMLCanvasElement).width))
		.toBeGreaterThan(100);
	expect(errors).toEqual([]);
});

test('the first code waits for the photosensitivity warning; later codes play at once', async ({
	page
}) => {
	await page.goto('/send?demo=20000');
	const ask = page.locator('.flash-ask');
	await expect(ask).toBeVisible();
	await expect(ask).toContainText('60');
	await expect(page.locator('#playBtn')).toHaveAttribute('data-state', 'paused');
	await expect(page.locator('#playBtn')).toHaveAttribute('aria-label', 'Play');
	await page.click('#flashPlay');
	await expect(ask).toHaveCount(0);
	await expect(page.locator('#playBtn')).toHaveAttribute('data-state', 'playing');
	await expect(page.locator('#playBtn')).toHaveAttribute('aria-label', 'Pause');
	await page.goto('/zh/send?demo=20000');
	await expect(page.locator('#codewrap')).toBeVisible();
	await expect(page.locator('#playBtn')).toHaveAttribute('data-state', 'playing');
	await expect(page.locator('#playBtn')).toHaveAttribute('aria-label', '暂停');
	await expect(ask).toHaveCount(0);
});

test('a text send names the text in the bar, never shows it', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('lumen.flashOk', '1'));
	await page.goto('/send');
	await page.click('#srcTabs [data-v="text"]');
	await page.fill('#textInput', 'wifi password is hunter2');
	await page.click('#textSend');
	await expect(page.locator('#fileName')).toHaveText('Text');
	await expect(page.locator('#bar')).not.toContainText('hunter2');
	await page.click('#setBtn');
	await expect(page.locator('#settings')).not.toContainText('hunter2');
});

test('sender keys: Space pauses and plays, Esc closes the settings and leaves the code', async ({
	page
}) => {
	await page.goto('/send?demo=20000');
	await page.keyboard.press('Space'); // the warning card: Space means "play"
	await expect(page.locator('.flash-ask')).toHaveCount(0);
	const play = page.locator('#playBtn');
	await expect(play).toHaveAttribute('data-state', 'playing');
	await page.keyboard.press('Space');
	await expect(play).toHaveAttribute('data-state', 'paused');
	await page.click('#setBtn');
	await expect(page.locator('#settings')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.locator('#settings')).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(page.locator('#codewrap')).toBeVisible();
});

// Real phones showed it: anything over a corner of the code stops the receiver. The bar and the
// settings take their own space; the code fits in what is left, whole, with its quiet zone.
type Box = { x: number; y: number; width: number; height: number };
const overlap = (a: Box, b: Box) =>
	a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
for (const [device, viewport, mobile] of [
	['phone', { width: 390, height: 844 }, true],
	['phone, landscape', { width: 844, height: 390 }, true],
	['desktop', { width: 1280, height: 800 }, false]
] as const) {
	test.describe(`sender on a ${device}`, () => {
		test.use({ viewport, isMobile: mobile, hasTouch: mobile });
		test('the controls never cover the code, settings closed or open', async ({ page }) => {
			await page.addInitScript(() => localStorage.setItem('lumen.flashOk', '1'));
			await page.goto('/send?demo=20000');
			const clear = async () => {
				const code = await page.locator('#code').boundingBox();
				const bar = await page.locator('#bar').boundingBox();
				const open = await page.locator('#settings').count();
				const settings = open ? await page.locator('#settings').boundingBox() : null;
				if (!code || !bar || (open && !settings)) return 'not laid out';
				if (code.x < 0 || code.y < 0 || code.x + code.width > viewport.width)
					return 'code off screen';
				if (overlap(code, bar)) return 'bar over the code';
				if (settings && overlap(code, settings)) return 'settings over the code';
				return 'clear';
			};
			await expect.poll(clear).toBe('clear');
			const closed = (await page.locator('#code').boundingBox())!;
			await page.click('#setBtn');
			await expect(page.locator('#settings')).toBeVisible();
			await expect.poll(clear).toBe('clear');
			// the code made room for the settings, and gets it back when they close
			const area = async () => {
				const b = (await page.locator('#code').boundingBox())!;
				return Math.round(b.width * b.height);
			};
			expect(await area()).toBeLessThan(closed.width * closed.height);
			await page.click('#setBtn');
			await expect(page.locator('#settings')).toHaveCount(0);
			await expect.poll(clear).toBe('clear');
			await expect.poll(area).toBe(Math.round(closed.width * closed.height));
			// one row, no horizontal scroll
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
				viewport.width
			);
			const bar = (await page.locator('#bar').boundingBox())!;
			expect(bar.height).toBeLessThanOrEqual(64); // one row: 44 px buttons and a little padding
		});
	});
}

test('receiver: the engine switch is under Details, folded at first, then remembered', async ({
	page
}) => {
	await page.goto('/recv?engine=wasm');
	await page.click('#startBtn');
	await expect(page.locator('#hud')).toBeVisible();
	await expect(page.locator('#segEngine')).toHaveCount(0);
	await expect(page.locator('#detailsBtn')).toHaveAttribute('aria-expanded', 'false');
	await page.click('#detailsBtn');
	await page.click('#segEngine [data-v="js"]');
	await expect(page.locator('#segEngine [data-v="js"]')).toHaveAttribute('aria-pressed', 'true');
	await expect(page.locator('#mCell')).toBeVisible();
	await expect(page.locator('#mOk')).toBeVisible();
	await page.goto('/recv');
	await page.click('#startBtn');
	await expect(page.locator('#segEngine [data-v="js"]')).toHaveAttribute('aria-pressed', 'true');
});

test.describe('languages', () => {
	test('a saved choice opens the other language before anything is drawn', async ({ page }) => {
		await page.goto('/send');
		await page.evaluate(() => localStorage.setItem('lumen.lang', 'zh'));
		await page.goto('/send');
		await expect(page).toHaveURL(/\/zh\/send$/);
		await page.evaluate(() => localStorage.setItem('lumen.lang', 'en'));
		await page.goto('/zh');
		await expect(page).toHaveURL(/:4173\/$/);
	});

	test('the language button switches and is remembered', async ({ page }) => {
		await page.goto('/');
		await page.click('#lang');
		await expect(page).toHaveURL(/\/zh$/);
		await expect(page.locator('h1')).toContainText('不联网，');
		await page.click('#lang');
		await expect(page).toHaveURL(/:4173\/$/);
	});
});

test.describe('a Chinese browser with no saved choice', () => {
	test.use({ locale: 'zh-CN' });
	test('English pages open their Chinese versions; Chinese pages stay', async ({ page }) => {
		await page.goto('/recv');
		await expect(page).toHaveURL(/\/zh\/recv$/);
		await page.goto('/zh/send');
		await expect(page).toHaveURL(/\/zh\/send$/);
	});
});

test.describe('an English browser with no saved choice', () => {
	test.use({ locale: 'en-US' });
	test('Chinese pages stay (crawlers read them)', async ({ page }) => {
		await page.goto('/zh/recv');
		await expect(page).toHaveURL(/\/zh\/recv$/);
	});
});

// Changing source or direction must not move or resize the main action.
for (const viewport of [
	{ width: 390, height: 844 },
	{ width: 1280, height: 800 }
]) {
	test(`entry panels and actions stay aligned at ${viewport.width}px`, async ({ page }) => {
		await page.setViewportSize(viewport);
		for (const prefix of ['', '/zh']) {
			await page.goto(`${prefix}/send`);
			await page.locator('#srcTabs [data-v="file"]').click();
			const panel = page.locator('.entry-card');
			const file = page.locator('#pick');
			await expect(file).toBeVisible();
			const before = await panel.boundingBox();
			const action = await file.boundingBox();
			expect(before?.height).toBe(520);
			expect(action?.height).toBe(48);
			await page.locator('#srcTabs [data-v="text"]').click();
			await expect(page.locator('#paneText')).toBeVisible();
			expect(await panel.boundingBox()).toEqual(before);
			expect(await page.locator('#textSend').boundingBox()).toEqual(action);
			await expect(page.locator('#textInput')).not.toBeFocused();
			await page.locator('#textInput').fill('One line\nAnother line');
			expect(await page.locator('#textSend').boundingBox()).toEqual(action);
			await page.locator('.switch-page').click();
			await expect(page.locator('#startBtn')).toBeVisible();
			expect(await page.locator('.entry-card').boundingBox()).toEqual(before);
			expect(await page.locator('#startBtn').boundingBox()).toEqual(action);
			await expect(page.locator('#fileBtn')).toHaveCount(0);
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
				true
			);
		}
	});
}
