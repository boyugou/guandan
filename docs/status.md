# 现在到哪了

2027 年 1 月 1 日，在一台 M5 Max 的 Mac（macOS 26.5）上量的。量的时候机器大多同时在忙别的。

## 怎么试，结果如何

| 试什么 | 命令 | 结果 |
|---|---|---|
| 规则，对照另写的一份实现 | `cargo test --release --manifest-path engine/Cargo.toml --test reference -- --nocapture` | 随机打 200,247 副，25,784 场，72 种规则组合都有；能出的牌和结算没有一处不同；2,802 万手不合规的牌全被拒绝 |
| 引擎其他测试 | `npm run test:engine` | 31 项和上面的 4 项，全过 |
| 牌桌、联机服务、声音、字体 | `npm test` | 42 项全过 |
| 一个人从 2 打到过 A，中途重新打开页面 | `node tests/browser/match.mjs 地址` | Chromium 12 副，WebKit 8 副，都打完了，页面没有报错 |
| 手牌点不点得准，划选，木饼 | `node tests/browser/touch.mjs 地址` | 568 × 320、667 × 375、844 × 390、1180 × 820、1440 × 900：27 张每张都点中；每张最少露出 22.9 像素；每秒 60 帧。Chromium 和 WebKit 都过 |
| 每个面板都在屏幕里 | `node tests/browser/panels.mjs 地址` | 上面五种，加 956 × 440 和竖着的 390 × 844，都过。Chromium 和 WebKit 都过 |
| 审查里找到过的毛病不再出现 | `node tests/browser/again.mjs 地址` | 离开时不留旧牌、换画面不丢牌、时限看得见、两根手指、显卡被系统收走后重建、手机上颜色不变等。Chromium 和 WebKit 都过 |
| 一到四个人的房间 | `node tests/browser/room.mjs 构建的目录` | 59 项全过：换座位、断线、机器人代打、重连、乱发消息；客人收到的每条消息都和真牌比对过，没有泄露 |
| 机器人强弱，同一副牌换边，每组 2000 副 | `cargo run --release --bin arena -- …`，见 [ai.md](ai.md) | 熟手对新手 71.08% ± 1.16，高手对熟手 64.45% ± 1.16，大师对高手 52.83% ± 1.06；大师对规则机器人 93.97% ± 0.72（95% 置信区间） |
| 大师一步多久 | `node scripts/bench-think.mjs 2 1400 4 webkit` | 在 M5 Max 上，WebKit 中位 4 毫秒，最长 1.47 秒 |
| 线上的网站，先联网打一副，再真正断网、重新打开、接着打一副 | `node tests/browser/online.mjs` | <https://boyugou.github.io/guandan/>，Chromium 和 WebKit 都过；断网后没有再发出一个连接。断网前要先让页面开着约 20 秒，剩下的文件那时才下载 |
| 八枚蛋说的话 | `art/voices.py` 里的 `judge`、`third`；成品再抽听一遍 | 776 句，每句由两三个语音识别程序听写；从成品里抽 112 句，104 句和台词一字不差，剩下的多是一两个字的报牌，例如大刘的“七炸”“九炸”不够清楚 |
| 下载量 | `npm run budget` | 看到牌桌前 10.8 MB，离线能打一场 25 MB，单文件 56 MB |

地址是开着的游戏，例如 `npm run build` 以后用任何静态服务器打开 `dist/`。用 WebKit 试：前面加 `BROWSER=webkit`。

Mac 应用和 iPhone 17 Pro 模拟器里的应用都打完过一整副牌，由同一台 Mac 上的 Chrome 加入房间，详见 [apple.md](apple.md)。

## 没有试过的

- **真的 iPhone 和 iPad。**打开要多久、每秒多少帧、热不热、大师一步要想多久，都不知道。iOS 会不会先问“本地网络”的权限，也没见过。
- **别的设备上的客人。**所有客人都在同一台 Mac 上。Mac 的防火墙会不会拦，个人热点行不行，没试过。
- **客人的屏幕常亮。**浏览器不给局域网页面常亮的接口，所以放一段看不见的短片顶着。在 WebKit 里它确实在播，iPhone 会不会因此不锁屏，要在真机上看。
- **用耳朵听。**配音和音效是程序挑的，没有人从头到尾听过。
- **真人的牌感。**大师只和别的程序比过，没有和高手比过。
- **签名、公证、上传。**需要开发者账号，只有所有者能做。
- 很旧的手机，Android，Firefox 里的实景画面。
