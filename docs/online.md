# Rooms on the web

Any page of the game on https can open a room: no app, no server of ours, friends on any network. One link or QR code, and whoever opens it is in. This page is for people who change it.

## How it works

| File | What is in it |
|---|---|
| `src/net/web.ts` | `WebRoom`, the side that deals, does what `Lan` in `src/table/protocol.ts` asks for. `WebLine` is the side of a guest, used by `far` in `link.ts` like a WebSocket |
| `src/net/pair.ts` | one guest and the table: everything arrives once and in order, whichever way it takes |
| `src/net/direct.ts` | the direct way, WebRTC |
| `src/net/mqtt.ts` | the lines to the brokers, MQTT 3.1.1 over WebSocket |
| `src/net/seal.ts` | keys and sealing |
| `src/ui/invite.tsx` | the link and the QR code |
| `src/net/voice.ts`, `src/ui/voice.tsx` | talking |
| `src/ui/together.tsx` | people in the same room |

1. The page that deals makes a pair of keys (ECDH, P-256). The link ends in `#r=` and 16 bytes, a hash of the public key: the **mark**. What stands behind `#` a browser sends to nobody.
2. Both sides connect to all brokers at once and meet on a topic made from the mark (HKDF). The guest knocks, the table answers with its public key, and the guest checks it against the mark. These two messages are sealed with a key that also comes from the mark.
3. From then on each guest has keys of their own with the table, one for each direction (AES-GCM). The guest is in and can play. All of it goes over one broker, the one that answered last, and over all of them when something is not confirmed in time: what an answer usually takes, and a little more.
4. If both players allow it, the two look for a direct connection, with their descriptions sent over the sealed line. Once it is open, the game moves there and the brokers carry nothing but a sign of life. If it breaks, the brokers take over without a gap, and the guest tries again later.

### Who can see network addresses

Before a device goes online for the first time it asks once: connect (directly where that works), use the encrypted relay alone, or stay offline. The answer is kept in `guandan.online`, for this device and for the services named in the question (`SERVICES` in `src/ui/state.ts`: count it up when they change, and everybody is asked anew). It is changed under 个人设置 → 网上联机, from the next room on. [ICE may expose addresses](https://www.w3.org/TR/webrtc/#dom-rtcicecandidate-address) to the other party before a direct connection works. Relay only keeps both endpoints from gathering candidates or opening a voice path for that pair. The relay still handles connection metadata. A second guest can use a different setting.

A tab can resume its room when it is loaded anew, as long as the answer is there. Both ends must explicitly enable the direct path in the handshake. An older game lacks the choice and can initiate its own handshake, so update all devices. A new device never sends its own candidates to an older version. Run `node tests/browser/web.mjs dist privacy relayChoice` to check both roles and reloads.

### Bad networks

What was lost must not hold up the rest for long:

- The direct channel does not keep order; `pair.ts` does. With order kept by the browser, one lost packet stopped everything behind it for seconds.
- Whoever gets a message with a gap before it says so at once, and what is missing is sent again at once.
- For 12 seconds after a loss everything goes both ways: directly, twice a moment apart, and over all brokers.
- Messages are made smaller (deflate) for whoever can read that. Late in a round the table is 3.2 KB without and 0.8 KB with it, so one packet and not three. Lengths still grow in steps of 512 bytes.
- The guest looks for a new direct connection when the old one is silent for 7.5 s or the browser calls it broken. The old one serves until the new one is open.
- When something stays without an answer, the lines to the brokers are tried too: after a change of network they may be dead without having said so.
- Opening an invitation may fetch the game from its web host. The policy comes with the game and can be read before any relay or STUN connection. Only an accepted online session may reconnect on reload. An old tab or a saved match without the answer cannot authorize a connection.

Measured with `node tests/browser/web.mjs dist weather`, Chromium, one guest on a bad network, the host on a good one, one match each. Times in ms; the delay is there and back; “middle / nine of ten / worst” from the table to the guest. With a delay of 800 nothing can arrive before 400.

| The guest's network | Before | Now |
|---|---|---|
| 300 ms, 5 % lost | 153 / 467 / 801 | 154 / 167 / 444 |
| 800 ms, 5 % | 405 / 2021 / 2143 | 404 / 413 / 1498 |
| 800 ms, 20 % | 2066 / 3072 / 3696 | 409 / 1993 / 2725; in another run 405 / 591 / 1803 |
| 800 ms, 20 %, brokers only | 1407 / 2114 / 3108 | 405 / 413 / 416; in another run 405 / 1404 / 1422 |
| in the room at 300 ms, 5 % | 3078 | 1521 |
| in the room at 800 ms, 20 % | 7549 | 5015 |
| no network for 30 s, then back: news after | 15145 | 565 |
| another network, and nobody says so: news after | 38652 | 5963 |
| the same over brokers only | 35881 | 10832 |
| three of four brokers refuse, or say nothing, or pass nothing on | in after 0.8 s | the same |
| the broker in use falls silent: worst | 1676 | 16 |

A whole joining contains 0.7 s in which the test finds and presses the button. Each number comes from one run with some 33 moves, and losses are dice: a worst case may be worse another time. Loss on the lines to the brokers is imitated as what TCP makes of it, waits that double.

What the guest reads meanwhile: after 3 s without an answer a small “网络较慢，请稍等” over the table, which stays in sight. After about 20 s “连接已断开”, with “网络未连接” or “房主暂时没有响应”, whichever it is. The host reads “本机网络已断开，好友的牌暂由机器人代打” when the page that deals has lost everybody.

### What comes back after what

- **A guest loads the page anew**: the tab remembers the room and goes back in without a question. Same key, same seat.
- **The host loads the page anew**: the table that was kept comes back, and the room opens under the same link, because its key is kept too. Guests are told that the table is there and knock again. It ends with “关掉房间”: then the key is thrown away and the old link leads nowhere.
- **A page is closed or loses its line**: the broker reads out its last will, and the other side asks whether anybody is still there. No answer within 3.5 seconds means gone. Without a will it takes 15.
- **A phone sleeps**: lines are looked at when the page is seen again. While the phone of the host sleeps or shows another app, the table stands still. Guests read that the host is offline and that the cards wait.
- **Six people**: the table has six chairs (`Scene.seats`), only people sit on them, and nobody begins before all six are here. Nobody is replaced: the table waits without limit for whoever has lost the line, in a round and before the next one. The host may let the simplest legal move be played for that seat until somebody is there again (`Table.stand`). Whoever leaves for good, or is asked to, leaves an empty chair that a friend may take in the middle of the match. A page says how many seats it can show (`seats` in `hello`); one that knows only four reads that the versions do not match. Each guest has five lines for voices; a page of before has three, which is enough at a table of four.
- **The host leaves in the middle of a match**: they are asked first, because the table goes with them, and may let a robot play for them instead. If they go, the match is kept, and guests are told so (`by: 'later'`, which an older page reads as a closed room) and can wait under the same link.

### Rooms after a reload or an update

The table, its room binding and the way each seat entered are kept together in `guandan.table` (and the lobby snapshot `guandan.seats`). The binding holds the room type (`offline`, `web`, `lan`, `mixed`), the web mark and key (kept only on the device that deals), and whether the web room is valid, waiting for confirmation or closed. A seat's source (`host`, `lan`, `web`, `unknown`) and its web mark follow the person when they change seats; none of this is sent in a `Scene`.

- **The host loads a page anew** (a refresh, or a new version of the page): a pure web room and a mixed room come back under the same link; a local-only room still waits for the host to open it again. A page that was only in the lobby loads that lobby, not an older match. A table mark in the tab picks the right saved table.
- **The host pauses and comes back**: a pure web room opens by itself with the old link. In a mixed room the local entrance is opened again and the saved web entrance follows it; one entrance does not rebuild the other. If the brokers are down the old mark is kept and retried; asking again does not create a second online entrance.
- **Closing a room on purpose** removes its binding and old link and keeps the match; offline seats are released for the next invitation, while an original guest who comes back under the same name can still find their old seat. Closing one room never changes the binding of another table. A new invitation makes a new link before it replaces the binding and releases only the old web room's offline seats.
- **Old saves** (1.1.0 without a binding, or the first fix with `room` inside the table): a save that already has a room and a match uses them and ignores a global `guandan.room`. Older saves without one are matched against the old room key and the seat snapshot. When they agree, the old link opens as a **candidate**; only an original guest's identity (same key, through the web entrance) confirms it, and strangers get no seat, scene, chat or voice before that. After 30 seconds the host is told that the old link could not be restored so they can keep waiting or invite again. When the room information is missing, damaged or conflicts with the snapshot, the match is kept, the old link is not reused, and the host is offered a new invitation. Seats whose old source cannot be known are not cleared in bulk; the host releases them one by one.
- **Old recordings** keep their `v: 1` outer shape. New fields (processed rounds and a revision number) are added beside the old counts, and both old de-duplication strings are recognized so an already counted round is not added again. Clearing the record keeps the processed marks and the old marker, so an old result does not refill it.

### Who can do what

- **A broker, or anybody who listens there**, sees addresses on the internet, times, and noise whose length grows in steps of 512 bytes. Old messages sent again, spoilt ones and noise change nothing (`tests/browser/web.mjs`, `strangers`).
- **Somebody with the link** can sit down; that is what it is for. They cannot read what the table tells others, because the keys of each guest come from that guest's own secret. They cannot pass for the table, because they do not have the key that belongs to the mark.
- **The key by which a player gets their seat back** is another one at every table, so that no host can use it elsewhere.
- Everything that arrives goes through `src/table/parse.ts`, from the table as well as from a guest.

### Blocking and moderation

Player badges let the device follow a speaker through a rename, seat change or reconnect. The host uses a fresh random public alias for each new room. Online guests use a room-specific seat key. A saved table can restore the host alias for that invitation. These identifiers are for the game, never for tracking or authenticating a real-world identity.

- The host can turn off typed chat in the rules. Each client checks common abusive language and links locally. The host also filters names before queueing or assigning a seat and filters text before forwarding. A receiving client checks older hosts' messages and names again. These checks cannot catch all abuse or moderate live audio.
- Use **Settings → Block players** at the seats or **Menu → Block players** during play. **Recent** also has a shortcut. Text, reactions, nudges and voice are muted locally. A shared microphone is muted as a group. Separate text and voice mutes are preserved. On Apple Vision Pro, choose **Classic table** first.
- A host can then remove the blocked player and prevent that ID from being seated again in the room. Re-admitting an ID leaves the local mute in place. These lists use tab storage, or page memory if storage is unavailable. A new tab, identity or device may evade a block. Close the room to revoke the invitation.
- See the [support service](../services/README.md) for the operator procedure. A private report requires a deployed inbox. Never share an invite or identify a player in a public issue.

## Talking

- **Off until tapped**, and off again when the page is loaded anew. Only rooms on the web have it: a page on plain http gets no microphone from a browser.
- **A star, not a mesh**: each guest has the one connection to the page that deals, with three lines for voices that are there from the start. That page passes the voices on by putting the track of one guest on the line to another. It costs its network up to three voices out for each guest, and it can hear everybody, which everybody at the table can anyway.
- **Without a direct connection there is no voice.** The brokers never carry it, and whoever taps the microphone is told so.
- The browser takes away echo and noise. While somebody speaks, the robots, the music and the rest get quieter, and the egg of whoever speaks moves. Muting somebody is for oneself only.
- **The apps** hear voices and pass them on, but have no microphone yet: nobody has tried it there, and it takes a permission text and, in the Mac store, an entitlement.

- **When the microphone is taken away**: during a call it waits and goes on afterwards. When headphones go and it ends with them, the page opens the one that is there now, once, and only while the page is seen; if that fails it is off. If nothing at all has come in for six seconds after it was opened, the page says that it may be switched off somewhere.
- **When one hears nobody**: a page that was not touched yet may not make a sound on an iPhone, so it says “点一下屏幕就能听到” for as long as that lasts. Voices that the system stopped in the background are started again when the page is seen. Whoever only listens is told too when the connection for voices has been gone for 2.5 seconds.
- All of this is played by the page in `web.mjs`, `mishaps`. What an iPhone really does is not known: [voice-test.md](voice-test.md) is a test of five minutes with real devices.

### People in the same room

Two devices side by side would play everything twice, and each microphone would hear the other's loudspeaker. So each room has one device that is heard, and only that one has its microphone open: its browser knows what it plays and can take it out of what it records.

- Everybody says it **of themselves** (`{ do: 'place', with }`), and it is their own device that falls silent. Nobody can silence anybody else by claiming to sit beside them.
- `{ do: 'loud' }` takes the role over, with one tap on the crossed-out loudspeaker. The microphone of the other device closes.
- The table decides (`gather` in `table.ts`): when the device that is heard goes, the next one there takes over and keeps the role. A device that sleeps is gone when its line is, after 15 seconds at most.
- The table does not send a voice to any device in the room it comes from, nor to a silent one (`hears` in `voice.ts`). It is not muted there: it never arrives.
- A silent device still plays what only its owner needs: touches, sorting, the last seconds, “your turn” (`OWN` in `src/audio/index.ts`).
- In rooms on the web everybody is apart at first. Who comes by an address of the local Wi-Fi is put into the host's room once, and told so on the screen. Tailscale does not count as near.

## Brokers and STUN servers

See the [network and retention review](../services/README.md) for the host and guest paths, the legacy endpoints and the separate Workers for private rooms and support. The presence of server code alone does not change the endpoints in a client.

Tried on 1 January 2027 from one Mac at home. “Ready” is connected and subscribed:

| Broker | Ready after | There and back, median | What its operator says |
|---|---|---|---|
| `broker.emqx.io:8084` | 1.1 s | 0.16 s | “Prototype, learn, and test”; “Do not send sensitive data” |
| `broker-cn.emqx.io:8084` | 1.1 s | 0.16 s | the same operator |
| `broker.hivemq.com:8884` | 1.3 s | 0.16 s | “quick, temporary MQTT testing”, “not intended for private or production data” |
| `test.mosquitto.org:8081` | 13 s | 0.16 s to 0.26 s | “free to use it for any application, but please do not abuse or rely upon it for anything of importance” |
| `mqtt.eclipseprojects.io:443`, `public.mqtthq.com:8084` | never | | not used |

None of them promises anything, and three say that they are for testing. **It is a guest's place, not ours**: any of them may close, or ask us to stay away. That is why there are three operators, why the game leaves them as soon as there is a direct connection, and why `BROKERS` in `mqtt.ts` is one line to change. A broker of our own, if the game is ever played by many, would be one more address there.

The client now uses only [Cloudflare STUN](https://developers.cloudflare.com/realtime/turn/faq/) on port 3478. The service sees the public address and timing. Its provider does not promise a specific retention period for STUN logs in that FAQ. The old Xiaomi endpoint no longer has a fallback role.

### A network that lets only web pages through

The networks of some firms, schools and hotels let out port 443 and not 8084, 8884 or 8081. None of our three operators takes MQTT over WebSocket on 443:

- None of them lists it: [EMQX](https://www.emqx.com/en/mqtt/public-mqtt5-broker) has 8084, [HiveMQ](https://www.mqtt-dashboard.com/) 8884, [Mosquitto](https://test.mosquitto.org/) 8081 and 8091.
- One connection each, on 1 January 2027: all four addresses take TLS on 443, but an ordinary web server is there. Three answered the upgrade to WebSocket with 301, and Mosquitto with its front page.

So the page says what helps. When no broker has answered for 9 seconds, it asks its own address once (`HEAD`, past everything that is kept). If that answers, the web can be reached and the brokers cannot, and guest and host read that mobile data or a hotspot helps. They need not press anything afterwards. It is asked again after 30 seconds at the earliest, or when the browser tells of another network. Nobody whose brokers answer in time notices any of this.

It cannot be told apart from all brokers being down, so the text says “好像”. Inside the apps the page is not on the web and learns nothing from asking; there it stays at “网络未连接”.

There is no way in without any broker. Exchanging two codes by hand, as the sister project does it, was left out: it takes a step back from each guest to the host, and would only help when three operators are down at once.

## Trying it

`node tests/browser/web.mjs dist` runs rooms in real browsers, with brokers in the test itself and without the internet. `… live` uses the public ones, `… solid` takes pictures into `$SHOTS`. `node tests/browser/recovery.mjs --candidate dist --original <1.1.0 build> [--browser chromium] [A01 …]` runs mixed rooms, faults and upgrades under the same address; a case needs an old build only for the cross-version ones (`B01`–`B06`, `E01`).
