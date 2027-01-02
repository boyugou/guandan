# 语言

游戏会说中文和英文。中文写在用到它的地方：`t('还剩 {n} 张', { n })`，它同时是别的语言查词的钥匙。头一次打开时看浏览器要哪种语言，都没有就用英文；设置里可以换，地址后面加 `?lang=en` 也行。一桌人各看各的语言：网上传的是中文原文，显示时才翻。

`tests/lang.test.ts` 看着三件事：每句 `t('…')` 都有翻译，空位（`{n}`）对得上，没有用不着的翻译；`t` 外面也不许有中文。有意留中文的地方用 `zh('…')` 标出来。

## 加一种语言

1. `src/lang/xx.ts`，照着 `en.ts` 写；`src/lang/index.ts` 的 `LANGS` 里加一行，用 `get` 取：每种语言是单独的文件，只有选了它的人才下载，离线时也只留用过的。离线和语言由 `tests/browser/offline.mjs` 检查。单个 HTML 文件里每种语言约 20 KB。单复数不同的写 `{ one, other }`，语言有几种形式就写几种。
   聊天的短句另写在 `src/lang/xx.phrases.ts`：每个编号是一个意思，不是一句中文。照 [phrases.md](phrases.md) 用当地年轻人真会说的话来写，不翻译。`xx.ts` 开头像 `en.ts` 那样把它带出去，两份就一起下载。
2. `public/manifest.xx.webmanifest`：装到主屏幕时的名字。
3. 画里的字：牌面不用做，中文以外的语言共用 `words-world.webp`。当地打牌的人确实用别的词或别的字母时，才另做一份：`art/faces/words.py` 加一行，`node art/faces.mjs --lang xx` 画出 `words-xx.webp`，放在那里就会用上。木饼上的字在 `src/scene/discs.ts` 的 `CARVED`。得意黑没有的文字要另找字体，许可写进 `THIRD_PARTY_NOTICES.md`。
4. `npm run fonts`，标题字体里要有这种语言的字母。
5. 应用：`apple/App/xx.lproj/` 两个文件，`project.pbxproj` 的 `knownRegions` 加一项。
6. 网站：`site/xx.mjs`，`docs/rules.xx.md`、`PRIVACY.xx.md`、`THIRD_PARTY_NOTICES.xx.md`，`site/build.mjs` 的 `LANGS` 加一行。缺一句，网站就造不出来。图用 `npm run pictures -- site --lang xx` 拍，没拍的先用中文版的。
7. 商店：`apple/store/xx.md`。
8. 看一遍：`LOCALE=xx node tests/browser/panels.mjs 地址` 查各种屏幕上有没有放不下的字，再自己看图。

## 英文用词

中文怎么写见 [words.md](words.md)，英文照同样的规则：直接、清楚，不说笑话，不拟人。

照英文世界打掼蛋的人的说法，主要依据 [pagat.com](https://www.pagat.com/climbing/guan_dan.html)。短，平常，不逐字翻。

| 中文 | 英文 | |
|---|---|---|
| 掼蛋 | Guandan | 标题牌上写成 GUAN、DAN |
| 级、级牌 | level, level card | |
| 逢人配 | wild card | 牌上的“配”是 ★ |
| 三带二 | full house | |
| 三连对、钢板 | tube, plate | |
| 炸弹、同花顺、四大天王 | bomb, straight flush, joker bomb | |
| 头游、二游、三游、末游 | 1st, 2nd, 3rd, Last | |
| 双下 | 1-2 win | |
| 进贡、还贡、抗贡 | pay tribute, give back, no tribute | |
| 接风 | take the lead | |
| 一副、一局（整场） | round, match | |
| 打 A 不过 | miss (the ace) | 网站上“过 A”是 past the ace |
| 出牌、不出、提示、理牌、成组、拆开 | PLAY, PASS, HINT, SORT, GROUP, SPLIT | 木饼上的字 |
| 入门、新手、普通、熟练、资深、高手、大师 | Beginner, Novice, Regular, Skilled, Veteran, Expert, Master | |

机器人的名字：叫得出意思的翻，叫不出的用拼音。老秦 Old Qin，三姐 Sister San，豆豆 Doudou，小满 Manman，小周 Little Zhou，大刘 Big Liu，九爷 Grandpa Jiu，梅姨 Auntie Mei。
