# Privacy

Guandan is developed by Boyu Gou. Play solo offline with on-device bots. There are no accounts, ads, behavioral analytics or cross-app tracking.

## Privacy choices

- **Decline online play.** Choose Stay offline for solo or local play. Neither mode nor invitation previews contact room services. Older versions may connect on opening an invitation.
- **Disconnect.** Leave or close the room. Reloading or reconnecting may resume an agreed session.
- **Revoke an online invitation.** Hosts on 1.1.0 can choose Close room. From 1.2.0 on, reopening reuses the link. The owner can choose New link at the seats. Remove unwanted guests first. The game sends the link to seated and waiting online players.
- **Clear local game data.** Close other Guandan tabs. From Home, confirm Settings → Privacy Policy → Clear local game data. This erases names, settings, IDs, saves and records here, including the Apple app’s copy. Restarting creates a new local ID. You can also erase just your match record.
- **Manage access.** Turn off local network access in system settings or the microphone in your browser. Block players from Settings or Menu. Reset consent in Settings → My settings → Online play → Ask first.

## Saves and records

- Data stays on your device until cleared or replaced. Records include players’ nicknames and results. Clearing does not affect backups, other browsers or devices. Ask other players to erase their copies.
- For web and single-file versions you can also clear the corresponding browser storage. On Android, clear app data in system settings.
- Removing the Mac and Windows downloads leaves saves behind. You can quit and delete the game folder at `~/Library/Application Support/com.boyugou.guandan` on Mac or `%LOCALAPPDATA%\Guandan` on Windows.

## At the table

- The host runs the game and saves nicknames, appearances and seat IDs for resuming. The host’s public ID and online guest IDs are room-specific. Use a nickname and share invitations privately. Anyone with the link may sit down.
- Others can see moves, phrases, typed messages and your Away status. The game never says where you went and leaves this status and chat out of saves. The host can disable typing. Other players can keep their own copies.
- Your device filters common abuse, threats and links in names and messages. Mute voice or block a player to also hide messages and nudges. Muting affects anyone sharing a mic. Blocked players get no notice. The block list holds IDs locally until 12 hours pass without opening the game.
- The host keeps removed players’ seat IDs, nicknames and appearances locally to refuse those IDs. Switching devices or clearing data may bypass removal. Hosts can readmit players or clear local data. New link clears the web host’s removal list. Apps with local rooms keep a shared list.
- **Handing over the room.** From 1.2.0, web hosts can hand over at the seats or between rounds. Apple apps and local rooms cannot. A friend who agrees hosts under the same link. The encrypted transfer includes the key, settings, seats, scores, nicknames, appearances, seat IDs and removal list. It excludes hands in play.
- Leaving or closing in-game clears the borrowed key and removal list. If the browser quits, the game clears them when reopened after 30 minutes without hosting. Interrupted transfers can leave a recovery copy until the next check after 10 minutes. Saves and records can remain. Modified software can keep keys. Hand over only to friends you trust. You can renew the link on return.

## Online invitations

- This version uses a dedicated Guandan relay hosted on Cloudflare. Your device encrypts messages before sending them. The invitation key after `#` stays out of page requests. Only if both players agree do they use Cloudflare STUN for address discovery. Even an unsuccessful direct attempt can reveal your IP address to the other player.
- If either player chooses Relay only, the pair skips direct connections and voice. Change this local preference in Settings → My settings → Online play for the next room.
- The relay keeps routing IDs, rate limits and encrypted departure notices for live connections. It has no application logs or database of games or chats. The relay and support service use IP addresses for per-minute abuse limits.
- Cloudflare processes IP addresses, connection times and traffic volumes to operate and protect its network. Retention depends on operational and legal needs under its [privacy policy](https://www.cloudflare.com/privacypolicy/). We could not verify a fixed retention period for STUN logs.
- **Older builds and some betas** use public MQTT relays from EMQ, Eclipse Mosquitto or HiveMQ. Some also use Xiaomi STUN or fall back to nos.lol and nostr.mom. Public relays see IPs, routing IDs and encrypted traffic. Their retention periods are not fully verified. This version never falls back to them. Update everyone’s game and start a new room.

## Voice and local invitations

- **Live voice** in online rooms is optional. Supported browsers capture audio only when you turn on the microphone and allow access. Turn it off or leave to stop. The Apple, Android and Windows apps receive and forward voice with their microphones off. Character voices are prerecorded and play locally.
- Encrypted direct connections carry voice via the host to players at other locations. Players sitting together can share one device. Muting stops playback, though audio still arrives. The game does not record calls or use message relays for voice. Play can continue without a direct connection.
- **Local invitations** use Wi-Fi or a supported private VPN. Apple apps may request local network access to host. Guests connect directly to the host without encryption. Others on the network may see the traffic. Use a trusted network. You can decline and play solo.
- Android uses internet access for rooms and vibration for turn reminders and nudges.

## Providers and contact

- We require providers handling data for us to protect it at least as described here. Where applicable, [Cloudflare’s processing agreement](https://www.cloudflare.com/cloudflare-customer-dpa/) requires security safeguards, equivalent terms for subcontractors and deletion or return when service ends, subject to law. Providers may process data abroad and handle their own security logs under their policies.

- [Private reports, questions or deletion requests](https://guandan-support.boyugou.workers.dev/en/#privacy) use Cloudflare. Confirm to send the category, language and your summary to the developer. Keep identifying details out. No chat, audio or save is attached. Keep the receipt to read a reply or delete the case. Cases and replies expire 14 days after submission. Deletion can take time to propagate.
- GitHub Pages hosts the site and web game. GitHub logs IP addresses for security on page loads and update checks. See [GitHub’s privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).
