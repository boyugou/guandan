# 审核备注

App Store Connect › App 审核信息 › 备注，最多 4000 字节。不需要登录账号。两个平台用同一份。审核的人多半读英文，所以英文在前。

```text
Guandan (掼蛋) is a traditional Chinese card game for four players in two teams, played with two decks. There is no account, nothing to buy and no advertising. There is no gambling: no bets, no chips and no virtual currency. The interface is in English or Chinese, after the language of the device; it can be changed in the settings.

A GAME ALONE. Choose Play the robots. Three robots sit down with you. Tap cards to select them, then Play, or Pass. Hint selects a move for you. Everything runs on the device, without a connection.

A ROOM ON THE LOCAL NETWORK. No second Apple device is needed, a browser will do:
1. Connect this device and a computer or phone to the same Wi-Fi. (A network that isolates its clients, as many guest networks do, will not work. The Personal Hotspot of the iPhone will.)
2. In the app choose Play with friends. It shows a QR code and a link such as http://192.168.1.23:8899/. If the system asks about the local network or incoming connections, allow it.
3. Open that link in any browser on the other device. The same table appears there. Choose Join, and another seat if you like.
4. Back in the app, press the red button DEAL. Robots take the seats that are left.
On an iPhone or iPad keep the app in front: the system pauses it in the background. When it is back, the guests reconnect by themselves.

A ROOM OVER THE INTERNET (optional). In an open room, “Friends elsewhere? Get a link for the web” makes a link that works from any network. The devices find each other through public MQTT relays and STUN servers and then connect directly with WebRTC. If that fails the relays carry the game, encrypted end to end. We run no server.

WHAT THE LOCAL NETWORK IS FOR. While a room is open, and only then, the app is a small web server for the devices on the same network. It gives them the pages of the game, which are inside the app, and carries the moves. It answers only private addresses. Players at the same table can send each other preset phrases and typed messages, and in rooms over the internet they can talk. Any player can be muted, and the host can turn typing off. There is no matchmaking: one gets in only with the link.

THE APP IS THE WHOLE GAME. Its rules and the robots are inside the app. It loads nothing from a website. We collect no data.

中文：单人点“和机器人打”。联机点“开房间，和朋友打”，在连着同一个 Wi-Fi 的电脑或手机上，用浏览器打开显示的链接即可入座，不需要第二台苹果设备。
```

按钮的名字要和最后的界面一致，交之前对一遍。
