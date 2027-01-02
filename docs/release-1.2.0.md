# 掼蛋 1.2.0

六个人也能打了，一个人就能开六人桌。手牌更好认，设置更好找。

[打开网页版](https://boyugou.github.io/guandan/play/?lang=zh) · [规则](https://boyugou.github.io/guandan/rules/) · [隐私说明](https://github.com/boyugou/guandan/blob/v1.2.0/PRIVACY.md)

## 六人桌

- **六人桌用三副牌**，每人 27 张，隔一个座位是队友。和好友打、自己打都可以，在开始前选「四人」或「六人」。
- **人不够由机器人补位。** 机器人有入门、普通、高手三档，每个座位可以单独设置。
- 提示、托管都能用。有人掉线时由机器人代打，回来以后接着打。

## 看得更清楚

- **花色更好认。** 手里和桌上的花色都放大了，叠着的牌也看得到点数和花色。
- **按牌型排列时，每一组分开摆放并写出牌型**，配牌标明当什么用。
- **设置重新整理过。** 自己的设置和房间的设置分开，声音、出牌、手牌、画面各有一栏，可以调整画质和帧率。所有文字都重新写过。
- 小屏幕和折叠屏上，出过的牌、按钮和名字不再互相遮挡。

## 和好友打牌

- **一个链接一直能用。** 关闭房间以后再开，还是原来的链接。想让旧链接失效，点「换新链接」。
- **可以移交房间。** 房主要离开时，在两副牌之间把房间交给一位好友，其他人继续打。
- **点错了牌可以收回。** 要在下一家出牌前收回，并且对手都同意。独自和机器人打时，自己下次出牌前都能收回。每人每副一次，房主可以关掉。
- **打到一半也能改规则**，从下一副起生效。可以提前结束，也可以「从指定级数打起」，接着打以前没打完的一场。
- **坐满以后可以观看。** 再来的好友能看牌局，看不到任何人的手牌，有空座位时自动入座。
- **聊天短句重新写过**，一共 29 句，点两下就能说，八个角色都有配音。等好友加入时，在座位上也能发。
- 两副牌之间可以换座位，开始前可以随机分队。一场打完，能看到这个房间里每个人赢了几场，也能把结果存成图片。
- 被房主移出的人不能再用原来的链接加入，除非房主允许或对方换了设备。可以屏蔽玩家。昵称和打字里的辱骂和链接会被拦下。
- 第一次联网前会先询问，可以选择只用中转，不让同桌看到你的 IP 地址。

## 一个人玩

- **练牌。** 新增残局题。打完一副可以复盘，回到任何一手重新打，也可以看 AI 建议。
- 和好友的牌局、自己的牌局各保存一场，互不影响。

## 新场景和新装扮

- **云海**：从打 2 的夜里开始，打到 A 时日出。**书桌**：窗外下着雨。现在一共有九个场景，扔出炸弹时，每个场景的反应都不一样。
- **新年装扮**五套：舞狮、鱼灯、糖葫芦、金橘、年画娃娃。在「更换形象」里选。

## 修好的

- 同时打开两个网页时，牌局不再互相覆盖。
- 战绩不再把同一副牌重复计入，中途换座位后也按实际打的那一方记。
- 牌局没能保存时会提示。
- 手机上的返回手势先关闭面板，离开牌局前会询问。
- 手机横屏的六人房间里，点移出房间不会再误发牌（[#58](https://github.com/boyugou/guandan/issues/58)）。
- 房主的网页在后台时，机器人和出牌时限照常进行。手机锁屏后牌局仍会暂停。
- 用 Mac、iPhone 或 iPad 应用开房时，退出应用再打开，点「继续牌局」，房间会重新打开，好友自动回来。
- Android 应用不再自动放大文字。

## 下载

| 文件 | 打开方式 |
| --- | --- |
| [单文件 HTML](https://github.com/boyugou/guandan/releases/download/v1.2.0/guandan.html) | 下载到电脑，双击就能离线打。 |
| [Mac DMG](https://github.com/boyugou/guandan/releases/download/v1.2.0/guandan.dmg) | 已签名并通过 Apple 公证。支持 macOS 13.3 及以上的 Apple 芯片和 Intel 机型。 |
| [Android APK](https://github.com/boyugou/guandan/releases/download/v1.2.0/guandan.apk) | 已签名。支持 Android 8.0 及以上，可以覆盖旧版本安装。 |
| [Windows x64 ZIP](https://github.com/boyugou/guandan/releases/download/v1.2.0/guandan-windows-x64.zip) | Windows 10 或 11。完整解压后打开 `Guandan.exe`。程序未签名，需要 WebView2 和 .NET Framework 4.8。 |

[SHA-256 校验值](https://github.com/boyugou/guandan/releases/download/v1.2.0/SHA256SUMS)

## 已知限制

- 六人桌没有复盘和残局题，也还没有用六台真实设备一起测试过。
- 联机使用公共服务器，有时会连不上。房主的手机锁屏或切换到其他应用时，牌局会暂停。
- 语音需要设备之间直接连接，只能在浏览器里说话。应用里只能收听。
- 移交房间只能在网页版之间进行，同一 Wi-Fi 的房间和应用开的房间不能移交。
- 好友还在用旧版网页时，请对方刷新。旧版网页看不到部分新功能，房主换新链接时会显示房间已关闭。

## English

Six can play now, with friends or with bots. Cards are easier to read, and settings are easier to find.

**Six players**

- **Three decks, 27 cards each.** Teammates take alternating seats. Choose four or six players before you start, with friends or alone.
- **Bots fill the empty seats.** They have three levels, Beginner, Regular and Expert, and you can set each seat separately.
- Hints and autoplay work too. A bot plays for anyone who loses the connection until they are back.

**Easier to read**

- **Larger suits** in the hand and on the table. Cards that overlap still show rank and suit.
- **Hands sorted by combination** show each group apart with its name, and what a wild card stands for.
- **Settings in order.** Your own settings and those of the room are apart, with sections for sound, playing, hand and picture. You can set picture quality and frame rate.
- On small and folding screens, plays, buttons and names no longer cover each other.

**With friends**

- **Your link keeps working.** Close the room, open it again, and friends can use the same link. Choose **New link** to end the old one.
- **Hand over the room.** Before leaving, the host can give the room to a friend between rounds while the others play on.
- **Take back a misplay** before the next player plays, if all opponents agree. Alone against bots you can do so until you play again. Once per round each, and the host can turn it off.
- **Change the rules during a match**, from the next round on. You can also end a match early, or begin at the levels where an earlier one stopped.
- **Watch a full table.** More friends can look on without seeing any hand. They get a seat when one is free.
- **New quick phrases**: 29 lines, each two taps away and spoken by all eight characters in Chinese. You can send them at the seats too, while friends arrive.
- Change seats between rounds, draw random teams, see how many matches each person has won in the room, and save the result as a picture.
- Someone the host removed cannot return by the same link unless the host allows it or they use another device. You can block players. Abusive words and links are filtered from names and messages.
- The game asks before it goes online for the first time. Choose **Relay only** to keep your IP address from the other players.

**On your own**

- **Practice** with endgames. After a round you can review it, go back to any play, try another one and see what the AI suggests.
- The game keeps one match with friends and one of your own.

**New places and outfits**

- **Sea of clouds** begins at night at level 2, and the sun rises at the ace. The **Desk** has rain at the window. There are nine places now, and each reacts to a bomb in its own way.
- Five **New Year outfits**.

**Fixed**

- Two open tabs no longer overwrite each other's match.
- Your record counts each round once, and for the side you played on even if you change seats later.
- The game tells you when a match could not be saved.
- The back gesture closes panels first and asks before you leave a match.
- Removing a guest in the six-player room no longer deals by mistake on a phone held sideways ([#58](https://github.com/boyugou/guandan/issues/58)).
- Bots and turn timers keep going while the host's tab is in the background. A locked phone still pauses the match.
- A room opened in the Mac, iPhone or iPad app opens again when the host quits the app and comes back to the match. Friends return by themselves.
- The Android app no longer enlarges text by itself.

**Known limits**

- A table of six has no review and no endgames. It has not been tested on six physical devices together.
- Online rooms use public servers and may fail to connect. The match pauses while the host's phone is locked or shows another app.
- Voice needs a direct connection, and you can speak only in a browser. The apps can only listen.
- A room can be handed over only between browsers, not from the apps or a local Wi-Fi room.
- Friends with an older page should reload it. An older page lacks some of the new features and says that the room is closed when the host takes a new link.
- The voices at the table speak Chinese.

Downloads: [HTML](https://github.com/boyugou/guandan/releases/download/v1.2.0/guandan.html) · [Mac](https://github.com/boyugou/guandan/releases/download/v1.2.0/guandan.dmg) (notarized) · [Android](https://github.com/boyugou/guandan/releases/download/v1.2.0/guandan.apk) (signed) · [Windows x64](https://github.com/boyugou/guandan/releases/download/v1.2.0/guandan-windows-x64.zip) (unsigned) · [SHA-256](https://github.com/boyugou/guandan/releases/download/v1.2.0/SHA256SUMS)
