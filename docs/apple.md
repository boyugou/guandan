# Mac, iPad, iPhone and Vision Pro

A small Swift app around the web version. It adds what no web page can do: open a room on the local network, into which friends come with any browser. This page is for people who change it, and for the owner, who alone can publish it. It was modelled on the app of the sister project [diufang](https://github.com/boyugou/diufang).

## Build it

It takes a Mac, Node 22 or later and Xcode 26 or later. Open Xcode once and install the iOS runtime. No account is needed.

| Command | What comes out without an account | With one |
|---|---|---|
| `npm run mac` | `apple/build/guandan-<version>-unsigned.dmg`, for this Mac only | `guandan-<version>.dmg`, signed, notarized and stapled |
| `npm run mas` | `apple/build/sandbox/Guandan.app`, in the sandbox of the store, for this Mac only | `guandan-<version>.pkg` for App Store Connect |
| `npm run ios` | `apple/build/simulator/Guandan.app`: drag it onto a simulator | `guandan-<version>.ipa` besides |
| `npm run vision` | `apple/build/vision-simulator/Guandan.app` | `guandan-<version>-vision.ipa` for App Store Connect |
| `npm run relay` | the room without an app, in Node, from `dist/` | |
| `npm run icons` | all icons and the ground of the disk image, from `art/icon-1024.png` | |

The first four commands build the web version first. `node scripts/apple.mjs mac --web <dir>` takes another folder instead. The version comes from `package.json` and the build number uses UTC. To work in Xcode, run one of them first, then open `apple/Guandan.xcodeproj`. Do not choose a team there: Xcode would write it into the project, which is public.

## How it works

| File | What is in it |
|---|---|
| `apple/App/Game.swift`, `bridge.js` | the page, what it can ask for, and its end of the line |
| `apple/App/Lan.swift` | the room: the listener, its addresses, the guests |
| `apple/App/Line.swift` | one connection: HTTP/1.1, and WebSocket (RFC 6455) after the upgrade |
| `apple/App/Files.swift` | the web files, for the page at `guandan://localhost/` and for guests |
| `apple/App/Store.swift` | keeps what the page writes under `guandan.…` in `localStorage`, in `kept.json` |
| `apple/App/Mac.swift`, `Phone.swift` | window and menus; the screen of a phone or an iPad |
| `apple/About/`, `apple/Guandan.xcconfig` | what the systems are told, the sandbox of the store, the id and the oldest systems |

### What the page gets

- `window.guandanLan`, as `Lan` in `src/table/protocol.ts` says. It is also how the page knows that it runs in the app. For each guest there is one `open` and one `gone`, also after `drop`. After `close()` nothing more is said. When the page loads anew, the room is closed.
- `window.guandanApp.awake(on)`: while a game or a room runs. The screen stays on, and a Mac window that others cover goes on at full speed. Without it WebKit runs its timers once a second.
- `window.guandanApp.share(text)`: the system's sheet for sending a link.
- `--app-top`, a CSS variable on `<html>`: how far the title bar of the Mac window reaches into the page. On iPhone and iPad it is `0px`, and `env(safe-area-inset-…)` says the rest.

Guests get the same files over plain HTTP. For a browser that is **not a secure context**: no `navigator.clipboard`, `crypto.subtle`, `crypto.randomUUID`, wake lock or service worker. `crypto.getRandomValues` and WebAssembly work.

### The room

- It takes port 8899, or the next that is free up to 8919, or any. Opened again, or after the background, it keeps the port it had.
- Links: Wi-Fi (`en0`), then cables, then the personal hotspot (`bridge…`). Supported private VPN addresses are also listed. Cellular addresses alone do not qualify. They are looked at every five seconds; `onlinks` tells of changes.
- Private IPv4 peers and validated peers on the same supported VPN are answered. Only files that were in the bundle when the app began can be asked for, by exact name.
- A browser may open the WebSocket only from our own page (`Origin` equals `Host`), and the host has to be a private address or a local name. Otherwise a website could reach the room through a name that it points here.
- Twelve guests, 64 KB a message, 300 frames in five seconds, text only. Ping every five seconds; whoever is silent for 15 is gone. An HTTP connection without a finished answer for 15 to 20 seconds is closed.
- The system pauses an iPhone app in the background, after about half a minute in which the room goes on. When the app is back it listens again on the same port. Who was lost is reported as `gone`, and the guest's page has to connect again by itself.
- Besides, the page can open a room on the web from the app ([online.md](online.md)). The app pins online WebSocket access to the room service. Invitations lead to the public game page. A browser participant may opt into voice on a direct connection. The app can play and forward guest audio. Its microphone control explains that it can only listen.
- When the page loads anew or the app is quit, the room is closed. 继续牌局 opens it again with the match, unless the host had closed it. Guests try the same address all the time and take their seats again by themselves.
- There is no Bonjour, so `NSBonjourServices` is not needed.

`scripts/relay.mjs` does the same in Node. `npm run relay` prints the address for the page that deals, which ends in `?host`. In tests, `start({ port: 0, root })` and `hostScript(port)` do; `tests/relay.test.ts` shows how. With Vite, pass `/ws` on: `server.proxy = { '/ws': { target: 'ws://127.0.0.1:8899', ws: true } }`.

## What only the owner can do

Without the variables below nothing leaves this Mac. The scripts read them from the environment, never print what they hold, and upload nothing but what Apple's notary checks.

| Variable | What it holds | For |
|---|---|---|
| `APPLE_TEAM_ID` | the team | `ios`, `mas`, `vision` |
| `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_PATH` | a key for App Store Connect | `ios`, `mas`, `vision`. Also `mac` without `NOTARY_PROFILE` |
| `DEVELOPER_ID_IDENTITY` | the full name of the Developer ID Application certificate in the keychain | `mac` |
| `NOTARY_PROFILE` | the name given to `xcrun notarytool store-credentials` | `mac` |

Keep them in a file outside the repository and load it for one command:

```bash
(set -a; . <file>; npm run mac)
```

Keep the build directory private and allow ordinary users to read files inside the exported app. A restrictive build mask such as `077` can make `_CodeSignature/CodeResources` readable only by root after installation. If Mac validation reports 90255, check the expanded package with `pkgutil --expand-full`, re-export with normal file permissions inside a private directory and validate the new package before uploading.

For the store: validate the `.ipa` and `.pkg` with `xcrun altool --validate-app`, upload them with `--upload-package`, and fill in the texts from `apple/store/zh.md` and `apple/store/review.md`.

**Countries: all except mainland China and Vietnam**, where a game needs a licence from the authorities first. Whoever lives there can play the web version.

### Screenshots

`npm run pictures -- store` makes them from the running game, five for each of iPhone 6.9", iPad 13" and Mac, in `release/store/`. They show the page of the app, without the system around it.

## What can never change

Once a version is out: the id `com.boyugou.guandan`, the file `kept.json`, and the prefix `guandan.` of its entries.

## What has been tried, and what has not

On one Mac (Apple silicon, macOS 26.5), with a small page for trying instead of the game, but for the last point:

- The Mac app in the store's sandbox, and an iPhone 17 Pro in the simulator (iOS 26.5): curl, Chrome, WebKit and a Node client as guests. About 60 attacks: paths out of the folder, foreign origins, DNS rebinding, every kind of broken frame, floods, messages that are too long, twelve guests and a thirteenth, 100 quick reconnects, 200 requests at once, connections that hang or trickle or never answer a ping.
- The iPhone app for a minute in the background: the room went on at first, then was silent, and a second after the return the guest was back on the same port.
- Two apps at once take two ports. Quitting with a guest connected and opening again gives the same port.

With the game itself, the 3D table on the host and one guest in Chrome with the plain picture, the host's side played by a script:

- **A whole round in the Mac app**: 60 frames a second (5% of the seconds below 58; the longest gap 0.4 s), a window of 1180 × 740 at twice the pixels. From opening the app to the first picture: 2.7 to 3 s, of them 0.8 before the page begins. Resident memory: 0.42 GB in WebKit's GPU process, 0.19 GB in the page's, 0.09 GB in the app's.
- **A whole round in the iPhone app in the simulator**, 20 seconds of it in the background: 59 frames a second, and the picture was there again at once. It was still right after 100 s in the background, and after a WebGL context taken away and given back by hand: three.js restores it. The simulator draws with the Mac's GPU, so its speed says nothing about a phone.
- **The simulator's graphics are not a phone's.** It answers “in shadow” to every comparison of depths (`sampler2DShadow`), whatever the format, which Chrome and WebKit on the same Mac do not. `compares` in `src/scene/world.ts` finds that out at the start, and the shadows are then compared in the shader, with harder edges. It also takes a second to upload an sRGB picture of 3840 × 4448, for which WebKit on the Mac needs 15 ms.
- From the icon to the first picture in the simulator, on a busy Mac: 18 s after installing, 9 s later. The first is mostly shaders being compiled, the second mostly that upload. How long a real phone takes is not known.

`node tests/browser/room.mjs <build>` tries the room over `scripts/relay.mjs`, not over the app's own server: one to four people, changing seats, lines that break, strangers who send nonsense, whole rounds, and every frame that a guest receives compared with the real hands.

**A room on the web from the iPhone app in the simulator**: opened over the public brokers, two guests in Chromium on the same Mac were in after 1.7 s and had a direct connection within 0.3 s more. One of them spoke: the other one heard it through the app, and the app showed who it was.

**A room of six in the app, over its own server** (version 1.2.0, the Mac app and the iPhone app in the simulator): five browsers joined, lost their lines, left and came back; the app was quit in the middle of a round and opened again, and all five were back by themselves. `tests/apple/app.mjs` builds a copy of the app with an id of its own, so that the saved matches of whoever owns the Mac are left alone, and a small driver in it that only this computer can reach; `tests/apple/six.mjs` and `tests/apple/alone.mjs` play with it. All of it went over 127.0.0.1: the macOS firewall let nobody in at the Wi-Fi address of the unsigned copy.

Still to check on devices:

- **The Swift side of the Tailscale links with a guest.** It builds; the same rules in `scripts/relay.mjs` were tried over the tailnet address of one Mac, from that Mac.
- **A room on the web from the Mac app.**

- **A real iPhone or iPad**, and so whether iOS asks about the local network when a room opens, a personal hotspot, and a lock of the screen during a game.
- **A guest on another device.** All guests ran on the same Mac. The macOS firewall asks once about an app that is not signed.
- Anything older than iOS 26.5 and macOS 26.5, and Intel Macs. The app is built for iOS 16.4 and macOS 13.3.

## Public Mac download

[GitHub release 1.0.0](https://github.com/boyugou/guandan/releases/tag/v1.0.0) includes a signed, notarized disk image for Apple silicon and Intel. Gatekeeper accepted both the downloaded image and the app inside it. The app launched from the read-only image on Apple silicon. See [the download guide](downloads.md) for the checks and the other packages.

The disk image uses Developer ID. TestFlight uses the separate sandboxed Mac App Store package. For the release check, we launched the app from the mounted image in an isolated profile so existing saves stayed intact.

## First Apple candidate · 2027-01-01

Source `f193113`, 1.0.0. The signed iOS package is build `2027.101.1827` and the Mac package is
`2027.101.1829`. Both packages passed validation, were uploaded and reached the owner's automatic internal
TestFlight group. Processing was VALID and the internal state was IN_BETA_TESTING. Both builds have
testing notes in English and Simplified Chinese. No external group was created.

Both store drafts have the corresponding build selected, manual release, review notes, localized
metadata and all 30 screenshots processed. The game is free in 173 storefronts, excluding mainland China
and Vietnam. The age questionnaire treats preset table phrases as player communication. The content
rights entry discloses third-party materials listed in the notices. Neither version was submitted.

**Before the migration to a dedicated service.** The bundled page can offer internet invitations in addition to local
invites. A simulator test in the iOS shell and a separate Mac WebKit probe of the same URL scheme
both exposed Web Crypto. These older builds used [third-party test brokers](online.md) with uncertain retention. Keep them out of a store release.

Recheck the latest commit before submitting a build. The review notes cover both direct local play and
the optional web invitation. Keep the two paths distinct when testing privacy and updating the listing.

Use the same app record for iOS and macOS, primary language Simplified Chinese. Load credentials only
for commands that contact Apple, outside the checkout. Use the existing account holder for
`REVIEW_EMAIL` and provide `REVIEW_FIRSTNAME`, `REVIEW_LASTNAME` and `REVIEW_PHONE` to the listing script.
All Python commands below use `uv run --with 'pyjwt[crypto]' python`.

- Run `scripts/listing.py` locally to check both languages. With `--apply` it writes editable drafts,
  review contacts, categories and manual release. It never submits a version.
- Capture both galleries with `npm run pictures -- store` and `npm run pictures -- store --lang en`.
  Inspect the five views for each language and device. Run `scripts/store_media.py` to verify all
  dimensions. With `--apply` it uploads, checks the order and verifies processed checksums.
  An interrupted part gets up to four attempts per [Apple's upload protocol](https://developer.apple.com/documentation/appstoreconnectapi/uploading-assets-to-app-store-connect).
  A rerun keeps processed images. If the service no longer supplies upload operations, inspect the
  draft first and stop any other upload. To recreate only an uncommitted trailing reservation,
  use e.g. `scripts/store_media.py --apply --replace-pending release/store/vision/3-home.png vision`.
  This requires the matching local receipt in the ignored gallery. It never stores upload URLs.
  A changed file, any checksum, a different set or an attempted commit prevents replacement.
- Run `scripts/testflight.py --setup` after creating the record. It prepares the bilingual beta listing
  and an automatic internal group for the owner. Check the app's compatibility settings in the store
  separately. Keep iOS compatibility off for Mac and Vision Pro.
- Validate packages with altool before uploading. Review the bilingual testing instructions for the
  candidate. Once processing succeeds, use `scripts/testflight.py --set-notes IOS <number>`
  or the corresponding `MAC_OS` or `VISION_OS` command to write and read back those notes.
  Use `scripts/testflight.py --verify IOS <number>` for a read-only check of delivery and the
  presence of both notes. Only `--setup` can create groups, invite a tester or change compatibility.
- Run `python3 -m unittest discover -s tests/apple` to exercise the store tools offline.
- Before review, verify pricing, storefronts, age rating, content rights, the privacy declaration and
  export compliance against the final binary. Try local network permission, joining from a second device,
  reconnecting, resuming a saved round and declining network access on physical devices. External
  TestFlight and App Review are separate release decisions.

## Vision Pro preview

Run `npm run vision` on a Mac with the visionOS SDK. The simulator app is at
`apple/build/vision-simulator/Guandan.app`. With the account configuration the export is
`apple/build/guandan-<version>-vision.ipa`. Keep it separate from the iOS package.

Start an untimed four-player game. The volume places a tilted green felt table behind two rows of individually
selectable cards. A star marks the wild card. Pick a card to raise it, then use Play or Return.
While you owe a return, the table shows the gift and who sent it. Both sorting modes keep all 28 cards.
Only cards the engine allows are enabled on your turn. You can also wait for your partner to return first.
Tap Hint to select a suggested play. Ambiguous combinations open a list of readings. Cancel closes the
list and keeps your selection. Classic table
restores the complete interface, including settings and the play history. Switching views keeps
the same game, worker, local save and room. Timed games, autoplay and results use the classic layout.
Six-player games stay in the window in either picture mode. The spatial table accepts four seats and two decks.

The bridge in `src/ui/spatial.ts` projects only the current seat's hand and public table information.
Distinct IDs preserve both copies of a card. The revision, current connection and turn are checked
before routing input through the original selection and move handlers. The engine alone judges plays.
Only the visionOS shell enables this bridge.

With the local site running, use `node --experimental-strip-types tests/browser/spatial.mjs <url>`.
Repeat with `LOCALE=en-US`. Both runs exercise a full hand, stale input, hints, a choice between two
full houses, single and double tribute, both sort orders and a legal return. On macOS the test also
compiles the app’s `TableState` with Swift and decodes the snapshots from those games. It checks that
only a pending tribute allows a 28th card and rejects invalid seats, duplicates and unavailable faces.
Set `CHROMIUM` to a local Chromium executable if the Playwright browser is unavailable.

Simulator review on 2027-01-01 used an isolated copy with an automatic solo start. The first pass
revealed clipping of the near half of the volume. Centering the board on the scene's depth origin
restored the rack and controls. The second pass added a dark backing for the cards, a brass outline
on the felt and larger controls. Test direct pinch accuracy, sustained play, comfort, accessibility,
room hosting and the full tribute cycle on hardware before a public release. This preview has no
physical surface anchoring or SharePlay.

For the spatial listing, run `scripts/listing.py --vision --apply` and prepare separate English
and Simplified Chinese screenshots from the 4K simulator. Capture an untimed turn with all 27 cards,
a selection with raised cards, and the opening menu in the same environment. Export opaque RGB PNGs
as `1-table.png`, `2-select.png`, `3-home.png` in `release/store/vision/` and `release/store/en/vision/`.
Verify with `scripts/store_media.py vision` before using `scripts/store_media.py --apply vision`.
TestFlight verification takes `--verify VISION_OS <number>`.

The first visionOS candidate is 1.0.0 (2027.101.1845) from `0047a86`. The signed package was
verified as arm64, device family 7. It passed Apple's validation and upload. The gallery was
captured in the visionOS 27 simulator using the real untimed table and scripted selection.

The visionOS build reached the owner-only TestFlight group. The 1.0.0 visionOS store draft has
the build selected, bilingual notes and three processed screenshots per language. Across all three
platforms 36 screenshots were checked against the local files. Release remains manual.

### Online play and the first review

Compare each signed app with the [privacy answers and package checks](../apple/store/privacy.md).
The manifest, privacy label and review submission are three separate steps.

From the home screen open **Settings → Privacy Policy → Clear local game data**.
Cancel first and check that the unfinished game remains. Confirm on a disposable profile only.
The page removes the game's local and session storage keys. The Apple bridge waits for the app to write
an empty snapshot after queued writes. A fresh launch must have a new player ID and no saved invitation.
The operation applies to this copy of the game. It cannot erase another device, a backup or a case in a support inbox.

Test the native store without any player files using
`dir=$(mktemp -d) && xcrun swiftc apple/App/Store.swift tests/apple/LocalStore.swift -o "$dir/check" && "$dir/check"`.
After a web build run `node tests/browser/web.mjs dist erase privacy safety` and repeat with `BROWSER=webkit`.
The reset checks use isolated browser profiles. They cover cancellation, a failed native write,
retry, credential rotation and preserving unrelated sites' keys.

On 2 January 2027, instrumented copies in disposable iOS 26.5 and visionOS 27 simulators used
the real WKWebView bridge and Apple store. Synthetic player data was removed from the file on disk
and stayed gone on reload. The LAN listener opened without initiating a public connection.
Declining the online notice started no WebSocket, peer or microphone. After acceptance the harness
intercepted the four legacy broker dials, and on closure all stopped. No live broker or real player
was used. On visionOS a simulated guest was blocked and refused re-entry in the classic menu,
with the same spatial game resuming afterward. Hardware gestures and a production service need
separate testing.

On 2027-01-01 the owner chose to keep remote play and hold the first submission until the services
and privacy disclosures are verified. Do not treat a successful beta upload as approval to submit.

- The LAN connection timeout in `App/Line.swift` uses `systemUptime` to measure the
  interval since the last activity on that connection. It never sends the clock
  reading. Keep the [elapsed time reason](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api)
  (`35F9.1`) in the privacy manifest in each packaged app.
- [Apple's privacy guidance](https://developer.apple.com/app-store/app-privacy-details/) distinguishes
  real-time processing from data retained beyond a request. Check connection logs as well as payloads.
- [EMQX](https://www.emqx.com/en/mqtt/public-mqtt5-broker) describes a public testing environment.
  [Mosquitto](https://test.mosquitto.org/) cautions against relying on the test service.
- [nos.lol and nostr.mom](https://nos.lol/terms.txt), used by older builds after a broker outage, are provided without any
  promise. Their page says that they use IP addresses for limits and bans, and that addresses may leak to AI companies.
- [Cloudflare](https://developers.cloudflare.com/realtime/turn/) documents the STUN endpoint. The
  documentation checked did not establish endpoint-specific IP log retention for the STUN
  service, or for the four MQTT addresses in [the network inventory](online.md).
- Before review, obtain applicable production-use and logging terms or use services with documented
  terms. Recheck every address in the actual candidate. Verify remote invitations, fallback relay,
  direct play, revocation and reconnects across networks. Reconcile both policies, the store privacy
  answers and the privacy manifest before publishing a label. Verify the publisher's description
  against the release binary, including optional remote invitations. Keep the local-only path intact.

### Dedicated service checks on 2 January 2027

The migration replaces the public test brokers with two WSS channels on one relay. See [the service inventory](../services/README.md) and [the six proposed App Privacy disclosures](../apple/store/privacy.md). A service change resets the online choice. Update everyone’s game before hosting.

In isolated iPhone 17 Pro (iOS 26.5) and Vision Pro (visionOS 27) simulators, a test build pinned a loopback relay over TLS. Each hosted with a Chromium guest. Relay only opened no peer connection. Allow direct established a local WebRTC channel. Chat, blocking, removal and rejection of the same seat ID worked in both modes. No external STUN service or microphone was used. These checks used temporary test trust confined to the simulators.

A separate, single-endpoint discovery probe used only a data channel offer and the configured Cloudflare STUN service. Chromium and a nonpersistent macOS WKWebView using the app URL scheme each obtained a server-reflexive ICE candidate. Playwright WebKit on the same network did not. The probe retained counts only, with no peer, microphone or game data. A STUN response cannot establish that two players will reach each other, so verify relay fallback on every platform.

Chromium and Playwright WebKit also completed synthetic online games over the deployed relay, including recovery from a lost channel and a full disconnect, and revocation of an invitation. Each browser hosted both ends on one Mac. Check the signed candidate, independent networks and real devices before release. Verify the actual URLs, operator settings, support replies, erasure and renewed consent. A simulator check cannot establish availability, retention or the contents of the store privacy label.
