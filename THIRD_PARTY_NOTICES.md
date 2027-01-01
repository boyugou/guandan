# 别人的作品

掼蛋以 Apache-2.0 许可发布。下面这些部分来自别人，各有各的许可。

## guandan-rl

- 来源：<https://github.com/wlx7/guandan-rl>，提交 `f2fe08e22f3b8a9a7f5a3697b2b2ac74dfc03b37`
- 许可：MIT，Copyright (c) 2026 wlx7，全文在 [licenses/guandan-rl.txt](licenses/guandan-rl.txt)
- 用了什么：`engine/src/` 里的 `bot.rs`、`cards.rs`、`endgame.rs`、`fastnet.rs`、`features.rs`、`game.rs`、`moves.rs`、`search.rs` 由它改成；`src/nets/brain.bin` 是它的模型 `guandan-medium.pt`（v1.16.2），只换了文件格式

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
- 用了什么：`src/assets/fonts/display.woff2` 和 `site/fonts/` 里的字体是它的子集，只留用到的字，改名为 GD Display；牌面上的汉字用了它的字形（`art/faces/glyphs.json`）

## Oswald

- 来源：<https://github.com/google/fonts/tree/main/ofl/oswald>
- 许可：SIL Open Font License 1.1，版权声明和全文在 [licenses/oswald.txt](licenses/oswald.txt)
- 用了什么：`src/assets/fonts/index.woff2` 是它的子集，只有 0 到 9 和 J、Q、K、A，改名为 GD Index，数字改成一样宽；牌角的数字用了它的字形（`art/faces/glyphs.json`）

## Poly Haven 和 ambientCG

- 来源：<https://polyhaven.com>、<https://ambientcg.com>，逐项列在 [art/SOURCES.md](art/SOURCES.md)
- 许可：CC0 1.0（公有领域）
- 用了什么：桌面的木纹、布纹、石纹，马灯，落叶，天光和背景。仓库里没有原文件，只有用它们渲染、烘焙出来的画面（`src/assets/world/`、`src/assets/places/`）
