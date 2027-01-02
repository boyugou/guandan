# Privacy

Guandan is developed by Boyu Gou. Play solo offline with on-device bots. There are no accounts, ads, behavioral analytics or cross-app tracking.

## Privacy choices

- **Decline online play.** In recent versions you can decline and still play solo or use local invitations. Previewing an invitation, playing alone or using only a local invitation does not contact the online room services.
- **Disconnect.** Leave to stop connections. A web host’s room keeps one link. Closing the room keeps the link, and it works again when the room is next opened. To revoke it, the host can choose New link at the seats. Reloading or recovering a connection may rejoin the same session after you agree. Older versions may connect when you open an invitation.
- **Clear local game data.** Close other Guandan tabs. On the home screen in recent versions choose Settings → Privacy Policy → Clear local game data and confirm. This clears names, settings, local and seat IDs, saves and records in this app or site, including the Apple app’s copy. A new local ID is generated on restart. You can also erase just your match record.
- **Manage access.** Revoke local network access in system settings or microphone access in your browser. Choose Block players in Settings or Menu during play. To require consent again, select Ask first under Settings → My settings → Online play.

## Saves and records

- Data stays on your device until cleared or replaced. Records include players’ nicknames and results. Clearing does not affect backups, other browsers or devices. Ask other players to erase their copies.
- For web and single-file versions you can also clear the corresponding browser storage. On Android, clear app data in system settings.
- Removing the Mac and Windows downloads leaves saves behind. You can quit and delete the game folder at `~/Library/Application Support/com.boyugou.guandan` on Mac or `%LOCALAPPDATA%\Guandan` on Windows.

## At the table

- The host’s device runs the game and saves nicknames, appearances and seat IDs to resume play. Recent versions give hosts a fresh public ID per room. Online guest seat IDs are also room-specific. Use a nickname. Anyone with the invitation may take a seat. Share it only with people you trust.
- Others can see moves, phrases, typed messages and your Away status. The game never says where you went and leaves this status and chat out of saves. The host can disable typing. Other players can keep their own copies.
- Recent versions filter common abuse, threats and links in names and messages on-device. You can block a player, or mute only their voice. Blocking hides their messages and nudges and silences their voice and that of anyone sharing their microphone. Your device remembers these players’ IDs when the page is loaded or opened again, until the game has not been opened for 12 hours. The other player is not told.
- Someone the host has removed cannot join that room again until the host allows it. For this the host’s device keeps their seat ID, nickname and appearance and deletes them when the host chooses New link. With another device or after clearing data they may still use the same link. To keep them out for good, choose New link.
- **Handing over the room**. The host of an online room can give it to a friend who agrees. The game then runs on the friend’s device. That device receives the room’s invitation key, the settings, seats and score, everyone’s nickname, appearance and seat ID, and the list of people who were removed. This happens only between two rounds, and no hand in play is sent. The data is encrypted, and relays cannot read it. The friend only borrows the room. When they close it or leave, their device deletes the key and the list, and the link is the first host’s to use again. A modified program could keep the key. To make it useless, choose New link.

## Online invitations

- This version uses a dedicated Guandan relay hosted on Cloudflare. Your device encrypts messages before sending them. The invitation key after `#` stays out of page requests. Only if both players agree do they use Cloudflare STUN for address discovery. Even an unsuccessful direct attempt can reveal your IP address to the other player.
- In recent versions, if the host or a guest chooses Relay only, that pair will not attempt a direct connection or use voice. The choice is saved on this device. Change it under Settings → My settings → Online play. It applies from the next room on. Leave to disconnect.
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
