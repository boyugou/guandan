# 审核备注

App Store Connect › App 审核信息 › 备注，最多 4000 字节。不需要登录账号。两个平台用同一份。审核的人多半读英文，所以英文在前。

```text
Guandan (掼蛋) is a traditional Chinese card game for four players in two teams, played with two decks. There is no account, nothing to buy and no advertising. There is no gambling: no bets, no chips and no virtual currency. The interface is in English or Chinese, after the language of the device; it can be changed in the settings.

A GAME ALONE. Choose PLAY (Play the robots). Three robots sit down with you. Tap cards to select them, then Play, or Pass. Hint selects a move for you. Everything runs on the device, without a connection.

A ROOM ON THE LOCAL NETWORK. No second Apple device is needed, a browser will do:
1. Connect this device and a computer or phone to the same Wi-Fi. (A network that isolates its clients, as many guest networks do, will not work. The Personal Hotspot of the iPhone will.)
2. In the app choose FRIENDS (Play with friends). It shows a QR code and a link such as http://192.168.1.23:8899/. If the system asks about the local network or incoming connections, allow it.
3. Open that link in any browser on the other device. The same table appears there. Choose Join, and another seat if you like.
4. Back in the app, press the red button DEAL. Robots take the seats that are left.
On an iPhone or iPad keep the app in front: the system pauses it in the background. When it is back, the guests reconnect by themselves.

WHAT THE LOCAL NETWORK IS FOR. While a room is open, and only then, the app is a small web server for the devices on the same network. It gives them the pages of the game, which are inside the app, and carries the moves. The local listener accepts private network peers and supported private VPN peers. No internet connection is needed for a local game. The local connection is unencrypted. Use a trusted Wi-Fi network. The host can separately opt into a web link for remote friends. The app shows a disclosure before connecting. Cancel it to keep the game local. Settings includes the offline Privacy Policy. This uses public MQTT and STUN services for connection setup and can relay encrypted moves. The game and AI stay on the host. Players at the same table can send each other preset phrases and, unless the host switches it off, typed messages. Messages stay out of saved games. Players can hide messages from other players and the host can remove a player. There is no matchmaking: only people who were given the link can join.

OPTIONAL VOICE. In a web room, browser participants can choose to share live audio over direct connections. The app can play and forward that audio. Tapping the microphone in the app explains that it can only listen. The app does not request microphone access. Without a direct connection, the game continues without voice.

OFFLINE PLAY. The rules and robot players are bundled with the app. Solo play works offline.

中文：单人点“人机对战”（和机器人打）。联机点“好友对战”，在连着同一个 Wi-Fi 的电脑或手机上，用浏览器打开显示的链接即可入座，不需要第二台苹果设备。
```

按钮的名字要和最后的界面一致，交之前对一遍。
