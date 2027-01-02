# Work of others

Guandan is released under Apache-2.0. The parts below come from others, each under a licence of its own. The [Chinese list](THIRD_PARTY_NOTICES.md) is the original.

## guandan-rl

- Source: <https://github.com/wlx7/guandan-rl>, commit `f2fe08e22f3b8a9a7f5a3697b2b2ac74dfc03b37`
- Licence: MIT, Copyright (c) 2026 wlx7, in full in [licenses/guandan-rl.txt](licenses/guandan-rl.txt)
- What is used: `bot.rs`, `cards.rs`, `endgame.rs`, `fastnet.rs`, `features.rs`, `game.rs`, `moves.rs` and `search.rs` in `engine/src/` were made from it; `src/nets/brain.bin` is its model `guandan-medium.pt` (v1.16.2) in another file format

## Preact and @preact/signals

- Source: <https://github.com/preactjs/preact>, <https://github.com/preactjs/signals>
- Licence: MIT, in full in [licenses/preact.txt](licenses/preact.txt)

## three.js

- Source: <https://github.com/mrdoob/three.js>
- Licence: MIT, in full in [licenses/three.txt](licenses/three.txt)

## meshoptimizer

- Source: <https://github.com/zeux/meshoptimizer>
- Licence: MIT, in full in [licenses/meshoptimizer.txt](licenses/meshoptimizer.txt)
- What is used: the decoder that reads the compressed models

## Smiley Sans

- Source: <https://github.com/atelier-anchor/smiley-sans>, v2.0.1
- Licence: SIL Open Font License 1.1, copyright and text in [licenses/smiley-sans.txt](licenses/smiley-sans.txt)
- What is used: `src/assets/fonts/display.woff2` and the font in `site/fonts/` are subsets of it, renamed GD Display; the words on the cards are its glyphs, Chinese (`art/faces/glyphs.json`) and English (`art/faces/words.json`)

## Oswald

- Source: <https://github.com/google/fonts/tree/main/ofl/oswald>
- Licence: SIL Open Font License 1.1, copyright and text in [licenses/oswald.txt](licenses/oswald.txt)
- What is used: `src/assets/fonts/index.woff2` is a subset of it with 0 to 9, J, Q, K and A, renamed GD Index, with digits of equal width; the corners of the cards use its glyphs (`art/faces/glyphs.json`)

## Poly Haven and ambientCG

- Source: <https://polyhaven.com>, <https://ambientcg.com>, item by item in [art/SOURCES.md](art/SOURCES.md)
- Licence: CC0 1.0 (public domain)
- What is used: the wood, cloth and stone of the tables, the lantern, fallen leaves, skies and backgrounds. The repository has none of the original files, only what was rendered and baked with them (`src/assets/world/`, `src/assets/places/`)

## The models behind the voices: Qwen3-TTS and VoxCPM2

- Source: <https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign> (Alibaba Cloud Qwen), <https://huggingface.co/openbmb/VoxCPM2> (OpenBMB, ModelBest)
- Licence: code and weights are Apache-2.0, in full in [LICENSE](LICENSE)
- What is used: what the eight eggs say (`src/assets/voices/`) was generated with them, then selected and cut, as described in [art/voices.py](art/voices.py). No person was recorded and nobody’s voice was imitated. The models themselves are not in the repository

## Recordings from Freesound

- Source: <https://freesound.org>, with numbers and authors one by one in [art/sounds.py](art/sounds.py) and [art/air.py](art/air.py)
- Licence: all 36 are CC0 1.0 (public domain); the licence of each was read on its own page on 2027-01-02, and [art/freesound.py](art/freesound.py) does it again
- What is used: the sounds of cards, wood, tea cups, sunflower seeds and eggshells and the ambience of the courtyard (`src/assets/sounds.m4a`, `src/assets/courtyard.m4a`), and of the other places (`src/assets/air/`), cut and mixed
- The rain at the window of the desk (`src/assets/air/desk.m4a`) uses two of them:
  - timothyd4y, Light Rain Recorded from Inside a Shut Window 2: <https://freesound.org/people/timothyd4y/sounds/473555/>
  - silencyo, Silencyo_CC_Rain on Window_Reverberant room_Large Perspective.aif: <https://freesound.org/people/silencyo/sounds/81818/>

## ZCOOL QingKe HuangYou

- Source: <https://github.com/google/fonts/tree/main/ofl/zcoolqingkehuangyou>
- Licence: SIL Open Font License 1.1
- What is used: the print on Little Zhou’s newspaper hat. Only as a picture, without the font file

## Microsoft Edge WebView2

The Windows download includes the WinForms and Core assemblies and the x64 loader from the [WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4443.33). The SDK's license and notices accompany them in the ZIP as `WebView2-LICENSE.txt` and `WebView2-NOTICE.txt`. The WebView2 Runtime is installed separately.
