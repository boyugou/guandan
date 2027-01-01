# 掼蛋

[English](README.en.md)

四个人，两副牌，从 2 打到 A。一个人可以和三个机器人打；也可以开个房间，把链接发给朋友，各在各的地方一起打。

- 网页版：<https://boyugou.github.io/guandan/play/>，打开过一次以后，没有网也能玩；能开房间，朋友点开链接就进来
- 单文件版：整个游戏装在一个 `掼蛋.html` 里，双击就开
- Mac、iPhone 和 iPad 的应用：没有外网，也能在同一个 Wi-Fi 下开房间，别人用手机浏览器扫码就能进来

在网页上开的房间不挑网络，朋友在哪儿都行。设备之间靠几家公共的中转找到对方，它们看得见网络地址，看不见牌，见 [docs/online.md](docs/online.md)。

没有账号，没有广告，不收集任何东西，见[隐私说明](PRIVACY.md)。

## 规则

[docs/rules.md](docs/rules.md) 写着游戏判牌的全部规则，连同来源。各处打法不同的地方可以选：打 A 不过怎么办、双下升几级、剩几张报牌、级牌能不能还贡。

## 机器人

本事来自开源项目 [guandan-rl](https://github.com/wlx7/guandan-rl) 用自我对弈练出来的神经网络，在你自己的设备上算。七档强弱：入门、新手、常客、熟手、老手、高手、大师，弱的记不住牌，强的每张都记得。它们只看得见自己的牌和桌上打过的牌。

## 语言

中文和英文。再加一种要做什么，见 [docs/languages.md](docs/languages.md)。

## 自己动手

要有 Node 22。引擎已经编译好放在仓库里，只有改 `engine/` 才需要 Rust。

| 命令 | 做什么 |
|---|---|
| `npm ci` | 装依赖 |
| `npm run dev` | 边改边看 |
| `npm test` | 界面和牌桌的测试 |
| `npm run test:engine` | 规则引擎的测试，要有 Rust |
| `npm run build` | 网页版，放在 `dist/` |
| `npm run build:single` | 单文件版，`dist/掼蛋.html` |
| `npm run budget` | 看看下载量有没有超 |
| `npm run wasm` | 改了 `engine/src` 以后，重新编译引擎 |
| `npm run fonts` | 界面或网站标题里添了新字以后，重新裁字体，要有 [uv](https://docs.astral.sh/uv/) |
| `npm run pictures` | 画面变了以后，从游戏里重新拍网站的图和短片（`site/pictures/`），还有 App Store 的截图（`release/store/`），要有 `ffmpeg` 和 `cwebp`；加 `--lang en` 拍英文版 |
| `npm run site` | 网站连同游戏，放在 `site/dist/` |

`npm run pictures` 头一回用之前，先 `npx playwright-core install chromium-headless-shell`，或者用环境变量 `CHROMIUM` 指一个装好的。应用的下载地址、源代码和联系地址写在 `site/links.json`，空着的就不显示。

推到 `main` 以后，GitHub Actions 先检查，再把网站发布到 GitHub Pages。

## 许可

[Apache-2.0](LICENSE)。用到的别人的作品见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
