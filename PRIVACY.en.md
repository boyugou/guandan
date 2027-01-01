# Privacy

The developer does not collect your personal information. Online invitations use third-party services that can see some network information.

- No account, no ads, no analytics.
- Your name, settings, unfinished game and record stay on your device. The record holds the display names of the people you played with and who won. You can erase it there at any time. The web and single-file versions use browser storage. Clearing the corresponding browser data also clears the save. On Android, you can clear app data in Settings.
- The Mac and Windows downloads keep saves in the current user's application data folder, even after you remove the program. To clear them, quit the game and remove its data folder. On Mac this is `~/Library/Application Support/com.boyugou.guandan`. On Windows it is `%LOCALAPPDATA%\Guandan`.
- The robots think on your device and ask no server.
- When you play with friends, the host’s device runs the game. To resume an unfinished game, it saves the players’ display names, appearances and seat identifiers. Everyone at the table can see your moves, preset phrases and any messages you type. The host can turn off typing. The game leaves messages out of the saved match.
- You can mute text and voice separately. The current tab remembers the player identifiers for each choice across reloads. These choices stay on your device.
- **Web rooms and optional web invitations** use public MQTT brokers operated by EMQ, HiveMQ and Eclipse Mosquitto, and STUN servers operated by Cloudflare and Xiaomi, to help devices connect. If a direct connection fails, brokers keep relaying encrypted messages. These services can see IP addresses, connection times and traffic volumes. Devices that connect directly can see each other’s IP addresses. The invitation secret stays after the `#` in the link and is not sent in the page request. We have not verified how long each provider retains connection logs such as IP addresses. Solo games and local invitations alone do not use these public servers.
- **Live voice in web rooms** is optional. In a supported browser, your microphone starts only when you turn it on and allow access. Turn it off or leave the room to stop. The Apple, Android and Windows apps can receive and forward voices but keep their own microphone off.
- Voice travels over encrypted direct connections through the host’s device to players at other locations. When players mark themselves as sitting together, one device handles sound for the group. Muting a player stops playback on your device, which still receives the audio. The game does not record the call or send audio through MQTT brokers. If a direct connection fails, you can keep playing without voice.
- Anyone with the link can take a seat. Share it only with people you want to invite. Closing the web room invalidates the link.
- **Local rooms hosted in the Apple apps** connect guests directly to the host over the local network or a supported private VPN. The local game protocol is unencrypted, so use a network you trust.
- On iPhone, iPad, Mac and Apple Vision Pro, hosting a local room may prompt you to allow local network access. You can decline and still play alone.
- The game includes prerecorded character voices that play on your device.
- The website and the web version are hosted on GitHub Pages. Like any website, GitHub can see who fetches a page; see [its privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement). Apart from web rooms, the loaded game only checks for updates.
