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
3. From then on each guest has keys of their own with the table, one for each direction (AES-GCM). The guest is in and can play. All of it goes over one broker, the one that answered last, and over all of them when nothing is confirmed for 1.3 seconds.
4. Meanwhile the two look for a direct connection, with their descriptions sent over the sealed line. Once it is open, the game moves there and the brokers carry nothing but a sign of life. If it breaks, the brokers take over without a gap, and the guest tries again later.

### What comes back after what

- **A guest loads the page anew**: the tab remembers the room and goes back in without a question. Same key, same seat.
- **The host loads the page anew**: the table that was kept comes back, and the room opens under the same link, because its key is kept too. Guests are told that the table is there and knock again. It ends with “关掉房间”: then the key is thrown away and the old link leads nowhere.
- **A page is closed or loses its line**: the broker reads out its last will, and the other side asks whether anybody is still there. No answer within 3.5 seconds means gone. Without a will it takes 15.
- **A phone sleeps**: lines are looked at when the page is seen again. While the phone of the host sleeps or shows another app, the table stands still. Guests read that the host is offline and that the cards wait.
- **The host leaves in the middle of a match**: they are asked first, because the table goes with them, and may let a robot play for them instead. If they go, the match is kept, and guests are told so (`by: 'later'`, which an older page reads as a closed room) and can wait under the same link.

### Who can do what

- **A broker, or anybody who listens there**, sees addresses on the internet, times, and noise whose length grows in steps of 512 bytes. Old messages sent again, spoilt ones and noise change nothing (`tests/browser/web.mjs`, `strangers`).
- **Somebody with the link** can sit down; that is what it is for. They cannot read what the table tells others, because the keys of each guest come from that guest's own secret. They cannot pass for the table, because they do not have the key that belongs to the mark.
- **The key by which a player gets their seat back** is another one at every table, so that no host can use it elsewhere.
- Everything that arrives goes through `src/table/parse.ts`, from the table as well as from a guest.

## Talking

- **Off until tapped**, and off again when the page is loaded anew. Only rooms on the web have it: a page on plain http gets no microphone from a browser.
- **A star, not a mesh**: each guest has the one connection to the page that deals, with three lines for voices that are there from the start. That page passes the voices on by putting the track of one guest on the line to another. It costs its network up to three voices out for each guest, and it can hear everybody, which everybody at the table can anyway.
- **Without a direct connection there is no voice.** The brokers never carry it, and whoever taps the microphone is told so.
- The browser takes away echo and noise. While somebody speaks, the robots, the music and the rest get quieter, and the egg of whoever speaks moves. Muting somebody is for oneself only.
- **The apps** hear voices and pass them on, but have no microphone yet: nobody has tried it there, and it takes a permission text and, in the Mac store, an entitlement.

### People in the same room

Two devices side by side would play everything twice, and each microphone would hear the other's loudspeaker. So each room has one device that is heard, and only that one has its microphone open: its browser knows what it plays and can take it out of what it records.

- Everybody says it **of themselves** (`{ do: 'place', with }`), and it is their own device that falls silent. Nobody can silence anybody else by claiming to sit beside them.
- `{ do: 'loud' }` takes the role over, with one tap on the crossed-out loudspeaker. The microphone of the other device closes.
- The table decides (`gather` in `table.ts`): when the device that is heard goes, the next one there takes over and keeps the role. A device that sleeps is gone when its line is, after 15 seconds at most.
- The table does not send a voice to any device in the room it comes from, nor to a silent one (`hears` in `voice.ts`). It is not muted there: it never arrives.
- A silent device still plays what only its owner needs: touches, sorting, the last seconds, “your turn” (`OWN` in `src/audio/index.ts`).
- In rooms on the web everybody is apart at first. Who comes by an address of the local Wi-Fi is put into the host's room once, and told so on the screen. Tailscale does not count as near.

## Brokers and STUN servers

Tried on 1 January 2027 from one Mac at home. “Ready” is connected and subscribed:

| Broker | Ready after | There and back, median | What its operator says |
|---|---|---|---|
| `broker.emqx.io:8084` | 1.1 s | 0.16 s | “Prototype, learn, and test”; “Do not send sensitive data” |
| `broker-cn.emqx.io:8084` | 1.1 s | 0.16 s | the same operator |
| `broker.hivemq.com:8884` | 1.3 s | 0.16 s | “quick, temporary MQTT testing”, “not intended for private or production data” |
| `test.mosquitto.org:8081` | 13 s | 0.16 s to 0.26 s | “free to use it for any application, but please do not abuse or rely upon it for anything of importance” |
| `mqtt.eclipseprojects.io:443`, `public.mqtthq.com:8084` | never | | not used |

None of them promises anything, and three say that they are for testing. **It is a guest's place, not ours**: any of them may close, or ask us to stay away. That is why there are three operators, why the game leaves them as soon as there is a direct connection, and why `BROKERS` in `mqtt.ts` is one line to change. A broker of our own, if the game is ever played by many, would be one more address there.

STUN: `stun.cloudflare.com` (26 ms) and `stun.miwifi.com` (0.2 s, reachable in China). Neither publishes terms for it. They see the address of a device, and nothing about the game.

There is no way in without any broker. Exchanging two codes by hand, as the sister project does it, was left out: it takes a step back from each guest to the host, and would only help when three operators are down at once.

## Trying it

`node tests/browser/web.mjs dist` runs rooms in real browsers, with brokers in the test itself and without the internet. `… live` uses the public ones, `… solid` takes pictures into `$SHOTS`.
