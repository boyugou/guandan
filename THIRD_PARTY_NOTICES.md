# 别人的作品

掼蛋以 Apache-2.0 许可发布。下面这些部分来自别人，各有各的许可。

## guandan-rl

- 来源：<https://github.com/wlx7/guandan-rl>，提交 `f2fe08e22f3b8a9a7f5a3697b2b2ac74dfc03b37`
- 许可：MIT，Copyright (c) 2026 wlx7，全文在 [licenses/guandan-rl.txt](licenses/guandan-rl.txt)
- 用了什么：`engine/src/` 里的 `bot.rs`、`cards.rs`、`endgame.rs`、`fastnet.rs`、`features.rs`、`game.rs`、`moves.rs`、`search.rs` 由它改成；`src/nets/brain.bin` 是它的模型 `guandan-medium.pt`（v1.16.2），权重压成 8 位整数，换了文件格式

## Preact 和 @preact/signals

- 来源：<https://github.com/preactjs/preact>、<https://github.com/preactjs/signals>
- 许可：MIT，全文在 [licenses/preact.txt](licenses/preact.txt)

## three.js

- 来源：<https://github.com/mrdoob/three.js>
- 许可：MIT，全文在 [licenses/three.txt](licenses/three.txt)

## meshoptimizer

- 来源：<https://github.com/zeux/meshoptimizer>
- 许可：MIT，全文在 [licenses/meshoptimizer.txt](licenses/meshoptimizer.txt)
- 用了什么：读压缩过的模型的解码器

## Smiley Sans（得意黑）

- 来源：<https://github.com/atelier-anchor/smiley-sans>，v2.0.1
- 许可：SIL Open Font License 1.1，版权声明和全文在 [licenses/smiley-sans.txt](licenses/smiley-sans.txt)
- 用了什么：`src/assets/fonts/display.woff2` 和 `site/fonts/` 里的字体是它的子集，只留用到的字，改名为 GD Display；牌面上的汉字和英文用了它的字形（`art/faces/glyphs.json`、`art/faces/words.json`）

## Oswald

- 来源：<https://github.com/google/fonts/tree/main/ofl/oswald>
- 许可：SIL Open Font License 1.1，版权声明和全文在 [licenses/oswald.txt](licenses/oswald.txt)
- 用了什么：`src/assets/fonts/index.woff2` 是它的子集，只有 0 到 9 和 J、Q、K、A，改名为 GD Index，数字改成一样宽；牌角的数字用了它的字形（`art/faces/glyphs.json`）

## Poly Haven 和 ambientCG

- 来源：<https://polyhaven.com>、<https://ambientcg.com>，逐项列在 [art/SOURCES.md](art/SOURCES.md)
- 许可：CC0 1.0（公有领域）
- 用了什么：桌面的木纹、布纹、石纹，马灯，落叶，天光和背景。仓库里没有原文件，只有用它们渲染、烘焙出来的画面（`src/assets/world/`、`src/assets/places/`）

## 配音用的模型：Qwen3-TTS 和 VoxCPM2

- 来源：<https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign>（阿里云通义千问）、<https://huggingface.co/openbmb/VoxCPM2>（OpenBMB、面壁智能）
- 许可：代码和权重都是 Apache-2.0，全文见根目录的 [LICENSE](LICENSE)
- 用了什么：八枚蛋说的话（`src/assets/voices/`）是先用它们生成、再挑选剪辑的，做法在 [art/voices.py](art/voices.py)。没有录过真人，也没有模仿谁的声音。仓库里没有模型本身

## Freesound 上的录音

- 来源：<https://freesound.org>，编号和作者逐条列在 [art/sounds.py](art/sounds.py) 和 [art/air.py](art/air.py)
- 许可：全部 36 段都是 CC0 1.0（公有领域），2027-01-02 逐页核对过每一段自己的许可；再核对一遍用 [art/freesound.py](art/freesound.py)
- 用了什么：牌、木头、茶碗、瓜子、蛋壳的声音和院子里的环境声（`src/assets/sounds.m4a`、`src/assets/courtyard.m4a`），还有别的地方的环境声（`src/assets/air/`），剪辑混合过
- 书桌窗外的雨声（`src/assets/air/desk.m4a`）用了其中两段：
  - timothyd4y，Light Rain Recorded from Inside a Shut Window 2：<https://freesound.org/people/timothyd4y/sounds/473555/>
  - silencyo，Silencyo_CC_Rain on Window_Reverberant room_Large Perspective.aif：<https://freesound.org/people/silencyo/sounds/81818/>

## 站酷庆科黄油体

- 来源：<https://github.com/google/fonts/tree/main/ofl/zcoolqingkehuangyou>
- 许可：SIL Open Font License 1.1
- 用了什么：小周的报纸帽上印的字。只有画面，没有字体文件

## 思源宋体（Noto Serif SC）

- 来源：<https://github.com/google/fonts/tree/main/ofl/notoserifsc>
- 许可：SIL Open Font License 1.1
- 用了什么：长命锁上刻的字。只有画面，没有字体文件

## Microsoft Edge WebView2

Windows 版附带 [WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4443.33) 的 WinForms、Core 组件和 x64 加载器。压缩包里有原始许可和声明，文件名为 `WebView2-LICENSE.txt` 和 `WebView2-NOTICE.txt`。WebView2 运行时单独安装。
