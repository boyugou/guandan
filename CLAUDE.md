# 掼蛋

Guandan as a web app, a single HTML file, and apps for Mac, iPhone and iPad that can open a room on the local Wi-Fi.

- Chinese is the first language of the game, English the second; more may follow. Every text that people see goes through `t(...)` in `src/lang`. Code, comments and commits in English. Reply to the owner in Chinese.
- Rules live only in the Rust engine (`engine/src`), described in `docs/rules.md`. `engine/tests/reference.rs` is a second implementation: never fit it to the engine.
- After changing `engine/src`: `npm run wasm`, and commit `src/engine/*.wasm`.
- `src/table/` runs the match on the device that deals; the interface only knows a `Scene` (`src/table/protocol.ts`), also in a game alone. Hands of others never leave the dealing device, and robots never get them.
- The look: `docs/look.md`. Layout is made for a phone held sideways from 568 × 320 on.
- Nothing from third parties without a compatible licence and an entry in `THIRD_PARTY_NOTICES.md`.
- No credentials, email addresses, machine paths or account identifiers in tracked files. Commit with GitHub's noreply address.
- What was measured and what was not is in `docs/status.md`.
- This machine is shared by several lines of work. Browser tests take a place by themselves (`scripts/slots.mjs`); start anything else that is heavy, such as Blender, speech generation or matches of robots, as `node scripts/slots.mjs <command>`: one at a time, stopped when memory runs short (`--cpu` before the command for what needs neither graphics nor much memory). While working, test only what a change touches: `npm run check -- quick only=panels,room`.
- Others work on this repository from other computers. Fetch and merge `origin/main` before pushing, never force a push.
