# Guandan

**[Play now](https://boyugou.github.io/guandan/play/?lang=en)** · [Downloads](#downloads) · [Rules](https://boyugou.github.io/guandan/en/rules/) · [中文](README.md)

Guandan (掼蛋) is a Chinese climbing card game. At a four-player table, two decks give everyone 27 cards. Your partner sits across from you. Go out first and your team moves up. The sooner your partner goes out, the faster you climb from 2 to ace. Got six people? [Use three decks and play three against three](#six-player-table).

Send friends a link to join in their browser. At a table of four, bots take the empty seats. You can also play offline against three bots. No account, ads, or fees.

[![Doudou plays three aces and two eights. Your hand holds both kinds of joker, the two of spades and two of hearts, a king, four queens, two tens, a nine, an eight, three fives, five fours, and a three. Open the game.](docs/pictures/en/hand.webp)](https://boyugou.github.io/guandan/play/?lang=en)

The level is 2. Doudou just played a full house, aces over eights. **Can you beat it with a play that even a straight flush can't top?**

<details>
<summary>Show the play</summary>

Play the **two of hearts** on the left with the **five fours** on the right.

At level 2, both twos of hearts are wild. Yours counts as a sixth four. Four or more of a kind make a bomb. A straight flush beats a five-card bomb, but a six-card bomb beats a straight flush. You still have four queens for another bomb.

![The five fours and the two of hearts land on the table. The game calls a six-card bomb.](docs/pictures/en/answer.webp)

[How wild cards work and how bombs rank](docs/rules.en.md)

</details>

## Who's at the table?

<p align="center">
  <img src="src/assets/eggs/0.webp" width="11%" alt="Old Qin, a tea egg">
  <img src="src/assets/eggs/1.webp" width="11%" alt="Sister San, a salted duck egg">
  <img src="src/assets/eggs/2.webp" width="11%" alt="Doudou, a quail egg">
  <img src="src/assets/eggs/3.webp" width="11%" alt="Manman, a red egg">
  <img src="src/assets/eggs/4.webp" width="11%" alt="Little Zhou, a boiled egg">
  <img src="src/assets/eggs/5.webp" width="11%" alt="Big Liu, a farm egg">
  <img src="src/assets/eggs/6.webp" width="11%" alt="Grandpa Jiu, a century egg">
  <img src="src/assets/eggs/7.webp" width="11%" alt="Auntie Mei, a porcelain egg">
</p>

### Four-player table

**Against bots:** tap **VS ROBOTS**. Under **Match setup**, tap the level below a bot's name to change it. There are seven levels, from Beginner to Master, and each bot can have its own.

**With friends:** tap **FRIENDS** and share the link or QR code privately. The host can tap two seats to swap them. Seat your partner across from you, then tap **DEAL**. Bots take the empty seats.

**Have house rules?** Tap the rules beside the table before the deal. Choose how far to climb when you and your partner finish first and second, what happens if you miss the ace, and whether to play with tribute. For a shorter match, choose four or eight rounds.

### Six-player table

In the [web game](https://boyugou.github.io/guandan/play/?lang=en), tap **FRIENDS**, choose **6 players** at the top left, then share the link. Three decks still give everyone 27 cards. **Your team takes every other seat. The player opposite you is an opponent.** The cards are dealt once all six people are here. [Scoring and tribute for six](docs/rules.en.md#13-six-people)

### Staying connected

Keep the host’s tab open and share the link only with the people at your table. Online rooms use public test services and may lose their connection. The Mac app can also host a four-player game on a trusted Wi-Fi network without internet access. Friends join in a browser. [How rooms work](docs/online.md) · [Privacy](PRIVACY.en.md)

## Downloads

The [web game](https://boyugou.github.io/guandan/play/?lang=en) works offline once the table and bots finish loading. On iPhone and iPad, you can [add it to the Home Screen](https://boyugou.github.io/guandan/en/#take). Open it there once while online.

**Playing with six people or on a phone?** [Open the web game](https://boyugou.github.io/guandan/play/?lang=en) or [save it as one HTML file](https://boyugou.github.io/guandan/guandan.html). Both include the latest fixes for the ends of your hand and the seat controls.

The [v1.1.0 prerelease](https://github.com/boyugou/guandan/releases/tag/v1.1.0) also comes in all four formats below. It adds six-player tables and keeps the outer cards in view on phones. In this version, switch Picture to **Simple** before using **Ask to leave** on a small screen.

| [v1.0.0 stable](https://github.com/boyugou/guandan/releases/tag/v1.0.0) · Four players | Get started |
| --- | --- |
| [Single HTML file](https://github.com/boyugou/guandan/releases/latest/download/guandan.html) | Save the file to your computer and double-click it to play offline. |
| [Mac DMG](https://github.com/boyugou/guandan/releases/latest/download/guandan.dmg) | Notarized by Apple for Intel and Apple silicon Macs with macOS 13.3 or later. Drag Guandan to Applications. |
| [Android APK](https://github.com/boyugou/guandan/releases/latest/download/guandan.apk) | Signed for Android 8.0 or later. Keep Android System WebView up to date. |
| [Windows x64 ZIP](https://github.com/boyugou/guandan/releases/latest/download/guandan-windows-x64.zip) | On Windows 10 or 11, extract the entire ZIP and run `Guandan.exe`. The app is unsigned and needs [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) and .NET Framework 4.8. |

The single file includes Courtyard, Lamplight, Reunion, and Lakeside. The apps also let you play on a train or by the fire on a snowy evening. The web game and v1.1.0 apps add the [Night market](src/assets/places/thumb-market.webp). The web game also has the [Desk](src/assets/places/thumb-desk.webp), with rain at the window, and the [Sea of clouds](src/assets/places/thumb-summit.webp), where it is night at level 2 and the sun rises at the ace.

<p align="center">
  <img src="src/assets/places/thumb-yard.webp" width="32%" alt="Courtyard">
  <img src="src/assets/places/thumb-lamp.webp" width="32%" alt="Lamplight">
  <img src="src/assets/places/thumb-feast.webp" width="32%" alt="Reunion"><br>
  <img src="src/assets/places/thumb-lake.webp" width="32%" alt="Lakeside">
  <img src="src/assets/places/thumb-train.webp" width="32%" alt="Train">
  <img src="src/assets/places/thumb-stove.webp" width="32%" alt="Snowy evening">
</p>

[Release notes and SHA-256 checksums](https://github.com/boyugou/guandan/releases/latest) · [Single file built from the latest web game and its checksum](https://boyugou.github.io/guandan/en/#take)

## How the game works

- **Your hand.** On the 3D web table, hold **SORT** to arrange cards by rank, combination, or suit. Try **By combination** and **Keep bombs**, or hold a card to drag it into a group. [Hand layout](src/ui/arrange.ts)
- **The bots.** Beginner and Novice follow hand-written rules. Regular and above use a neural network trained through self-play by [guandan-rl](https://github.com/wlx7/guandan-rl). Master also plays out possible deals. The bots run on your device and never see another player's hand. [How the levels compare](docs/ai.md) (Chinese)
- **The table.** Blender bakes the light in the courtyard. Three.js draws the eggs, cards, and wooden buttons as you play. For a flat table, set **Table style** to **Simple**. [Art and sound](docs/look.md) (Chinese) · [Vision Pro spatial table preview](docs/apple.md#vision-pro-preview)

### Run locally

Use Node.js 22. The repository includes the compiled WebAssembly engine, so you can run the web game without Rust.

```sh
git clone https://github.com/boyugou/guandan.git
cd guandan
npm ci
npm run dev
```

Open the local URL printed in the terminal. [Development and tests](CONTRIBUTING.en.md) · [Add a language](docs/languages.md) (Chinese) · [Package a release](docs/downloads.md)

Did the game judge a hand differently than your table would? [Show us the hand](https://github.com/boyugou/guandan/issues/new). Include the level, the play to beat, and the cards you tried. Hide names, invitation links, and QR codes in public screenshots.

[Apache-2.0](LICENSE) · [Third-party credits and licenses](THIRD_PARTY_NOTICES.en.md)
