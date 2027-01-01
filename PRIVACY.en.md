# Privacy

Guandan collects nothing.

- No account, no ads, no analytics.
- Your name, your settings and an unfinished game are kept on your own device. The web version and the single file keep them in the browser, and they are gone when you clear the data of this site. What the apps keep is gone when you delete the app.
- The robots think on your device and ask no server.
- When you play with friends, the game lives on the device that opened the room. We have no server. Names, moves and the short phrases said at the table travel only between the devices at the table, and everyone there can see them.
- **A room opened on the web** needs public servers of others, so that the devices can find each other: four public MQTT relays, run by EMQ, HiveMQ and Eclipse Mosquitto, and two STUN servers, run by Cloudflare and Xiaomi, which tell a device its own address on the internet. After that the devices connect directly. If they cannot, the relays carry the game to the end. Everything that passes through a relay is encrypted on your device first, and the key stands behind the `#` of the invitation link, which a browser sends to no server. These operators cannot see names, cards or what is said, but they can see your IP address, when you were connected and how much was sent. With a direct connection the devices at the table also know each other’s IP addresses. If you neither open a room nor join one, these servers are never contacted.
- **Talking with the microphone** exists only in rooms opened on the web, and only after you tap it. Your voice goes directly from your device to the one that opened the room, which passes it directly on to those at the table who are not in the same room as you. It is encrypted on the way, never goes through a relay, and is never recorded. Where no direct connection is possible there is no voice, and the game goes on. Muting somebody only silences them for you; their voice still reaches your device.
- Anyone who has the link can sit down, so send it only to the people you want. “Close room” makes the link useless.
- **A room opened by an app on the same Wi-Fi** is reached directly by the other devices, through no other server. This connection is not encrypted, so somebody who can watch the traffic of that Wi-Fi may be able to see it too. Open such rooms on networks you trust.
- iPhone, iPad and Mac ask whether the app may use the local network. It is needed only to open a room. You can say no and still play alone.
- The voices and sounds at the table are recordings that come with the game and play on your device.
- The website and the web version are hosted on GitHub Pages. Like any website, GitHub can see who fetches a page; see [its privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement). Once loaded, the web version only checks whether there is a new version, and apart from the rooms described above sends nothing else.
