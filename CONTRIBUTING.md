# 一起做掼蛋

[回到牌桌](README.md) · [English](CONTRIBUTING.en.md)

## 先把那一手牌摆出来

怀疑判牌有误？[开个 issue](https://github.com/boyugou/guandan/issues/new)，写清这副打几、上家出了什么、你选了哪些牌、游戏怎么判的。逢人配请标明花色。地方规矩跟[游戏规则](docs/rules.md)不同，也欢迎说说你们怎么打。

如果是画面或操作问题，写上设备、浏览器或应用版本，以及从哪一步开始能复现。截图请遮住姓名、聊天内容、房间链接和二维码。

## 在本机开一桌

用 Node.js 22。在仓库根目录运行 `npm ci` 和 `npm run dev`，打开终端显示的地址。改界面不需要装 Rust。

第一次跑浏览器测试，先用 `npx playwright-core install chromium-headless-shell webkit` 装好浏览器。`npm run check` 还会在 WebKit 里打一整场。[测试记录](docs/status.md)列出了场景和已知限制。

## 从哪里改，怎么测

- **座位、手牌和设置**　看[界面](src/ui/)和[牌桌状态](src/table/)。跑 `npm test`。改了面板布局，再跑 `npm run check -- quick only=panels`。
- **角色和场景**　看[三维场景](src/scene/)和[画面与声音](docs/look.md)。跑 `npm run check -- quick`，在窄屏和横屏上各开一局。
- **联机房间**　先读[联机原理](docs/online.md)。改了[网络代码](src/net/)，用 `npm run check -- quick only=web,room` 测试。
- **文案和翻译**　看[语言指南](docs/languages.md)和[网站](site/)。跑 `npm test` 和 `npm run site`。提示缺字时安装 [uv](https://docs.astral.sh/uv/)，运行 `npm run fonts`。

### 规则和机器人

[判牌和机器人](engine/src/)用 Rust 写成。[对照测试](engine/tests/reference.rs)独立实现了一遍规则。[机器人文档](docs/ai.md)介绍了七档难度。

第一次编译 WebAssembly 前运行 `rustup target add wasm32-unknown-unknown`。改动后跑 `npm run test:engine`，再用 `npm run wasm` 更新网页版引擎。把更新的 `src/engine/rules.wasm` 和 `src/engine/brain.wasm` 随源码一起提交。改规则时请同步[中文](docs/rules.md)和[英文](docs/rules.en.md)说明。

## 拍图与打包

- `npm run pictures -- readme` 用同一副牌拍题面和答案，存到 `docs/pictures/`。`npm run pictures -- site share` 拍网站分享图。加 `--lang en` 拍英文版。
- 单独拍图可以用装好的 Chromium，把环境变量 `CHROMIUM` 指向可执行文件。WebP 图片要用 `cwebp`。运行 `npm run pictures` 重拍网站图和短片以及商店截图，还需要 `ffmpeg`。输出在 `site/pictures/` 和 `release/store/`。
- `npm run build` 生成 `dist/`，`npm run build:single` 生成 `dist/掼蛋.html`。`npm run site` 依次跑这两步，再把整站放进 `site/dist/`。最后运行 `npm run budget` 检查体积。
- `npm run apk` 默认做 Android 试装版。`npm run mac` 做磁盘映像，公证需要签名凭据。装好相应的 Xcode SDK 后，未配置签名时用 `npm run ios` 或 `npm run vision` 构建模拟器版本。详见[各平台打包与校验](docs/downloads.md)和[Apple 构建](docs/apple.md)。

提 PR 时说明改了什么、怎么验证的。下载地址在 [site/links.json](site/links.json)。合入 `main` 后，GitHub Actions 会先跑检查，再更新网站。发布的安装包另行构建。
