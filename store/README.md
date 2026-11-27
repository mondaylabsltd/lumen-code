# Lumen Code 上架资料

当前版本：**1.2.2**（iOS build 7，Android versionCode 8）。

- iPhone 应用 2026-11 已在 App Store 上架：https://apps.apple.com/app/lumen-code/id6838220301（中国大陆未开放，需要 ICP 备案、安全评估和 AIGC 声明）。
- Android 不上架 Google Play（2026-11-27 决定）。签名 APK 随每个 GitHub Release 发布，文件名 `LumenCode-<版本>-android.apk`，用 `src/android/scripts/release-apk.sh vX.Y.Z --upload` 构建、核对签名并上传；官网的“下载 APK”指向它。`google-play/` 目录仅作存档。

先看 [1.2.2 发布资料总览](releases/1.2.2.md)，其中列出了已签名的 Android 包、iOS archive、桌面正式下载和各平台的验证情况；此前的版本见 [1.2.1](releases/1.2.1.md)、[1.2.0](releases/1.2.0.md)、[1.1.1](releases/1.1.1.md)、[1.0.1](releases/1.0.1.md)。商店提交由账号持有人操作。

- [App Store 字段及截图](app-store/listing.md)
- [Google Play 字段、截图、图标及宣传图](google-play/listing.md)
- 完整描述：[English](description-en.txt) / [简体中文](description-zh.txt)
- 更新说明：[English](whats-new-en.txt) / [简体中文](whats-new-zh.txt)
- [审核备注](review-notes.md)
- [隐私、分级等问卷参考](privacy-and-compliance.md)
- [交互检查清单](launch-checklist.html)

图片和文案已准备。账号协议、付费应用税务与银行信息、交易商身份、分发地区和最终商店价格需要你在对应控制台确认。iOS 导出目前被 Apple 的 `PLA Update available` 阻止；处理协议后可使用已生成的 archive 继续导出或上传。

Android 上传私钥和密码只在本机保存，未放入仓库、资料包或公开 Release；备份说明在版本资料总览中。
