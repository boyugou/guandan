# Guandan App Privacy

Use the same answers across iPhone, iPad, Mac and Apple Vision Pro. The website, the Apple binary and older TestFlight builds may use different networks. Review the [service inventory](../../services/README.md) for the build attached to each platform. A local manifest does not publish the App Store label.

## Answers for the current client

Choose **Yes, we collect data**. For every row below select **App Functionality**, **linked to the user** and **no tracking**. These are proposed answers for the current client. Retain the link classification when a screen name, participant ID or source network can associate the data with a player or device. There is no advertising or cross-company profiling.

| App Store Connect type | Evidence and scope |
| --- | --- |
| User Content → Gameplay Content | The host runs the shared game and can retain a save. Participants exchange moves, seating information and match results. Apple specifically includes saved games and multiplayer logic. |
| User Content → Emails or Text Messages | Invited players can send private typed messages. Apple includes non-SMS chat. Guandan does not ask for an email address. The host leaves chat out of saved games. |
| Identifiers → User ID | Players choose a game nickname. A seat ID allows rejoining and blocking. The online room shares a room-specific host identifier. No real name or account is required. |
| Diagnostics → Other Diagnostic Data | Connection services handle source IP, timings and traffic volumes for service operation and reliability. The public test services do not all document deletion periods. Treat connection logs conservatively. Guandan does not infer location or collect advertising identifiers. |

Local-only settings and solo saves stay on the device. Live voice is a real-time encrypted connection between players. The Apple apps keep their microphones off, never record audio and may play or forward audio from browsers. There is no audio upload or voice archive. Revisit Audio Data if that changes. Pre-recorded game sounds are bundled assets.

## Before changing the service

- Verify deployed endpoints, processing terms, rate limits, log settings and the actual lifetime of any retained data. An application log switch says nothing about infrastructure logs. Review the IP classification again for rate limiting, including **Device ID** if the service uses the address as an identifier. Review any geographic or usage data available to the operator.
- When a private support inbox is enabled, include **User Content → Customer Support** for voluntary reports with the same purpose, linkage and tracking selections. Check the final form for extra fields. A user-initiated report is not automatically exempt. Exercise send, reply, withdrawal and expiry with synthetic text. Confirm someone will review new cases and act promptly.
- Check both languages of the in-game notice and policy, the public web pages and the review instructions. Inspect the final bundles with `python3 scripts/privacy.py path/to/Guandan.app` for each platform. The script checks the local network strings, packaged choices, native erasure bridge, privacy manifest and literal WebSocket and ICE addresses. Dynamic destinations, provider behavior and opt-in timing require separate network tests.
- In [App Store Connect](https://appstoreconnect.apple.com/apps/6855201359/distribution/privacy), check the preview against the packages and policies before publishing. Use [Chinese privacy choices](https://boyugou.github.io/guandan/privacy/#choices) and [English privacy choices](https://boyugou.github.io/guandan/en/privacy/#choices). Check each platform’s draft separately before any review submission.

## Review context

Messaging and Chat is enabled. Players can communicate only at a private, invitation-based table. There is no public feed, random stranger matching, public chat directory, cash wager, stake, prize or transferable currency. The age-rating question about distribution to a broad audience is distinct from Apple's moderation rules. Keep filtering, blocking, reporting and a monitored contact available to players.

Use [Apple’s disclosure examples](https://developer.apple.com/app-store/app-privacy-details/), [manifest types](https://developer.apple.com/documentation/bundleresources/describing-data-use-in-privacy-manifests), [age-rating definitions](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions/), [App Review guidelines 1.2 and 5.1](https://developer.apple.com/app-store/review/guidelines/) and [App Privacy in App Store Connect](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/) when any feature changes.
