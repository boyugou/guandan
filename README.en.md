# Guandan

[中文](README.md)

Four players, two decks, from the 2 to the ace. Play three robots on your own, or open a room and send the link to friends, wherever they are.

- On the web: <https://boyugou.github.io/guandan/play/?lang=en>. Once it has loaded, it works without a connection. It can open a room, and friends join by opening the link
- As a single file: the whole game in one `掼蛋.html`. Double-click it
- As an app for Mac, iPhone and iPad: they can also open a room on the local Wi-Fi without the internet, and others scan a code and join in their phone’s browser

A room opened in the browser works over any network. The devices find each other through a few public relays, which see network addresses but not the cards: see [docs/online.md](docs/online.md).

No account or ads. Games are saved locally. Online invitations use third-party connection services. See [Privacy](PRIVACY.en.md).

## Rules

[docs/rules.en.md](docs/rules.en.md) has every rule the game judges by, with sources. Where tables differ you can choose: what happens when you miss the ace, how far a 1-2 win takes you, from how many cards the count is shown, and whether level cards may be given back.

## Robots

Their skill comes from the neural network of the open-source project [guandan-rl](https://github.com/wlx7/guandan-rl), which learned by playing against itself. It runs on your own device. There are seven levels: Beginner, Novice, Regular, Skilled, Veteran, Expert and Master. The weak ones forget what was played, the strong ones remember every card. They see only their own hand and the cards on the table.

## Languages

The game speaks Chinese and English. [docs/languages.md](docs/languages.md) says what another language needs.

## Building it

You need Node 22. The engine is in the repository ready-made; only changes in `engine/` need Rust.

| Command | What it does |
|---|---|
| `npm ci` | Installs the dependencies |
| `npm run dev` | Shows changes as you make them |
| `npm test` | Tests the interface and the table |
| `npm run test:engine` | Tests the rules engine, needs Rust |
| `npm run build` | The web version, in `dist/` |
| `npm run build:single` | The single file, `dist/掼蛋.html` |
| `npm run budget` | Checks the size of the download |
| `npm run wasm` | Compiles the engine again after a change in `engine/src` |
| `npm run fonts` | Cuts the fonts again after new characters in the interface or the headings of the website, needs [uv](https://docs.astral.sh/uv/) |
| `npm run pictures` | Takes the pictures and films of the website (`site/pictures/`) and the App Store screenshots (`release/store/`) from the game, needs `ffmpeg` and `cwebp`. With `-- site --lang en` or `-- store --lang en`, the English ones |
| `npm run site` | The website with the game, in `site/dist/` |

Before the first `npm run pictures`, run `npx playwright-core install chromium-headless-shell`, or point the environment variable `CHROMIUM` at one you have. The addresses of the apps, the source code and the contact are in `site/links.json`; empty ones are not shown.

After a push to `main`, GitHub Actions runs the checks and publishes the website to GitHub Pages.

## Licence

[Apache-2.0](LICENSE). The work of others that it uses is in [THIRD_PARTY_NOTICES.en.md](THIRD_PARTY_NOTICES.en.md).
