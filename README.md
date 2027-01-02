# 掼蛋

**[打开牌桌](https://boyugou.github.io/guandan/play/?lang=zh)** · [下载](#下载) · [玩法和规则](https://boyugou.github.io/guandan/rules/) · [English](README.en.md)

四个人，两副牌，每人 27 张。坐你对面的那位是队友，你们一起从 2 打到 A。也支持[六人、三副牌、三对三](#六人桌)。

发链接邀请好友，好友用浏览器就能加入。四人桌人数不够时，由机器人补上空座位。一个人也可以离线和机器人打。免费，没有广告，不用注册。

[![院子里的牌局。左手边的豆豆出了三张 A 带一对 8。你手里有大王、小王、黑桃 2、红桃 2、一张 K、四张 Q、两张 10、一张 9、一张 8、三张 5、五张 4 和一张 3。点图打开游戏。](docs/pictures/hand.webp)](https://boyugou.github.io/guandan/play/?lang=zh)

这把打 2。豆豆出了三张 A 带一对 8。轮到你了，**能出一手连同花顺都压不住的牌吗？**

<details>
<summary>查看答案</summary>

把左边的 **红桃 2** 和右边的 **五张 4** 一起打出去。

打几，红桃几就是「逢人配」。这张红桃 2 可以当第六张 4。同花顺能压过五张炸，压不过六张炸。手里还剩四张 Q，是另一个炸弹。

![五张 4 和一张红桃 2 落在桌上，游戏判为六张炸。](docs/pictures/answer.webp)

[逢人配还能怎么用，炸弹之间怎么比](docs/rules.md)

</details>

## 怎么玩

<p align="center">
  <img src="src/assets/eggs/0.webp" width="11%" alt="茶叶蛋老秦">
  <img src="src/assets/eggs/1.webp" width="11%" alt="咸鸭蛋三姐">
  <img src="src/assets/eggs/2.webp" width="11%" alt="鹌鹑蛋豆豆">
  <img src="src/assets/eggs/3.webp" width="11%" alt="红蛋小满">
  <img src="src/assets/eggs/4.webp" width="11%" alt="白煮蛋小周">
  <img src="src/assets/eggs/5.webp" width="11%" alt="土鸡蛋大刘">
  <img src="src/assets/eggs/6.webp" width="11%" alt="松花蛋九爷">
  <img src="src/assets/eggs/7.webp" width="11%" alt="青花蛋梅姨">
</p>

### 四人桌

**和机器人打**，点「人机对战」，再点「开始」。开始前点机器人名字下的水平可以更改。从入门到大师共七档，每个座位可以单独设置。

**和好友打**，点「好友对战」，把链接发给好友，或让好友扫码。房主依次点两个座位，可以互换。点「开始」发牌，空座位由机器人补上。

**修改规则**，开始前打开「房间设置」。双下升几级、打 A 三次没过怎么办、是否进贡都可以改。想打短一些，可以选 4 副或 8 副。

### 六人桌

在[网页版](https://boyugou.github.io/guandan/play/?lang=zh)点「好友对战」，在左上角选「六人」，再把链接发给好友。三副牌，每人还是 27 张。**隔一个座位是队友，正对面是对手。** 人不够时，空座位由机器人补上；「人机对战」也能选六人。六人桌的机器人有入门、普通、高手三档。[六人桌怎么升级、进贡](docs/rules.md#13-六个人打)

### 联机时

请房主保持网页打开，只把邀请链接发给同桌的人。网上邀请用的是公共测试服务，有时会连不上。打四人桌时，大家连着同一个可信的 Wi-Fi，用 Mac 版开房，断了外网也能扫码打。[联机原理](docs/online.md) · [隐私说明](PRIVACY.md)

## 下载

[网页版](https://boyugou.github.io/guandan/play/?lang=zh)下载完牌桌和机器人后，没有网络也能玩。iPhone 和 iPad 也可以[添加到主屏幕](https://boyugou.github.io/guandan/#take)。第一次从主屏幕打开时要联网。

**约六个人，或在手机上打牌**，推荐使用[网页版](https://boyugou.github.io/guandan/play/?lang=zh)。要存到电脑上，选[网站同步版 HTML](https://boyugou.github.io/guandan/guandan.html)。两者都有最新的手牌和座位修复。

[v1.1.0 预发布版](https://github.com/boyugou/guandan/releases/tag/v1.1.0)也有下面四种下载，支持六人桌，改进了手机上两端手牌的显示。用这个版本在小屏幕上移出玩家，建议先把画面切到「简洁」。

| [v1.0.0 稳定版](https://github.com/boyugou/guandan/releases/tag/v1.0.0) · 四人桌 | 打开方式 |
| --- | --- |
| [单文件 HTML](https://github.com/boyugou/guandan/releases/latest/download/guandan.html) | 下载到电脑，双击就能离线打。 |
| [Mac DMG](https://github.com/boyugou/guandan/releases/latest/download/guandan.dmg) | Apple 已公证。支持 macOS 13.3 及以上的 Apple 芯片和 Intel 机型。把游戏拖到「应用程序」。 |
| [Android APK](https://github.com/boyugou/guandan/releases/latest/download/guandan.apk) | 已签名，支持 Android 8.0 及以上。请保持系统 WebView 为最新版本。 |
| [Windows x64 ZIP](https://github.com/boyugou/guandan/releases/latest/download/guandan-windows-x64.zip) | Windows 10 或 11。完整解压后打开 `Guandan.exe`。程序未签名，需要 [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) 和 .NET Framework 4.8。 |

单文件里有院子、灯下、团圆和湖边四个场景。应用版还有车上和围炉两个场景。网页版和 v1.1.0 的应用版还多了一处[夜市](src/assets/places/thumb-market.webp)。网页版另有[书桌](src/assets/places/thumb-desk.webp)，窗外下着雨；还有[云海](src/assets/places/thumb-summit.webp)，从打 2 的夜里一直打到打 A 的日出。

<p align="center">
  <img src="src/assets/places/thumb-yard.webp" width="32%" alt="院子">
  <img src="src/assets/places/thumb-lamp.webp" width="32%" alt="灯下">
  <img src="src/assets/places/thumb-feast.webp" width="32%" alt="团圆"><br>
  <img src="src/assets/places/thumb-lake.webp" width="32%" alt="湖边">
  <img src="src/assets/places/thumb-train.webp" width="32%" alt="车上">
  <img src="src/assets/places/thumb-stove.webp" width="32%" alt="围炉">
</p>

[发布说明和 SHA-256 校验值](https://github.com/boyugou/guandan/releases/latest) · [跟随网页版更新的单文件和校验值](https://boyugou.github.io/guandan/#take)

## 实现

- **理牌**　网页版里点「理牌」旁边的「排列」，可以选择按点数、牌型或花色排列。「按牌型」里的「炸弹不拆」会保留炸弹。按住一张牌可以拖到其他位置。[理牌代码](src/ui/arrange.ts)
- **机器人**　入门和新手按写好的规则出牌。普通及以上使用 [guandan-rl](https://github.com/wlx7/guandan-rl) 自我对弈训练的神经网络。大师还会试打几种可能的牌局。它们在本机算牌，看不到别人的手牌。六人桌只有三档，高手用同一个网络，另外两档按写好的规则出牌。[各档差在哪](docs/ai.md)
- **牌桌**　院子里的光影用 Blender 烘焙。牌、蛋和桌上的木饼由 Three.js 实时绘制。在设置里把「牌桌样式」改为「简洁」，可以换成平面牌桌。[画面和声音](docs/look.md) · [Vision Pro 空间牌桌预览](docs/apple.md#vision-pro-preview)

### 在本机运行

用 Node.js 22。仓库里已有编译好的 WebAssembly，跑网页版不需要装 Rust。

```sh
git clone https://github.com/boyugou/guandan.git
cd guandan
npm ci
npm run dev
```

打开终端打印的本地地址。[开发与测试](CONTRIBUTING.md) · [添加语言](docs/languages.md) · [打包发布](docs/downloads.md)

发现判牌有误，或你们的打法不同，欢迎[提交 issue](https://github.com/boyugou/guandan/issues/new)。写清打几、上家出了什么、你想怎么出。公开截图请遮住名字、房间链接和二维码。

[Apache-2.0](LICENSE) · [第三方作品与许可](THIRD_PARTY_NOTICES.md)
