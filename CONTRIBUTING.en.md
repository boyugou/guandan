# Contributing to Guandan

[Back to the game](README.en.md) · [中文](CONTRIBUTING.md)

## Show us the hand

Think the game got a play wrong? [Open an issue](https://github.com/boyugou/guandan/issues/new) with the level, the play to beat, the cards you selected, and what the game did. Include the suits of any wild cards. If your table plays by different [rules](docs/rules.en.md), tell us how.

For display or input bugs, include your device, browser or app version, and steps to reproduce the problem. Cover names, chat messages, invitation links, and QR codes in screenshots.

## Run a local game

Use Node.js 22. Run `npm ci` and `npm run dev` in the repository root, then open the URL in your terminal. The web game ships with a compiled engine, so you can work on the interface without Rust.

Before running browser tests, install the browsers with `npx playwright-core install chromium-headless-shell webkit`. The full `npm run check` also plays an entire match in WebKit. The [test log](docs/status.md) (Chinese) lists scenarios and known limitations.

## Where to start and what to test

- **Seats, cards, and settings.** See the [interface](src/ui/) and [table state](src/table/). Run `npm test`. For panel layout, also run `npm run check -- quick only=panels`.
- **Characters and scenery.** See the [3D scene](src/scene/) and [art and sound](docs/look.md) (Chinese). Run `npm run check -- quick` and play on a narrow screen and in landscape.
- **Multiplayer.** Read [how rooms work](docs/online.md). Test changes to the [network code](src/net/) with `npm run check -- quick only=web,room`.
- **Text and translations.** See the [language guide](docs/languages.md) (Chinese) and [website](site/). Run `npm test` and `npm run site`. For missing glyphs, install [uv](https://docs.astral.sh/uv/) and run `npm run fonts`.

### Rules and bots

The [game engine](engine/src/) uses Rust. The [reference tests](engine/tests/reference.rs) implement the rules independently. The [bot guide](docs/ai.md) (Chinese) explains the seven difficulty levels.

Run `rustup target add wasm32-unknown-unknown` before your first WebAssembly build. After a change, run `npm run test:engine`, then `npm run wasm` to update the web engine. Commit the updated `src/engine/rules.wasm` and `src/engine/brain.wasm` alongside the source. For rule changes, update both the [English](docs/rules.en.md) and [Chinese](docs/rules.md) rules.

## Capture screenshots and build packages

- Run `npm run pictures -- readme` to capture both sides of the puzzle in `docs/pictures/`. Run `npm run pictures -- site share` for the link preview. Add `--lang en` to either command for English.
- To use an existing Chromium for pictures, set `CHROMIUM` to the executable path. WebP images need `cwebp`. The full `npm run pictures` also needs `ffmpeg` for video. It saves site images and clips in `site/pictures/` and App Store screenshots in `release/store/`.
- `npm run build` writes to `dist/`. `npm run build:single` writes `dist/掼蛋.html`. Run `npm run site` for both builds and the whole site in `site/dist/`, then `npm run budget` to check download sizes.
- `npm run apk` makes a development build by default. `npm run mac` makes a disk image. Notarization requires signing credentials. With the matching Xcode SDK and no signing configuration, `npm run ios` and `npm run vision` make simulator builds. See [packaging and verification](docs/downloads.md) and [Apple builds](docs/apple.md).

In your pull request, describe what changed and how you tested it. Download URLs live in [site/links.json](site/links.json). After a merge to `main`, GitHub Actions checks the change and updates the website. Release packages have a separate build process.
