#!/usr/bin/env bash
# Build the signed Android APK of a release and attach it to the GitHub release, on THIS
# machine, so the signing key never leaves it. The Android app is not in Google Play; the
# website's "Download APK" link points at LumenCode-<version>-android.apk of the current
# version's release, so every release needs this file.
#
#   scripts/release-apk.sh v1.2.3            # build and verify, upload nothing
#   scripts/release-apk.sh v1.2.3 --upload   # ...then attach it with SHA256SUMS-android
#
# Checks before uploading, and says in words when it cannot go on, that:
#   * the checkout IS the tag, with no local changes under src/;
#   * keystore.properties exists (the release key; see store/releases/1.0.1.md);
#   * the APK's versionName is the tag's version;
#   * the APK is signed with the key every earlier APK was signed with (an Android phone
#     refuses to update an app signed with another key; the key cannot be replaced);
#   * with --upload: the release exists and has no APK yet (--replace to overwrite).
#
# JAVA_HOME defaults to Android Studio's runtime and ANDROID_HOME to the SDK on this Mac.
# Extra Gradle arguments, e.g. a proxy, go in LUMEN_GRADLE_ARGS:
#   LUMEN_GRADLE_ARGS="-Dhttps.proxyHost=192.168.0.233 -Dhttps.proxyPort=1080" scripts/release-apk.sh v1.2.3
set -euo pipefail

# SHA-256 of the signing certificate (CN=Lumen Code Upload, O=MONDAY LABS LTD)
cert="ca42a513a6b89e8a27b89586bc3a453c51ba3ce17e7cbe243ac5319d813f4dad"

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
repo_root="$(git -C "$root" rev-parse --show-toplevel)"

die() { echo "error: $*" >&2; exit 1; }
note() { echo "==> $*"; }

tag=""; upload=0; replace=0
while (($#)); do
  case "$1" in
    --upload)  upload=1; shift ;;
    --replace) replace=1; shift ;;
    -h|--help) sed -n '2,22p' "$0"; exit 0 ;;
    v*)        tag="$1"; shift ;;
    *)         die "unknown argument: $1" ;;
  esac
done
[[ -n "$tag" ]] || die "give the release tag, e.g. v1.2.3"
version="${tag#v}"

export JAVA_HOME="${JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-/Volumes/data/Library/Android/sdk}"
[[ -x "$JAVA_HOME/bin/java" ]] || die "no Java at JAVA_HOME=$JAVA_HOME"
bt="$(ls -d "$ANDROID_HOME"/build-tools/* 2>/dev/null | sort -V | tail -1)"
[[ -x "$bt/apksigner" && -x "$bt/aapt2" ]] || die "no Android build-tools under $ANDROID_HOME"

cd "$repo_root"
head="$(git rev-parse HEAD)"
at_tag="$(git rev-parse -q --verify "$tag^{commit}" 2>/dev/null)" || die "no tag $tag here (git fetch --tags)"
[[ "$head" == "$at_tag" ]] || die "the checkout is not $tag (git checkout $tag)"
[[ -z "$(git status --porcelain -- src)" ]] || die "local changes under src/; stash them first"
[[ -f "$root/keystore.properties" ]] || die "no src/android/keystore.properties (the release key)"

if (( upload )); then
  command -v gh >/dev/null 2>&1 || die "--upload needs the GitHub CLI (gh)"
  existing="$(gh release view "$tag" --json assets -q '.assets[].name' 2>/dev/null)" ||
    die "no GitHub release $tag yet (CI creates it from release/$tag)"
  if grep -qE '\.apk$|^SHA256SUMS-android$' <<<"$existing" && (( ! replace )); then
    die "$tag already has an APK (--replace to overwrite)"
  fi
fi

note "building the release APK"
# shellcheck disable=SC2086
(cd "$root" && ./gradlew --quiet assembleRelease ${LUMEN_GRADLE_ARGS:-})
apk="$root/app/build/outputs/apk/release/app-release.apk"
[[ -f "$apk" ]] || die "no APK at $apk"

got="$("$bt/aapt2" dump badging "$apk" | sed -n "s/.*versionName='\([^']*\)'.*/\1/p" | head -1)"
[[ "$got" == "$version" ]] || die "the APK says version $got, the tag $version"
"$bt/apksigner" verify --print-certs "$apk" | grep -q "certificate SHA-256 digest: $cert" ||
  die "the APK is not signed with the release key ($cert)"

out="$root/build/release-apk/$version"
rm -rf "$out"; mkdir -p "$out"
cp "$apk" "$out/LumenCode-$version-android.apk"
(cd "$out" && shasum -a 256 "LumenCode-$version-android.apk" > SHA256SUMS-android && cat SHA256SUMS-android)

if (( upload )); then
  clobber=(); (( replace )) && clobber=(--clobber)
  gh release upload "$tag" "$out/LumenCode-$version-android.apk" "$out/SHA256SUMS-android" ${clobber[@]+"${clobber[@]}"}
  note "done: $(gh release view "$tag" --json url -q .url)"
else
  note "built and verified: $out (add --upload)"
fi
