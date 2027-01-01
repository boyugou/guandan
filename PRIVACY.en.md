# Privacy

The developer does not collect your personal information. Online invitations use third-party services that can see some network information.

- No account, no ads, no analytics.
- Your name, your settings and an unfinished game are kept on your own device. The web version and the single file keep them in the browser, and they are gone when you clear the data of this site. What the apps keep is gone when you delete the app.
- The robots think on your device and ask no server.
- When you play with friends, the host’s device runs the game. Everyone at the table sees your name, your moves and what you say there, in preset phrases or typed. Messages are not kept once the room is closed.
- **Your microphone** is used only after you turn it on yourself, and only in rooms on the web. Your voice goes over an encrypted direct connection to the host’s device, which passes it on to the others at the table. It never goes through a broker, and the game does not record it.
- **Web rooms and optional web invitations** use public MQTT brokers operated by EMQ, HiveMQ and Eclipse Mosquitto, and STUN servers operated by Cloudflare and Xiaomi, to help devices connect. If a direct connection fails, brokers keep relaying encrypted messages. These services can see IP addresses, connection times and traffic volumes. Devices that connect directly can see each other’s IP addresses. The invitation secret stays after the `#` in the link and is not sent in the page request. We have not verified how long each provider retains connection logs such as IP addresses. Solo games and local invitations alone do not use these public servers.
- **Talking with the microphone** exists only in web rooms, and only after you tap it. Your voice goes directly from your device to the host’s, which passes it directly on to those at the table who are not in the same room as you. It is encrypted on the way, never goes through a broker, and the game does not record it. Where no direct connection is possible there is no voice, and the game goes on. Muting somebody only silences them for you; their voice still reaches your device.
- Anyone with the link can take a seat. Share it only with people you want to invite. Closing the web room invalidates the link.
- **Local rooms hosted in the app** connect guests directly to the host over the local network or a supported private VPN. The local game protocol is unencrypted, so use a network you trust.
- iPhone, iPad and Mac ask whether the app may use the local network. It is needed only to open a room. You can say no and still play alone.
- The voices and sounds at the table are recordings that come with the game and play on your device.
- The website and the web version are hosted on GitHub Pages. Like any website, GitHub can see who fetches a page; see [its privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement). Apart from web rooms, the loaded game only checks for updates.
