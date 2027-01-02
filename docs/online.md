# Rooms on the web

Any page of the game on https can open a room: no app, no server of ours, friends on any network. One link or QR code, and whoever opens it is in. This page is for people who change it.

## How it works

| File | What is in it |
|---|---|
| `src/net/web.ts` | `WebRoom`, the side that deals, does what `Lan` in `src/table/protocol.ts` asks for. `WebLine` is the side of a guest, used by `far` in `link.ts` like a WebSocket |
| `src/net/pair.ts` | one guest and the table: everything arrives once and in order, whichever way it takes |
| `src/net/direct.ts` | the direct way, WebRTC |
| `src/net/mqtt.ts` | the lines to the brokers, MQTT 3.1.1 over WebSocket |
| `src/net/nostr.ts`, `src/net/schnorr.ts` | the second way, when no broker answers |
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
| two of three brokers refuse, or say nothing, or pass nothing on | in after 0.8 s | the same |
| the broker in use falls silent: worst | 1676 | 16 |

A whole joining contains 0.7 s in which the test finds and presses the button. Each number comes from one run with some 33 moves, and losses are dice: a worst case may be worse another time. Loss on the lines to the brokers is imitated as what TCP makes of it, waits that double.

What the guest reads meanwhile: after 3 s without an answer a small “网络较慢，请稍等” over the table, which stays in sight. After about 20 s “连接已断开”, with “网络未连接” or “房主暂时没有响应”, whichever it is. The host reads “本机网络已断开，好友的牌暂由机器人代打” when the page that deals has lost everybody.

### What comes back after what

- **A guest loads the page anew**: the tab remembers the room and goes back in without a question. Same key, same seat.
- **The host loads the page anew**: the table that was kept comes back, and the room opens under the same link, because its key is kept too. Guests are told that the table is there and knock again. “关闭房间” disconnects everybody and tells them, and nobody gets in until the host opens a room again; the key stays, so that room has the same link.
- **The host takes another link** (“换新链接”, at the seats only): a new key. Whoever sits there or waits for a seat is told the new mark (`by: 'link'`) and moves there by itself, back to their own seat; a page of before reads that the room is closed. Every other line is dropped without a word, also one that a changed page has held since it was removed (`tests/renewal.test.ts`). The old link leads nowhere, and the list of removed people is emptied, because it names them by the old link.
- **A page is closed or loses its line**: the broker reads out its last will, and the other side asks whether anybody is still there. No answer within 3.5 seconds means gone. Without a will it takes 15.
- **A phone sleeps**: lines are looked at when the page is seen again. While the phone of the host sleeps or shows another app, the table stands still. Guests read that the host is offline and that the cards wait.
- **Six people**: the table has six chairs (`Scene.seats`), only people sit on them, and nobody begins before all six are here. Nobody is replaced: the table waits without limit for whoever has lost the line, in a round and before the next one. The host may let the simplest legal move be played for that seat until somebody is there again (`Table.stand`). Whoever leaves for good, or is asked to, leaves an empty chair that a friend may take in the middle of the match. A page says how many seats it can show (`seats` in `hello`); one that knows only four reads that the versions do not match. Each guest has five lines for voices; a page of before has three, which is enough at a table of four.
- **The host leaves in the middle of a match**: they are asked first, because the table goes with them, and may let a robot play for them instead. If they go, the match is kept, and guests are told so (`by: 'later'`, which an older page reads as a closed room) and can wait under the same link.

### The room is lent to a friend

Under 移交房间 (in the menu, the settings at the seats, and when the host leaves) the host gives the room to a guest, whose page deals from then on. `src/table/handover.ts` has the messages, `src/ui/lending.ts` what happens on both sides.

- Only between two rounds or at the seats: then every hand is open. The engine gives nothing out during a round (`gd_save_open`), and leaves out the state from which the next cards come. The new device draws its own (`gd_reseed`). No round begins while the question is open.
- Only to a page that says in its `hello` that it can (`takes`). Guests of older versions stay in the room, for them a line breaks and is there again. Rooms on the local network and hosts in an app cannot be given away: the address is that of the device.
- The friend agrees, their page makes sure that no other page of that browser deals, and loads the robots. Then it gets the match without a hand, the key of the room, the seats, and the list of who was removed. It checks that the key belongs to the link by which it came.
- The room is lent. The link stays, and it still belongs to whoever made it. The friend's page keeps the key apart (`guandan.borrowed`) while it deals, and deletes it with the list of removed people when the room is closed, when the friend leaves, or when a page is opened after half an hour without one that dealt there (until then the match can be continued in that room, also in a new page); a page that has slept for half a day closes the room. The friend's own link is not touched. A borrowed room can go back to its owner and to nobody else, and its link cannot be changed there. The raw key of a device is never sent; each is entered by the name that it has in this room only. Badges stay, so whoever was blocked stays blocked.
- The new device has 12 seconds to open the room, counted from when it said that it was ready. The first one listens as a guest. If it reaches the brokers and nobody answers under the key for 20 seconds, it takes the room back with the match as it was. If another page of that browser deals by then, or the host has left meanwhile, the match is kept with its room and can be continued. A device that slept meanwhile, or has no line, counts from the beginning again.
- **The owner opens a room later.** Their page first knocks under the link like a guest (`dealtAt`). If the friend's page answers, one reads 房间还在 X 那里 and can join, or open a room with a new link. If nobody answers for 8 seconds on a line that holds, the link is the owner's again. Without a line nobody can be asked, and no room is opened. If the friend has closed the room while the owner was in it, nobody has to be asked.
- **Two pages never go on dealing under one link.** When the room is lent, the owner's page makes up a word and gives the friend's page only its hash. Once the owner deals again, their page says the word to whoever asks. The page that borrowed asks when its line comes up, when it is seen again, and every 30 seconds. When it hears the word, it stops dealing, deletes the key and comes in as a guest; its match is kept there without the room. Nobody else can send it away like that, because the word is not known to anybody before the owner has the room back. If the room is lent again, the next friend gets the words of the earlier loans (at most eight) and says them too, so that a page which has slept since then gives way to that friend as well. A phone that slept can so deal beside the owner for as long as the question and the answer take.
- **What this cannot do**: the friend had the key. The page of this game deletes it, a changed page could keep it and open a room under the link later, or not give way. The remedy is 换新链接. Lend the room to somebody you trust.

### Who can do what

- **A broker, or anybody who listens there**, sees addresses on the internet, times, and noise whose length grows in steps of 512 bytes. Old messages sent again, spoilt ones and noise change nothing (`tests/browser/web.mjs`, `strangers`).
- **Somebody with the link** can sit down; that is what it is for. They cannot read what the table tells others, because the keys of each guest come from that guest's own secret. They cannot pass for the table, because they do not have the key that belongs to the mark.
- **The key by which a player gets their seat back** is another one at every table, so that no host can use it elsewhere.
- **Whoever the host removes** (移出房间, at the seats or under 换人) stays out of this room: the table keeps their key (`Saved.out`) and refuses it, whatever name they give, after a reload of either side and in the next match. They do not get into the queue either. “已移出 N 人” stands where the host removed them and lets them in again; they have to open the link themselves. A friend who takes the seat comes by the same link. This is the key of one browser: with another device, in a private window or after clearing the browser's data the same person is somebody new. What ends that is “换新链接”. Closing the room does not empty the list. In a local room the address stays the same, so there only the Wi-Fi itself is a limit.
- **Whoever is blocked** (屏蔽: in the chat's list, and under 屏蔽玩家 in the menu and the settings of the room, one list) is neither read nor heard by that listener and cannot ring; whoever shares their microphone is not heard either. The loudspeaker beside a player mutes the voice alone. Both hold on another seat, by another name, after a reload of either page and in a new tab. The device keeps the badges for 12 hours after the game was last opened (`src/mutes.ts`). With a new key the person is somebody new here as well.
- **What the host can prevent before it is said**: with typing switched off in the room's settings the table passes on no typed words, whatever a page sends. Phrases and faces stay. A voice is heard only by choice of who speaks; the host cannot switch off voices for all, only mute for themselves or remove the speaker.
- **举报玩家** opens the page of [the support service](../services/README.md) in the browser. The build takes its address from `GUANDAN_SUPPORT` (`scripts/report.mjs`; on GitHub a variable of the repository). Without it nothing is shown, in the game or on the site. Nothing is handed over but the kind of report. The apps for Android and Windows open nothing outside, so there the address can be copied. The apps need the variable when they are built.
- Everything that arrives goes through `src/table/parse.ts`, from the table as well as from a guest.

### Blocking and moderation

Player badges let the device follow a speaker through a rename, seat change or reconnect. The host uses a fresh random public alias for each new room. Online guests use a room-specific seat key. A saved table can restore the host alias for that invitation. These identifiers are for the game, never for tracking or authenticating a real-world identity.

- The host can turn off typed chat in the rules. Each client checks common abusive language and links locally. The host also filters names before queueing or assigning a seat and filters text before forwarding. A receiving client checks older hosts' messages and names again. These checks cannot catch all abuse or moderate live audio.
- On Apple Vision Pro, choose **Classic table** first to reach these controls.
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
| `broker.hivemq.com:8884`, until the version with the second way | 1.3 s | 0.16 s | “quick, temporary MQTT testing”, “not intended for private or production data” |
| `test.mosquitto.org:8081` | 13 s | 0.16 s to 0.26 s | “free to use it for any application, but please do not abuse or rely upon it for anything of importance” |
| `mqtt.eclipseprojects.io:443`, `public.mqtthq.com:8084` | never | | not used |

None of them promises anything, and all but Mosquitto say that they are for learning and testing. HiveMQ rules out what we do, so it is not used any more (see [below](#who-gets-to-see-what-and-on-what-terms)). Versions before and after that meet over the other three. **It is a guest's place, not ours**: any of them may close, or ask us to stay away. That is why there are two operators and a [second way](#when-no-broker-answers), why the game leaves them as soon as there is a direct connection, and why `BROKERS` in `mqtt.ts` is one line to change. A broker of our own, if the game is ever played by many, would be one more address there.

The client now uses only [Cloudflare STUN](https://developers.cloudflare.com/realtime/turn/faq/) on port 3478. The service sees the public address and timing. Its provider does not promise a specific retention period for STUN logs in that FAQ. The old Xiaomi endpoint no longer has a fallback role.

### Who gets to see what, and on what terms

Read on 2 January 2027. “Logs: not said” means that we looked and found nothing, not that there are none.

| Service | When a device connects | What it gets | Its terms | Logs |
|---|---|---|---|---|
| `broker.emqx.io`, `broker-cn.emqx.io` (EMQ) | host: as long as a room is open on the web. Guest: once they have agreed, as long as they are in the room | IP address, times, sizes, the topic, sealed messages; the page's origin, which a browser sends with a WebSocket | [“Prototype, learn, and test”; “All messages are visible to other users. Do not send sensitive data.”](https://www.emqx.com/en/mqtt/public-mqtt5-broker) The second address is not on that page. The [terms of use](https://www.emqx.com/en/policy/terms-of-use) (6 July 2022) and [privacy policy](https://www.emqx.com/en/policy/privacy-policy) (20 June 2022) are about the website and do not name the broker | not said |
| `broker.hivemq.com` (HiveMQ) | only in older versions | the same | [“it must not be used in Production, Dev, Staging or UAT environments”](https://www.mqtt-dashboard.com/), and who connects has accepted that. The [terms](https://www.hivemq.com/legal/terms-of-service/) (9 September 2026) name this broker and allow “personal, non-commercial, or lawful business evaluation purposes”; the [acceptable use policy](https://www.hivemq.com/legal/acceptable-use-policy/) (9 September 2026) says that its services are “not intended for users under 18” | “technical and usage data (such as IP address, …)” may be collected; how long is not said |
| `test.mosquitto.org` (the Mosquitto project) | the same | the same | [“You are free to use it for any application, but please do not abuse or rely upon it for anything of importance”](https://test.mosquitto.org/) | not said |
| `stun.cloudflare.com` (Cloudflare) | host and guest, whenever a direct connection is looked for: after joining, and again when it breaks or has not come about | IP address and port, time | [“free and unlimited”](https://developers.cloudflare.com/realtime/turn/faq/); no conditions for STUN. The [privacy policy](https://www.cloudflare.com/privacypolicy/) (4 November 2025, a new one from 15 January 2027) does not name it | not said |
| `nos.lol`, `nostr.mom` (one operator) | only after 8 s without any broker | IP address, times, sizes, the topic, sealed messages, a key made for the visit | [terms](https://nos.lol/terms.txt): as it is, for “users and bots” | “we see IP addresses for rate limits, spam checks and firewall bans, and keep an internal ban ledger”; messages about 5 minutes in memory; how long addresses are kept is not said |
| GitHub Pages | when the page is loaded, when it looks for a new version, and with one `HEAD` when no broker answers | IP address, the page asked for, without what stands behind `#` | [GitHub's privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement) | for security, as GitHub says |

- **A game alone, and a room on the local network, connect to none of these** (the web page itself comes from GitHub Pages). In the code only `newWeb` in `src/ui/state.ts` opens a room on the web: by 好友对战 on the web, by 通过互联网邀请好友 in an app, when the host's page is loaded anew in an open room, and by 继续牌局 if friends were in that match, because they come back by the same link.
- **HiveMQ's words do not allow what we do**, however little it is: the published game is use in production. That is why it was taken out. **EMQX's words leave no more than a doubt in our favour**: a game among friends is not learning or testing, and nothing there forbids it either. We use it until there is something of our own ([services/rooms](../services/README.md)), and take it out if they ask.
- **What the store answers say**: “Data Not Collected” (`apple/store/zh.md`) and an empty list in `PrivacyInfo.xcprivacy`. The developer does get nothing. But Apple counts what partners keep for longer than a request needs, and for none of these services do we know how long an address is kept. So the answer cannot be shown to be right as long as rooms on the web use them.

### A network that lets only web pages through

The networks of some firms, schools and hotels let out port 443 and not 8084 or 8081. None of our operators takes MQTT over WebSocket on 443:

- None of them lists it: [EMQX](https://www.emqx.com/en/mqtt/public-mqtt5-broker) has 8084, [Mosquitto](https://test.mosquitto.org/) 8081 and 8091.
- One connection each, on 1 January 2027: the addresses take TLS on 443, but an ordinary web server is there. EMQX answered the upgrade to WebSocket with 301, and Mosquitto with its front page.

So the page says what helps. When no broker has answered for 9 seconds, it asks its own address once (`HEAD`, past everything that is kept). If that answers, the web can be reached and the brokers cannot, and guest and host read that mobile data or a hotspot helps. They need not press anything afterwards. It is asked again after 30 seconds at the earliest, or when the browser tells of another network. Nobody whose brokers answer in time notices any of this.

It cannot be told apart from all brokers being down, so the text says “可能”. Inside the apps the page is not on the web and learns nothing from asking; there it stays at “网络未连接”.

### When no broker answers

After 8 seconds without any broker a page takes a second way: two public relays of Nostr on port 443, `nos.lol` and `nostr.mom` (`src/net/nostr.ts`). As soon as a broker has been there for 30 seconds they are left again. While there is a broker, nobody connects to them, and a guest with a direct connection does not either.

- **Who is helped**: a room in which host and guests have no broker, because both operators are down, or because everybody sits in the same firm, school or hotel that lets only port 443 through.
- **Not helped**: two people of whom only one is behind such a network. The other one has a broker and does not listen on the relays. The guest reads what helps, and so does the host, whose room is open but not for everybody. To help there without a press, every host would have to be connected to the relays all the time.
- **Why these**: of the relays tried they are the ones with [terms](https://nos.lol/terms.txt) (read again on 2 January 2027), and those say “Nostr is open to users and bots”. They promise nothing. Both belong to one operator and run on one machine, so they are one way and not two. `relay.damus.io` passed nothing back in the test. `offchain.pub` and `relay.primal.net` did, but we found no terms of theirs.
- **Their limits** for each address: 100 messages in 10 s, 400 in 5 min, 1,100 in an hour. We keep to 30 and 180. That is enough to meet, after which the game goes directly. If no direct connection comes about either, a match over them is slow and may stall.
- **What we leave there**: events of kind 24933. Kinds from 20000 to 29999 are passed on and not stored; [their page](https://nos.lol/) says that they “live in RAM for about 5 minutes”. In an event are a key made for the visit, the time, the topic and the sealed message.
- **What they see**: addresses and times, as the brokers do, and the same noise. Their page: “we see IP addresses for rate limits, spam checks and firewall bans, and keep an internal ban ledger”, and “There is a possibility that your IP address may leak to AI companies.” How long addresses are kept is not said. That is one more reason not to use them without need.
- Each message is signed (`schnorr.ts`, checked against the values in BIP 340) with that key, which proves nothing about anybody and is thrown away.
- A device whose clock is more than a minute slow is refused by them.

Tried on 1 January 2027 over the real relays, with all brokers switched off in the page: a guest was in 10.1 s after pressing the button, connected directly, and had the right hand.

Exchanging two codes by hand, as the sister project does it, was left out: it takes a step back from each guest to the host.

### In one network

Two devices on the same Wi-Fi find the direct way inside it by themselves: each browser offers its own address (a host candidate), and that pair is the fastest. The internet is needed to meet, and not to play. When it goes away in the middle, the match and the voices go on, nobody reads anything about it, and only who loads the page anew, or comes new, has to wait for it. Where a router keeps its devices apart, as in some hotels and guest networks, the brokers carry the match and there is no voice.

“连接状态” in the menu and in the settings of the room shows for each friend which of these it is (`Direct.route`, from `getStats`): 同一网络直连 only if both ends of the chosen pair are the devices' own addresses and those are of one network, or one of them was a `.local` name, which is answered nowhere else. Otherwise 直接连接, or 经中转连接 without a direct connection. A guest has one connection, to the host.

## Trying it

`node tests/browser/web.mjs dist` runs rooms in real browsers, with brokers in the test itself and without the internet. `… live` uses the public ones, `… solid` takes pictures into `$SHOTS`.
