# 别人的作品

掼蛋以 Apache-2.0 许可发布。下面这些部分来自别人，各有各的许可。

## guandan-rl

- 来源：<https://github.com/wlx7/guandan-rl>，提交 `f2fe08e22f3b8a9a7f5a3697b2b2ac74dfc03b37`
- 许可：MIT，Copyright (c) 2026 wlx7，全文在 [licenses/guandan-rl.txt](licenses/guandan-rl.txt)
- 用了什么：`engine/src/` 里的 `bot.rs`、`cards.rs`、`endgame.rs`、`fastnet.rs`、`features.rs`、`game.rs`、`moves.rs`、`search.rs` 由它改成；`src/nets/brain.bin` 是它的模型 `guandan-medium.pt`（v1.16.2），只换了文件格式

## Preact 和 @preact/signals

- 来源：<https://github.com/preactjs/preact>、<https://github.com/preactjs/signals>
- 许可：MIT，全文在 [licenses/preact.txt](licenses/preact.txt)

## Noto Serif SC（思源宋体）

- 来源：<https://github.com/google/fonts/tree/main/ofl/notoserifsc>
- 许可：SIL Open Font License 1.1，版权声明和全文在 [licenses/noto-serif-sc.txt](licenses/noto-serif-sc.txt)
- 用了什么：`src/assets/fonts/` 和 `site/fonts/` 里的字体是它的子集，只留用到的字，改名为 GD Display 和 GD Index；GD Index 的数字改成一样宽
