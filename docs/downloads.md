# GitHub downloads

The stable links in both READMEs and `site/links.json` follow GitHub's latest release. A prerelease has its own tag link. When promoting a preview, check all four stable links anonymously and update the player counts and version notes in the READMEs and in the site's download section. Remove the preview link and its translations if the preview has ended.

Use one tested commit for all four files. The version in `package.json` determines the tag, for example `v1.0.0`. Run `npm ci` with Node 22 before building. These downloads are independent of App Store Connect.

| Published name | Build and check |
| --- | --- |
| `guandan.html` | Run `npm run site` and `npm run budget`. Use `site/dist/guandan.html`. |
| `guandan.dmg` | Follow [the Mac signing instructions](apple.md) and run `npm run mac`. Use the signed `apple/build/guandan-<version>.dmg`. |
| `guandan.apk` | Use the verified release APK from the Android steps below. |
| `guandan-windows-x64.zip` | Download the ZIP inside the `guandan-windows-x64` artifact from **Windows download** for this commit. Keep the inner ZIP intact. |

## Single file

The website offers two copies. The HTML release link downloads the file covered by the release's `SHA256SUMS`. The website build follows `main` and has a separate `guandan.html.sha256` beside it. Even identical game data can compress differently on different build machines. Verify each file with the checksum from the same source.

Install the browsers with `npx playwright-core install chromium-headless-shell webkit`. After building the site, run these tests before another build replaces `dist`.

```sh
node --experimental-strip-types tests/browser/download.mjs site/dist/guandan.html
BROWSER=webkit node --experimental-strip-types tests/browser/download.mjs site/dist/guandan.html
```

Each check opens the file directly from disk, plays offline, reloads the page and resumes the match. A request for an external resource fails the check.

## Mac

Run `xcrun stapler validate` on the signed image and on the app inside it. Check the disk image with `spctl -a -t open --context context:primary-signature -vv` and the mounted app with `spctl -a -t execute -vv`. Expect a notarized Developer ID on both. Launch the app from the mounted disk and unmount it after closing the game. The unsigned local build is for development only.

## Android

Set `ANDROID_HOME` to an SDK with Android Platform 36 and Build Tools 36.x. Set `JAVA_HOME` to a JDK 17 or later. Run `npm run apk` for a locally signed `com.boyugou.guandan.dev`. Its key and output live in `android/build/`. This build can coexist with the public app. Installation requires Android 8.0 or later and a recent System WebView.

For a release the maintainer runs `npm run apk -- --release`. The package name is `com.boyugou.guandan`. The release PKCS12 keystore and its password belong outside the repository, under `~/.config/guandan/` as `android.p12` and `android.password`. Keep a secure backup. Every update needs the same key. The release task checks the signature against the public certificate fingerprint in [apk.mjs](../scripts/apk.mjs). It never creates a replacement release key.

Run `node scripts/apk.mjs --verify-release android/build/guandan-<version>.apk` to verify a signed APK without access to the key. Install it on a test device, deal and play without a network, rotate the screen, restart and check the saved cards. Check that installing the APK again with `adb install -r` preserves the save.

## Windows

Run `npm run build` and then `./scripts/windows.ps1 -TestZip` in PowerShell 7 on Windows x64. Building needs Visual Studio Build Tools with the C# compiler and .NET Framework 4.8 targeting pack. The script checks the downloaded WebView2 SDK against a pinned digest and includes its license and notices. The app needs the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) and [.NET Framework 4.8](https://dotnet.microsoft.com/download/dotnet-framework/net48). The executable is unsigned.

The test extracts `windows/build/guandan-windows-x64.zip` to a temporary path, opens the original EXE, then exercises the same entry point in an isolated WebView2 profile. It checks a deal, a move and the remaining hand after a reload with the network disabled. The test executable stays out of the ZIP.

## Before publishing

Stage only the four files listed above. Verify the contents, version and provenance of each one. From that directory, run the following command in this order.

```sh
shasum -a 256 guandan.html guandan.dmg guandan.apk guandan-windows-x64.zip > SHA256SUMS
```

Attach the four downloads and `SHA256SUMS` to a draft release targeting the tested commit. Check each uploaded digest before publishing. The **Release downloads** workflow then fetches all five public files without credentials. It checks their GitHub digests and reproduces the checksum file. It can also be run manually for the latest release.

While a signed package is missing, publish the files that are ready as a **pre-release**: the links of the website follow the latest full release and keep working. Once all four files and a new `SHA256SUMS` are there, take the mark away and run the workflow by hand.
