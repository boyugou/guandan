# Rules

The rules of the game live in one place, `engine/src/`. This document puts them into words; [rules.md](rules.md) is the Chinese original, and the two say the same. `engine/tests/reference.rs` (four people) and `reference_six.rs` (six) are written a second time from the Chinese text alone, and both are compared over random deals.

**[Option]** marks what differs from table to table and can be chosen before the match; `*` is the standard. **[Our choice]** marks what the sources leave open and we decided.

Sections 1 to 12 are about four people with two decks. Six people with three decks are in section 13; whatever it does not mention is as with four.

## 1. Cards and seats

1. Two decks, 108 cards, with two big (red) jokers and two small (black) ones. Four players hold 27 cards each.
2. The seats are numbered 0, 1, 2, 3 in the order of play, which runs counterclockwise: the next player sits on your right. Seats 0 and 2 are partners, and so are 1 and 3. 〔1〕〔2〕
3. Each team has a level of its own. Both begin at 2 and climb through 3, … 10, J, Q, K to A.
4. The team of whoever went out first in the last round is the declarer. Each round is played at the declarer’s level. The first round is played at 2 and has no declarer. 〔4〕
5. The eight cards of the rank of the level are **level cards**. The two of them in hearts are **wild cards**.
6. **[Option] Shuffle**: full* / light, for more bombs. Online games offer a game “without shuffling” 〔10〕, none of them says how it is dealt. Ours: the eight cards of each rank lie together, the four jokers too, in a random order of ranks. Thirty times a random card is put in a random place, then the deck is cut, and from seat 0 on everybody takes five at a time for five turns and two in the last. A hand then has 2.7 ranks of four or more cards on average (jokers not counted), against 1.4 with a full shuffle. [Our choice]

## 2. Ranking

1. Single cards from high to low: big joker, small joker, level cards, A, K, Q, J, 10, … 2 (the level is left out of its usual place). Level cards are equal whatever their suit. 〔1〕
2. Pairs, triples, full houses and bombs are compared by rank, in the same order.
3. In straights, tubes, plates and straight flushes a level card keeps its natural rank. 〔1〕〔2〕〔3〕〔4〕
4. In straights, tubes, plates and straight flushes the ace may be lowest, as a 1, or highest, but never in the middle: `A2345` and `10JQKA` are fine, `JQKA2` is not. 〔1〕〔4〕 These are compared by where they begin, so `A2345` is the lowest.

## 3. Wild cards

1. A wild card stands for any card of any suit, except a joker. 〔1〕〔3〕〔4〕
2. It can also be itself, a level card in hearts. Played alone it is a level card; two together are a pair of level cards. 〔2〕
3. Both wild cards may be used in one play.
4. When the same cards can be read as more than one combination, the player chooses. `7 7 7` with two wild cards may be a bomb of five 7s, or three 7s with a pair. [Our choice]
5. Made of wild cards alone there are only the single level card and the pair of level cards. Otherwise a bomb, a triple, or the triple in a full house needs at least one real card. The pair in a full house may be two wild cards, standing for any rank other than that of the triple. [Our choice]

## 4. Combinations

| Combination | Cards | What it is |
|---|---|---|
| Single | 1 | Any card |
| Pair | 2 | Two of a rank. Two big jokers or two small ones are a pair, one of each is not |
| Triple | 3 | Three of a rank, no jokers |
| Full house | 5 | A triple with a pair of another rank. Only the triple counts. The pair may be jokers |
| Straight | 5 | Exactly five in a row. If all five, with what the wild cards stand for, are of one suit, it is a straight flush |
| Tube | 6 | Exactly three pairs in a row |
| Plate | 6 | Exactly two triples in a row |
| Bomb | 4 to 10 | Four or more of a rank. Two decks give at most eight, and two wild cards make ten |
| Straight flush | 5 | Five in a row of one suit |
| Joker bomb | 4 | All four jokers |

A triple with a single card, longer straights and longer runs of pairs do not exist. 〔1〕〔2〕〔3〕〔4〕

A wild card in a straight may stand for another suit. So `♠3 ♠4 ★ ♠6 ♠7` can be played as a straight flush or as a straight. Five real cards of one suit can only be a straight flush. [Our choice]

## 5. What beats what

1. Anything but a bomb beats only the same combination of a lower rank.
2. A bomb, and that includes straight flushes and the joker bomb, beats anything that is not a bomb.
3. Bombs from high to low: joker bomb, ten cards, nine, eight, seven, six, straight flush, five, four. With equal numbers the rank decides, level cards highest. Straight flushes are compared by where they begin. 〔1〕〔2〕〔3〕〔4〕
4. Equal does not beat equal.

## 6. Play

1. Whoever leads may play any combination and cannot pass.
2. The others follow in turn: beat the last play, or pass. After a pass you may still play when your turn comes round again.
3. When everyone else with cards left has passed, the trick is over, and whoever played last leads the next one.
4. **Taking the lead** (jiefeng): if that player is already out of cards, their partner leads. 〔1〕〔2〕〔3〕〔4〕
5. Players finish first, second, third and last. A round ends when three are out. When two partners finish first and second, it ends at once; the two who still hold cards come third and last in the order of the seats from 0 to 3. [Our choice: which of them is third changes neither the levels nor the tribute, as both pay]

## 7. Tribute

**[Option] Tribute**: yes* / no. 〔1〕〔2〕〔5〕〔6〕 have it; some tournaments go without, and from the second round on whoever was first in the last one leads. 〔7〕〔8〕 With “no” nothing is paid or given back, the first of the last round always leads, and the rest of this section does not apply.

There is none in the first round. From the second on, after the deal and before the first play: 〔1〕〔2〕

1. **Single tribute**: if first and second place went to different teams, whoever was last pays one card to whoever was first, even if they are partners. 〔1〕
2. **Double tribute**: if first and second were partners, third and last pay one card each. The higher goes to the first, the lower to the second. If they are equal, the card of the player after the first goes to the first, the other to the second. 〔1〕〔2〕
3. One pays the highest card in hand other than a wild card. Among equals it is the first in the order spades, hearts, clubs, diamonds. [Our choice]
4. **No tribute**: nothing is paid if the payer holds both big jokers. With double tribute it is enough if the two hold them between them. 〔1〕〔3〕〔4〕
5. **Giving back**: whoever received a card gives one back to the payer, the first before the second. The received card joins the hand before that. The card given back must be a 10 or lower, and not a wild card. 〔1〕〔2〕
   - **[Option] May level cards be given back**: no* / yes. With “no”, level cards up to 10 are ruled out as well. 〔3〕 says so, 〔1〕 and 〔2〕 do not mention it.
   - Whoever has no such card gives back the lowest one that is not a wild card, by section 2, and among equals the first by suit. 〔1〕〔2〕 There is no other choice then.
6. **Who leads**: the one who paid; with double tribute, the one whose card went to the first. Without tribute, the first of the last round leads. 〔1〕〔2〕
7. Everybody sees the cards paid and given back.

Who leads the first round is drawn at random. In tournaments a card is turned for it, which comes to the same. 〔1〕〔2〕

## 8. Going up

1. The team of the first goes up: 2 levels if the partner is third, 1 if the partner is last.
2. **[Option] If the partner is second, a 1-2 win**: 3 levels* / 4 levels. 〔1〕〔3〕 have 3, 〔4〕 has 4.
3. Nobody goes up beyond A, and A has to be played; it cannot be skipped.
4. The team of the first is the declarer of the next round.

## 9. Past the ace

1. The declarer is at A, so the round is played at their own ace, one of them is first and the partner is not last: they are past the ace and win the match. 〔1〕〔2〕〔4〕〔5〕〔7〕
   - **[Option] What gets past the ace**: partner not last* / partner 2nd. In some places both partners have to be first and second. 〔4〕〔9〕 With “partner 2nd”, first and third is a miss as well and counts by rules 2 and 3.
2. Otherwise they are not past it, even if one of them was first and the partner last (with “partner 2nd”, also third), and it counts as a miss. If somebody of the other team is first it is a miss too, and the others go up as usual.
3. **[Option] Missing the ace**: back to 2 after three misses* / stay on A / back to K after three misses. 〔2〕 goes back to 2; 〔1〕 does not mention it; 〔4〕 knows of places that go back to K. With “stay on A” misses are not counted.
   - In the round of the third miss the level of that team becomes 2 (or K), its misses are cleared, and it does not go up in that round. [Our choice: it only matters when the third miss is one where they were first]
   - After that the declarer is still found by rule 4 of section 8.
4. **[Option] How three misses count**: in total* / in a row. In total, every round played at one’s own ace without getting past it counts, whatever lies between. 〔4〕 says they need not be in a row. In a row, a single round that is not played at one’s own ace clears them. [Our choice: the sources differ on what “in a row” means]

## 10. Showing the count

**[Option]** From how many cards on the others can see how many you hold: 6 or fewer* / 10 or fewer / always. 〔1〕〔2〕〔3〕 have 10, 〔4〕 knows of places with 6. The game shows and announces it by itself.

## 11. Looking back at played cards

**[Option]** Whether cards played by others can still be looked at during a round: all of them, at any time* / only the last trick / none. Once a round is over all four hands lie open and the whole round can be looked through, whatever was chosen here.

- In tournaments cards are turned over once played, and nobody may look at them again; for that one calls the referee. 〔1〕〔2〕〔5〕
- Our standard for everyday play lets you look. On a phone it is easy to miss something, a call comes in or somebody plays fast, and missing it should not count as playing badly. At a real table somebody would also answer when you ask what was just played. All you can see is what everyone has seen; no card in anybody’s hand is among them.
- With “only the last trick” you see the trick being played and the one before it, with “none” only the trick being played. In both cases there is no card counter, and the cards of the tribute can no longer be seen once the first play is made.
- The device that deals sees to it: what may not be seen is never sent. Robots are not affected; how much they remember depends only on their level.

## 12. Length of a match

**[Option]** until somebody gets past the ace* / at most 4 rounds / at most 8 rounds. Tournaments mostly have a time limit and a number of rounds, such as 6, 7 or 9, and then the higher level wins. 〔5〕〔6〕〔7〕 [Our choice: the numbers 4 and 8]

With a number of rounds:

1. Whoever gets past the ace before that wins at once, by section 9.
2. After the last round levels change by sections 8 and 9 first, then they are compared: the higher level wins. Whoever gets past the ace in that round wins by rule 1.
3. If the levels are equal there is **one extra round**. 〔5〕 Its level, declarer, tribute and changes of level are as usual; when it is over the team of the first wins the match, whatever the levels. Getting past the ace counts as such there too. [Our choice: 〔5〕 ends it as soon as somebody is out, we play it to the end]

**Ending early** [our choice]: whatever was chosen, the host may decide during a match that it ends after this round.

4. Decided while a round is played, it means that round; decided between two rounds, it means the next one. That round counts as the last one, and rules 1 to 3 apply.
5. Until that round is over it can be taken back, and the length is again the one that was chosen.
6. In a round that is the last one anyway, or when an extra round is due, it can be neither decided nor taken back.


## 13. Six people

We found no official tournament rules for six. Two game platforms publish much the same set 〔11〕〔12〕〔13〕, which we follow. What they leave open is carried over from four people.

### Cards and seats

1. Three decks, 162 cards, with three big and three small jokers. Six players hold 27 cards each. 〔11〕〔12〕〔13〕
2. The seats are numbered 0 to 5 in the order of play. 0, 2 and 4 are one team, 1, 3 and 5 the other. 〔12〕
3. There are twelve level cards, three of them wild. 〔11〕〔13〕
4. A light shuffle is made as in rule 6 of section 1, with piles of twelve cards (six jokers) and forty-five cards moved; everybody takes five at a time for five turns and two in the last. [Our choice]

### Combinations

1. A bomb has four to fifteen cards: up to twelve of a rank and three wild cards. The twelve level cards already include the wild ones, so there twelve is the most. 〔11〕〔13〕
2. The **joker bomb** is all six jokers. Fewer are no bomb: four or five jokers cannot be played together. Two equal jokers are a pair; three equal jokers are not a triple. 〔11〕〔12〕〔13〕 [Our choice for three equal jokers: where the sources rank triples they begin with the level cards and name no jokers]
3. Bombs from high to low: six jokers, fifteen cards, fourteen, … six, straight flush, five, four. 〔11〕〔12〕〔13〕 〔14〕 alone also places “two big and two small jokers” below bombs of more than ten cards; we do not.
4. Three wild cards together are three level cards: a triple, or the three of a full house. Any other play still needs at least one natural card somewhere in it: `7 7 7` and three wild cards may be a plate. [Our choice]

### Play

1. A trick ends when everybody else who still has cards has passed in turn.
2. **Taking over the lead**: if whoever played last is out, the nearest partner after them who still has cards leads: first the one two seats on, then the one four seats on. If both partners are out, the nearest opponent after them who still has cards leads. [Our choice: the sources only say that a partner takes over]
3. If one team takes the first three places, the round ends at once, and the three others are ranked by seat from 0 to 5, which changes nothing since all of them pay tribute. Otherwise it goes on until five people are out, even if the last two are partners: the last one pays tribute, so it has to be settled who that is. [Our choice]

### Tribute

1. **Triple tribute**: if the first three are one team, each of the others gives a card. The highest goes to the first, the next to the second, the lowest to the third. 〔11〕〔13〕 Of equal ones, that of the player who comes sooner after the first goes first. [Our choice]
2. **Single tribute**: otherwise only the last one gives a card to the first, also if they are partners. 〔11〕〔13〕 There is no double tribute.
3. **No tribute** if those who would pay hold all three big jokers, whether in one hand or several. 〔11〕〔13〕〔15〕
4. **Giving back**: the first, then the second, then the third, each to whoever paid them. What may be given back is as in rule 5 of section 7: ten or lower, no level card*. 〔14〕 says so too; 〔11〕〔13〕 allow any card, which we do not, as with four.
5. After tribute, whoever paid the first leads. Without tribute the first leads. 〔12〕

### Going up

1. Points by place: 5 for the first, 4 for the second, 3 each for the third and fourth, 1 for the fifth, 0 for the last. 〔11〕〔12〕〔13〕〔14〕
2. The points of the first one’s team less those of the others: 7 or more is 3 levels, 4 to 6 is 2, 1 to 3 is 1, less than 1 is none. 〔11〕〔13〕
3. So with the partners of the first in these places:

| Partners | Points | Levels |
|---|---|---|
| 2nd and 3rd, or 2nd and 4th | 12 : 4 | 3 |
| 3rd and 4th | 11 : 5 | 2 |
| 2nd and 5th | 10 : 6 | 2 |
| 2nd and last; 3rd and 5th; 4th and 5th | 9 : 7 | 1 |
| 3rd and last; 4th and last | 8 : 8 | none |
| 5th and last | 6 : 10 | none |

4. Only the team of the first can go up, and it is always the next declarer, even without going up. 〔11〕〔13〕 subtract from the points of “the side of the first”; if the others have more, they do not go up either. [Our choice: who is the declarer then is not written anywhere]

### Getting past the ace

At one’s own ace, a team gets past it if one of them is first and neither partner is last. 〔11〕〔12〕〔13〕 Anything else is a miss, with the consequences chosen by rules 3 and 4 of section 9.

### Options

Shuffle, tribute, giving back level cards, missing the ace, how misses count, showing the count, looking back and the length of a match mean the same. So does the extra round: the team of the first wins, even if it does not go up. **Levels for a double win** and **the ace only by a double win** do not exist with six: levels go by points, and we found nobody who says which places would be a double win.

### What we left out

- The first one’s team goes up by one level more than there are opponents at the very end, up to 4, and as many people pay tribute. This is the most complete text, but only one association in North Carolina plays so. 〔15〕
- 3 levels for the first three places, 2 with the first and second and nobody last, 1 with somebody last; and except for triple tribute the last two pay. 〔16〕

Robots and hints work for six as they do for four: a robot has every empty seat, and plays for whoever loses the connection or asks for it. There are three levels: beginner, regular and expert. See [ai.md](ai.md) (in Chinese).

## 14. Changing rules in a match, and beginning at given levels

All of this section is our choice: at a real table people simply agree on it, and here it is written down how it counts.

### Changing rules

1. During a match the host may change the options of sections 7 to 10 and 12, and how the cards are mixed, from the next round on. The round being played keeps its rules to the end, also for going up and getting past the ace. The number of people cannot change.
2. Levels, declarer and misses stay. Only when “stay at the ace” is chosen do the misses of both teams go back to none.
3. The length counts from the first round of the match. It can only become “until somebody gets past the ace”, or more rounds than have begun. In the last round, or when an extra round is due, the length cannot change any more.

### Beginning at given levels

1. Before a match the host may say at which level each team begins, from 2 to the ace, and which team is the declarer: to go on with a match that was not finished.
2. The first round is played at the declarer’s level. It is like any first round: no tribute, and chance decides who leads.
3. There are no misses yet, and rounds are counted from this first one. If the declarer’s level is the ace, the ace can be passed in the first round.
4. It holds for this match only: the next one begins at 2 again.

## Sources

- 〔1〕 Competition rules for Guandan (trial), approved by the Board and Card Games Administration Center of the General Administration of Sport of China, 2022, in Chinese, [as reprinted by Sohu](https://www.sohu.com/a/621481154_121124679)
- 〔2〕 Rules for the Guandan exchange among office staff, 2024, in Chinese, [cup.edu.cn](https://www.cup.edu.cn/jiguan/docs/2024-03/a37a68b7f82c405f94a214c2becf7cc3.pdf)
- 〔3〕 An introduction from the Chinese Guandan website, March 2024, in Chinese, [Sina Sports](https://sports.sina.cn/others/qipai/2024-03-06/detail-inamkpzh8694481.d.html?vt=4); also the leisure rules of the China Guandan Research Institute, 2020, [Xiaomi Game Center](https://game.xiaomi.com/viewpoint/1133127342_1601028050592_14)
- 〔4〕 Guan Dan, [pagat.com](https://www.pagat.com/climbing/guan_dan.html), with regional variants
- 〔5〕 Competition rules for World Guandan, 2025, in Chinese, [PDF from the website of the GAWSF](https://gawsf.b-cdn.net/files/%E4%B8%96%E7%95%8C%E6%8E%BC%E7%89%8C%EF%BC%88%E6%8E%BC%E8%9B%8B%EF%BC%89%E7%AB%9E%E8%B5%9B%E8%A7%84%E5%88%99%EF%BC%882025%EF%BC%89.pdf)
- 〔6〕 Regulations of the first Beijing Guandan Open, 2023, in Chinese, [Beijing Municipal Bureau of Sports](https://tyj.beijing.gov.cn/bjsports/zfxxgk_/tzgg40/436176569/2023080416340446212.doc)
- 〔7〕 Regulations of a Guandan tournament in Chongli, 2025, in Chinese, [Sina Sports](https://sports.sina.cn/others/qipai/2025-06-27/detail-infcnmtn6279426.d.html?vt=4)
- 〔8〕 Guandan at the games of the veterans of Jinhu county, “no tribute”, in Chinese, [guandan.work](https://guandan.work/p/nmwnkc9f8f5b2)
- 〔9〕 Guandan, [Chinese Wikipedia](https://zh.wikipedia.org/zh-hans/掼蛋)
- 〔10〕 Two Guandan apps in the App Store, in Chinese, [Duole](https://apps.apple.com/app/id6443812311) and [Tencent](https://apps.apple.com/us/app/id6476842364)
- 〔11〕 Six-player Guandan, in Chinese, [Tongchengyou](https://m.tcy365.com/article/dd13613.html), 2017
- 〔12〕 How to play Guandan with six, in Chinese, [Bianfeng](https://wap.gameabc.com/project/201901/24.html), 2019
- 〔13〕 Tips for six-player Guandan, in Chinese, [Bianfeng](https://wap.gameabc.com/project/201911/455.html), 2019; mostly the same text as 〔11〕, so the two are not independent
- 〔14〕 Six-player Guandan, in Chinese, [tractorcardgame.com](https://tractorcardgame.com/2026/03/6%E4%BA%BA%E6%8E%BC%E8%9B%8B/), 2026
- 〔15〕 Rules for Guandan with six, in Chinese, [PDF from ncccaf.org](http://ncccaf.org/docs/guandan/%E6%91%9C%E8%9B%8B%E5%85%AD%E4%BA%BA%E5%88%B6%E8%A6%8F%E5%89%87.pdf)
- 〔16〕 Folk ways to play Guandan with more people, in Chinese, [Zhihu](https://zhuanlan.zhihu.com/p/673565567). The page could not be opened; we saw only the summary in search results. [Baidu Baike on six-player Guandan](https://baike.baidu.com/item/六人掼蛋/67756313) could not be opened either and was not used

## What is not an option

- **Other ways to count for “no tribute”, who leads after tribute, the place of the straight flush, the number of wild cards**: all sources agree.
- **The next player takes the lead instead of the partner**: only in early rules. 〔9〕
- **Another level to end with**: we found nobody who plays so. Section 12 makes a match short.
- **Changing partners every round**: a different kind of event, scored by person. 〔8〕
- **Seeing the partner’s hand**: hands never leave the device that deals, and there is no exception.
- **Back after two misses, no showing of the count**: one source, or very rare.
