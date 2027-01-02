# Online services

The client uses [two services](../src/net/service.ts). Both were deployed on 2 January 2027. The room Worker runs at `guandan-rooms.boyugou.workers.dev` and the [support form](https://guandan-support.boyugou.workers.dev/en/) uses a separate Worker and KV namespace. Adding these sources does not deploy them or change any endpoint. Check the actual client in [mqtt.ts](../src/net/mqtt.ts) and [direct.ts](../src/net/direct.ts) before making statements about a release.

## Network and retention review · 2 January 2027

| Action | Recipient and purpose | Data and lifetime |
| --- | --- | --- |
| Open the hosted game or an invitation link | [GitHub Pages](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement) serves the page and updates | Ordinary website requests include a source IP. The invitation secret is in the URL fragment, which the browser excludes from the HTTP request. Anyone given the intact link can use it. Opening the app offline needs no Pages request. |
| Play alone, decline an invitation or host locally in the Apple app | No public room service. A joining LAN device talks to the host directly. | The host can see network addresses. LAN play is unencrypted. Use a trusted network. A local game can be saved on the device and the host may keep a resume record. |
| Start an online room or accept a remote invitation on an older client using the public brokers | [EMQX](https://www.emqx.com/en/mqtt/public-mqtt5-broker) (`broker.emqx.io` and `broker-cn.emqx.io`), [Eclipse Mosquitto](https://test.mosquitto.org/) (`test.mosquitto.org`) | Host and guests try all three for rendezvous, encrypted fallback, retransmission and reconnection. Operators see source IP, client and topic tags, time, sizes and ciphertext. No retained publication is requested. The public service descriptions do not establish production availability or a service-specific IP log lifetime for the game. Exclude them from a store build. Some versions also used `broker.hivemq.com` or [two Nostr relays](../docs/online.md#historical-comparison-of-services). |
| Both sides allow a direct path, including after a network change | [Cloudflare STUN](https://developers.cloudflare.com/realtime/turn/faq/) at `stun.cloudflare.com:3478` discovers an address. Older clients also contacted `stun.miwifi.com`, which lacked a verified service policy and has been removed. | STUN sees source IP, port and timing, without messages or audio. A peer can learn network addresses even if the connection fails. With Relay only, current clients never start ICE for that pair. Older versions may make their own attempts. A direct link transports game traffic and optional real-time voice via the host. A failed direct link leaves text and game traffic on the relay. Voice never falls back to a broker. |
| Start or join an online room using the dedicated Worker | `rooms` handles rendezvous and encrypted fallback. Two paths on the same operator allow a single line to fail. A provider outage can affect both. | The edge handles connection metadata including IP and the opaque room tag. No secret in URLs. Only routing and rate state plus the encrypted leave notice remain attached to a live socket, including [hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/). No database writes, packet archive, transcript, recordings, public subscription or retained messages. |
| Open private support, preview, send, check or delete | `support` serves its own page and scripts. Selecting a category in the fragment sends no report. Submitting is optional and separate from the game. | Loading the page involves ordinary web metadata. Preview is local. On confirmation, Workers KV stores category, language, typed summary, time and a random receipt, plus a possible answer. No automatic game attachments. Both [expire](https://developers.cloudflare.com/kv/api/write-key-value-pairs/) 14 days after submission. The receipt allows checking the answer and requesting early deletion of both entries. The original text cannot be retrieved through the public API. [Propagation can take 60 seconds or longer](https://developers.cloudflare.com/kv/reference/how-kv-works/). |

### What the operator controls

The Workers set logs and traces off explicitly in both configuration files. Neither records incoming headers, addresses or payloads in application logs. Source IP is a key for [one-minute rate limits](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) at the edge. This mechanism is approximate and local to a Cloudflare location. The address is omitted from the request to the room object and from stored reports. Never turn on request tracing, Logpush, tail sessions or analytics that capture player details. Verify [logging settings](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) in the deployed account.

Cloudflare can process addresses, routing and traffic metadata to run and protect its network, prevent abuse and comply with law. Its [privacy policy, sections 2, 3 and 11](https://www.cloudflare.com/privacypolicy/) describes purpose and legal criteria for retention. Where Cloudflare acts as processor under the [customer DPA, Annex I](https://www.cloudflare.com/cloudflare-customer-dpa/), the stated limit is the earlier of contract end and the end of necessity for performance, subject to applicable law. Check these terms against the actual account. No fixed STUN or general edge IP retention period was established. The public DNS resolver policy concerns a separate service.

The [self-serve agreement](https://www.cloudflare.com/terms/) and [Developer Platform terms](https://www.cloudflare.com/service-specific-terms-developer-platform/) cover use and limits. Free services can be limited or withdrawn. Review [Workers](https://developers.cloudflare.com/workers/platform/limits/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [KV](https://developers.cloudflare.com/kv/platform/limits/) quotas. Cloudflare [recommends a route or custom domain](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) for production. A quota or connectivity failure must fail visibly. Never silently retry a legacy broker. Local and solo play must stay available.

### Deployment checks · 2 January 2027

The Workers dashboard showed logs and traces off for both services. Neither configuration had Logpush or tail consumers. The support namespace matched its dedicated binding. Synthetic reports in Chinese and English reached the inbox. Both replies retained the submission deadline of 14 days. Deleting each report made its receipt return HTTP 404. The expiration timestamp was checked at creation, not by waiting 14 days. Recheck the deployed settings and the actual client before each release.

## Run without an account

Install dependencies in the repository as usual and have Wrangler 4 on PATH (tested with 4.177.0 and Node 24). Run each server in a separate terminal from the project root. Use a new private temporary directory for the shared support test state and set `SUPPORT_LOCAL` to that same absolute path in both shells.

```sh
(cd services/rooms && wrangler dev --local --ip 127.0.0.1 --port 19787)
(cd services/support && wrangler dev --local --ip 127.0.0.1 --port 19789 --persist-to "$SUPPORT_LOCAL")
```

```sh
npx vitest run tests/rooms.test.ts tests/support.test.ts
SUPPORT_PORT=19789 node services/support/check.mjs
BROWSER=webkit SUPPORT_PORT=19789 node services/support/check.mjs
(cd services/rooms && wrangler deploy --dry-run)
(cd services/support && wrangler deploy --dry-run)
```

The browser checks use only loopback and fictional reports. Export `SUPPORT_LOCAL` to include a simulated operator response. Never point these checks at live records.

## Private support operations

Assign a responsible person to check the queue at least daily and respond promptly before opening it to players. Use a private terminal without session recording or shared logs. Access is through a separately authenticated Wrangler session. No administrator secrets or inbox endpoints are shipped to players.

Use the review tool for all inbox access. It disables Wrangler’s local debug files, which can otherwise retain receipt codes and message text past the deletion deadline. After changing Wrangler versions run the browser checks with `SUPPORT_LOCAL` set. The checks exercise both listing and replying with disk logging enabled in the parent process and fail if Wrangler writes a log.

- `node services/support/review.mjs --local list` displays pending test cases. Use `--remote` only for an approved live deployment with `GUANDAN_INBOX_ID` set to its dedicated namespace. Never copy receipts, credentials, transcripts, IPs or reports into issues or source control.
- For a response, run `node services/support/review.mjs --local reply` and supply the receipt on line one and the plain-text reply below it through standard input, then EOF. Avoid history, screenshots and shell arguments containing private data. The reply cannot extend the initial deadline.
- Triage safety and deletion requests first. Explain blocking and revoking the link, address reproducible gaps in filtering or access control, and reply using the receipt. Never ask for a room key or recordings. There is no account directory or server-side transcript to search. Local blocking cannot identify a returning person using a new identity. Publish only generic fixes with synthetic tests.
- If a case has already been erased or expired, do not recreate it. Stop forwarding users to an unmonitored or unavailable inbox. Check the support page and make a synthetic round trip before each submission.

## Activation

Use the approved personal account, a fresh dedicated KV namespace and only the authorized plan. Keep account details, generated bindings and deployment state outside version control. Wrangler supports [automatic provisioning](https://developers.cloudflare.com/changelog/post/2025-10-24-automatic-resource-provisioning/). Verify the actual binding and plan before accepting any player traffic.

Pin only verified HTTPS and WSS origins in the client and its native network policy. Renew consent on service changes, update both languages and the store disclosures, then test the signed candidate. Verify no external connection on decline, real direct and forced-relay play, a lost channel, reconnect, revocation, departure, a private reply and erasure. Never use a real invitation or player report as a test fixture. Old clients keep their compiled endpoints and cannot be migrated by a server change. Explain the upgrade before inviting friends across versions.

See [Apple privacy definitions](https://developer.apple.com/app-store/app-privacy-details/), [App Review guidelines 1.2 and 5.1](https://developer.apple.com/app-store/review/guidelines/) and the [release checks](../docs/apple.md).
