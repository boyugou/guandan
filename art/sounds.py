"""The sounds of cards, wood, cups, seeds and shells, and the courtyard: cut and mixed from CC0 recordings.

    uv run --no-project --with numpy --with scipy --with librosa --with soundfile --with pyloudnorm art/sounds.py

Needs a Mac (afconvert) and ffmpeg. The recordings come from freesound.org, as the previews that anyone may fetch, and
stay in $GUANDAN_SOUNDS. Only src/assets/sounds.m4a, courtyard.m4a and sounds.json go into the repository.
"""
import json
import os
import re
import sys
import time
import urllib.request
from pathlib import Path

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt, sosfiltfilt

sys.path.insert(0, str(Path(__file__).resolve().parent))
from voices import envelope, sprite  # noqa: E402

WORK = Path(os.environ.get("GUANDAN_SOUNDS") or Path.home() / ".cache/guandan-sounds")
OUT = Path(__file__).resolve().parent.parent / "src/assets"
AGENT = {"User-Agent": "Mozilla/5.0 asset-fetch"}
RATE = 44100

# Every one checked on its page to be CC0 1.0; fetch() checks it again.
SOURCES = {
    774754: "mmarin2358, Card Slap1",
    336353: "khiser83, cards thrown.wav",
    466789: "HogantheLogan, Pounding Cards On Table",
    719539: "Cultureshock007, Cards Loose shuffle with drawing and placing a single card",
    734631: "Vrymaa, Playing cards - Shuffling deck & deal",
    562179: "Nox_Sound, Foley_Object_Cards_Shuffle_Mono.wav",
    256508: "Kodack, Riffle Card Shuffle",
    841390: "PhenixTheCat, Flicking a playing card",
    443289: "p1llowt4lk, Wood Table Hit - w and wo cup - BU on R.wav",
    666593: "Greaseball, Fist punch on table.wav",
    718357: "EggshellProdutions, Slam on desk",
    785585: "Detective_Lemons, tiles fall on corkboard",
    565917: "Fenodyrie, setting down cups.wav",
    206171: "ahill86, TeaCup44.wav",
    137243: "xenognosis, Sunflower seed pour.wav",
    727304: "EmBalthis, dropping sunflower seeds",
    244749: "Reitanna, egg crack22.wav",
    244751: "Reitanna, egg crack26.wav",
    244747: "Reitanna, egg crack24.wav",
    426307: "MTJohnson, Cracking Egg.wav",
    487142: "craigsmith, R29-04-Crashing Collapse of Wood Building.wav",
    675851: "craigsmith, S10-23 Wood and glass crash.wav",
}
COURTYARD = {
    452973: "kyles, park light crowd mahjong players chinese ext walla old men mandarin voices3 NYC, USA.flac",
    727609: "zoozio, Outdoor ambience near a forest with birdsong (Midlands, England)",
    808163: "DreamSweetInSeaMajor, Bamboo in the wind",
}


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=90)


def fetch():
    (WORK / "src").mkdir(parents=True, exist_ok=True)
    for i in (*SOURCES, *COURTYARD):
        path = WORK / "src" / ("%d.mp3" % i)
        if path.exists():
            continue
        page = get("https://freesound.org/s/%d/" % i).read().decode()
        if "creativecommons.org/publicdomain/zero/" not in page:
            raise SystemExit("%d is not CC0" % i)
        path.write_bytes(get(re.search(r'data-mp3="([^"]+)"', page).group(1).replace("-lq", "-hq")).read())
        time.sleep(0.5)


tapes = {}


def tape(i, channel=None):
    if (i, channel) not in tapes:
        import librosa
        w, _ = librosa.load(WORK / "src" / ("%d.mp3" % i), sr=RATE, mono=channel is None)
        tapes[i, channel] = w if channel is None else w[channel]
    return tapes[i, channel]


def band(w, low=None, high=None):
    if low:
        w = sosfilt(butter(2, low, "highpass", fs=RATE, output="sos"), w)
    if high:
        w = sosfilt(butter(2, high, "lowpass", fs=RATE, output="sos"), w)
    return w


def bend(w, pitch):
    """Faster and higher, or slower and lower, as a tape does."""
    return w if pitch == 1 else np.interp(np.arange(0, len(w) - 1, pitch), np.arange(len(w)), w)


def cut(i, at, seconds, low=60, high=None, pitch=1.0, gain=1.0, fade=0.4, channel=None):
    """One hit: from 4 ms before its peak's rise, at the given strength whatever the recording's was."""
    w = tape(i, channel)
    a = int(at * RATE)
    near = np.abs(w[max(0, a - 1100):a + int(0.09 * RATE)])
    first = max(0, a - 1100) + int(np.argmax(near > 0.25 * near.max()))
    a = max(0, first - int(0.004 * RATE))
    w = bend(band(w[a:a + int(seconds * pitch * RATE)].astype(float), low, high), pitch)
    n = int(len(w) * fade)
    w[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    w[:60] *= np.linspace(0, 1, 60)
    return gain * w / np.abs(w).max()


def mix(*layers):
    """(seconds, samples) pairs, one on top of the other."""
    out = np.zeros(max(int(at * RATE) + len(w) for at, w in layers))
    for at, w in layers:
        out[int(at * RATE):int(at * RATE) + len(w)] += w
    return out


def room(w, wet, seconds=0.35):
    """Two walls of a small room, one for each ear."""
    r = np.random.default_rng(7)
    n = int(seconds * RATE)
    t = np.arange(n) / RATE
    ears = []
    for _ in range(2):
        tail = sosfilt(butter(1, [180, 4200], "bandpass", fs=RATE, output="sos"), r.standard_normal(n)) * 10 ** (-3 * t / seconds) * np.minimum(1, t / 0.012)
        ears.append(tail / np.sqrt((tail ** 2).sum()))
    dry = np.concatenate([w, np.zeros(n)])
    return np.stack([dry + wet * fftconvolve(w, e)[:len(dry)] if len(w) + n - 1 >= len(dry) else dry + wet * np.pad(fftconvolve(w, e), (0, 1)) for e in ears], 1)


def level(w, db):
    """As src/audio/studio.ts does it: the loudest tenth of a second, lows counting for less, the peaks bent at -3 dB."""
    ear = w - sosfilt(butter(1, 220, "lowpass", fs=RATE, output="sos"), w, axis=0)
    power = np.convolve((ear ** 2).mean(1), np.ones(RATE // 10) / (RATE // 10))
    gain = min(10 ** (db / 20) / np.sqrt(power.max()), 1.33 / np.abs(w).max())
    w = w * gain
    if np.abs(w).max() > 0.63:
        w = 0.7 * np.tanh(w / 0.7)
    top, _ = envelope(np.abs(w).max(1), RATE)
    end = min(len(w), (np.flatnonzero(top > -66)[-1] + 1) * int(RATE * 0.005))
    w = w[:end].copy()
    n = min(len(w), int(0.02 * RATE))
    w[-n:] *= np.linspace(1, 0, n)[:, None]
    return w.astype(np.float32)


# Where the hits lie in the recordings, in seconds.
SLAPS = [3.08, 6.14, 9.06, 12.61, 15.92]  # one card slapped on a table
LANDS = [(719539, 3.10), (719539, 5.54), (719539, 11.00), (719539, 14.85), (719539, 24.30), (719539, 28.14)]  # one card laid down
DEALS = [20.42, 20.98, 21.92, 22.84, 23.61, 24.18, 24.64, 26.09]  # one card dealt
FLICKS = [4.40, 7.15, 8.24, 10.37, 14.81, 22.57]
WOODEN = [3.80, 5.16, 6.41, 7.44, 8.52, 9.51]  # a knuckle on a wooden table
THUDS = [14.47, 15.38, 16.61, 17.51]  # the fist
FISTS = [1.15, 3.45, 6.10, 8.62]


def one_card(k, force=1.0):
    """The paper, and under it the wood."""
    about = [1, 1.05, 0.95, 1.02, 0.98][k % 5]
    i, at = LANDS[k % len(LANDS)]
    return mix((0, cut(i, at, 0.16, 250, pitch=about, gain=0.5)),
               (0.006, cut(774754, SLAPS[k % 5], 0.16, 90, 9000, pitch=about, gain=0.75 * force)),
               (0.008, cut(443289, THUDS[k % 4], 0.2, 50, 900, pitch=about * 0.95, gain=0.32 * force)))


def several(k, n=5, step=0.028, force=1.0):
    parts = [(j * step * (1 + 0.15 * np.sin(7 * j + k)), one_card(k + j, 0.5 + 0.1 * j)) for j in range(n)]
    return mix(*parts, (0.02, cut(336353, [5.25, 7.44, 2.14][k % 3], 0.24, 150, gain=0.5)),
               (n * step, cut(774754, SLAPS[(k + 2) % 5], 0.2, 70, gain=1.0 * force)),
               (n * step + 0.002, cut(443289, THUDS[k % 4], 0.25, 45, 1400, 0.9, gain=0.7 * force)))


def rattle(k, gain):
    """Cups that a blow on the table makes jump."""
    cups = [(0.26, 0.25), (1.93, 0.14), (2.08, 0.15), (2.25, 0.15), (2.41, 0.24)]
    a, b = cups[k % 5], cups[(k + 2) % 5]
    return mix((0, cut(565917, a[0], a[1], 300, 9000, 1.05, gain)), (0.085, cut(565917, b[0], b[1], 300, 9000, 0.97, gain * 0.55)),
               (0.16, cut(206171, [0.39, 1.30, 0.06][k % 3], 0.3, 500, 9000, 1.0, gain * 0.3)))


def grains(k, n, seconds, gain):
    """Seeds that jump and come down again: single ones out of a pour, the later the softer."""
    r = np.random.default_rng(100 + k)
    spots = [0.73, 0.81, 1.21, 1.70, 3.04, 3.23, 4.01, 28.06, 28.52, 29.44, 31.79, 32.31, 33.00, 37.74]
    return mix(*((t, cut(137243, r.choice(spots), r.uniform(0.02, 0.06), 900, 8000, r.uniform(0.6, 0.95), gain * r.uniform(0.25, 1) * (1 - 0.6 * t / seconds)))
                 for t in np.sort(r.uniform(0, 1, n) ** 1.4) * seconds))


def slam(k, force=1.0):
    return mix((0, cut(774754, SLAPS[k % 5], 0.2, 70, gain=1.0)), (0.002, cut(666593, FISTS[k % 4], 0.4, 40, 5000, 1.05, gain=0.85 * force)),
               (0.003, cut(443289, THUDS[k % 4], 0.3, 45, 3000, 0.85, gain=0.5 * force)), (0.05, rattle(k, 0.13 * force)))


def press(w, drive):
    """Lifts what comes after the blow towards the blow."""
    return np.tanh(w / np.abs(w).max() * drive)


def bomb(k):
    return press(mix((0, cut(774754, SLAPS[k % 5], 0.2, 70, gain=0.8)), (0, cut(666593, FISTS[k % 4], 0.6, 30, None, 0.78, gain=1.0)),
               (0.004, cut(718357, 0.22, 0.9, 25, 1200, 0.62, gain=0.9)), (0.02, cut(487142, [2.04, 2.62, 3.27][k % 3], 1.3, 50, 5500, 0.9, gain=0.75, fade=0.8)),
               # the floor of the yard
               (0.01, cut(666593, FISTS[(k + 1) % 4], 1.3, 25, 260, 0.42, gain=0.9, fade=0.9)),
               (0.09, rattle(k, 0.28)), (0.15, rattle(k + 1, 0.16)), (0.14, grains(k, 26, 0.6, 0.12)),
               (0.05, cut(675851, [0.40, 2.77][k % 2], 0.9, 400, 7000, 0.9, gain=0.16, fade=0.9))), 2.6)


def tile(k, gain=1.0):
    return mix((0, cut(785585, [0.56, 0.65, 0.72, 0.92][k % 4], 0.06, 900, 9000, 1.0, 0.35 * gain)),
               (0.002, cut(443289, WOODEN[k % 6], 0.13, 220, 5000, 1.55 + 0.05 * (k % 3), gain)))


# name: (dB of the loudest tenth of a second, room, how to make the kinds)
SOUNDS = {
    "deal": (-32, 0.1, [lambda k=k: mix((0, cut(734631, DEALS[k], 0.2, 400, gain=0.7)), (0.05, cut(443289, THUDS[k % 4], 0.12, 60, 700, 1.1, 0.25))) for k in range(8)]),
    "pick": (-36, 0.06, [lambda k=k: cut(841390, FLICKS[k], 0.09, 300, pitch=0.95) for k in range(4)]),
    "drop": (-35, 0.08, [lambda k=k: mix((0, cut(*LANDS[k], 0.16, 200)), (0.01, cut(443289, THUDS[k], 0.14, 60, 600, 1.1, 0.3))) for k in range(4)]),
    "play": (-25, 0.14, [lambda k=k: one_card(k) for k in range(6)]),
    "play-many": (-23, 0.16, [lambda k=k: several(k) for k in range(5)]),
    "slam": (-20, 0.2, [lambda k=k: slam(k) for k in range(5)]),
    "straight": (-23, 0.16, [lambda k=k: several(k, 5, 0.066) for k in range(3)]),
    "plate": (-20, 0.2, [lambda k=k: mix((0, several(k, 3, 0.02, 0.8)), (0.14, slam(k + 1))) for k in range(3)]),
    "bomb": (-17.5, 0.4, [lambda k=k: bomb(k) for k in range(4)]),
    # below the rising wind and the gongs that src/audio/sounds.ts makes
    "flush": (-18, 0.3, [lambda k=k: mix((0, several(k, 5, 0.072, 0.6)), (0.4, bomb(k + 1))) for k in range(2)]),
    "kings": (-15.5, 0.35, [lambda: mix(*((j * 0.15, 0.35 * slam(j)) for j in range(4)), (0.62, 1.1 * bomb(2)), (0.9, rattle(3, 0.2)))]),
    "pass": (-30, 0.14, [lambda k=k: mix((0, cut(443289, WOODEN[k], 0.13, 80, 4000, 1.0, 1.0)), (0.125 + 0.008 * k, cut(443289, WOODEN[k + 1], 0.13, 80, 4000, 1.03, 0.65))) for k in range(5)]),
    "tile": (-29, 0.1, [lambda k=k: tile(k) for k in range(5)]),
    "tap": (-36, 0.06, [lambda k=k: cut(443289, WOODEN[k], 0.06, 400, 6000, 1.8) for k in range(4)]),
    "tick": (-32, 0.08, [lambda k=k: tile(k, 0.7) for k in range(3)]),
    "sort": (-30, 0.1, [lambda k=k: mix((0, cut(734631, [0.89, 3.07, 30.03][k], 0.5, 300, gain=0.8, fade=0.25)), (0.42, one_card(k, 0.6))) for k in range(3)]),
    "seeds": (-32, 0.1, [lambda k=k: mix((0, grains(k, 16, 0.42, 1.0)), (0, grains(k + 9, 7, 0.2, 0.5))) for k in range(4)]),
    "cups": (-30, 0.14, [lambda k=k: rattle(k, 1.0) for k in range(4)]),
    "hop": (-31, 0.14, [lambda k=k: mix((0, cut(443289, THUDS[k % 4], 0.14, 90, 900, 1.35 + 0.06 * k, 1.0)), (0.001, cut(443289, WOODEN[k], 0.07, 500, 3500, 1.2, 0.22))) for k in range(5)]),
    "crack": (-27, 0.12, [lambda k=k: mix((0, cut(426307, [0.62, 1.91, 2.99, 4.14][k], 0.12, 300, gain=1.0)),
                                          (0.03, cut([244747, 244751, 244749, 244747][k], [0.05, 0.19, 0.27, 0.26][k], 0.22, 900, 9000, 0.85, 0.35))) for k in range(4)]),
}


def courtyard(seconds=48, seam=4):
    """Leaves, birds further off, and people too far away to be understood. The end runs into the beginning."""
    import librosa
    import pyloudnorm

    def piece(i, at, low, high, lufs, turn=False):
        w, _ = librosa.load(WORK / "src" / ("%d.mp3" % i), sr=RATE, mono=False, offset=at, duration=seconds + seam)
        w = np.atleast_2d(w)
        w = np.stack([w[0], w[-1]], 1)[:, ::-1 if turn else 1]
        w = sosfiltfilt(butter(2, [low, high], "bandpass", fs=RATE, output="sos"), w, axis=0)
        # a motor or a shout that would be heard again at every turn is pulled down to the rest
        db = 20 * np.log10(np.sqrt(np.convolve((w ** 2).mean(1), np.ones(RATE // 2) / (RATE // 2), "same")) + 1e-9)
        over = np.maximum(0, db - np.median(db) - 3)
        w = w * 10 ** (-0.8 * over / 20)[:, None]
        return w * 10 ** ((lufs - pyloudnorm.Meter(RATE).integrated_loudness(w)) / 20)

    # Two stretches at once and the echo of a wall: a murmur in which no word can be made out.
    far = piece(*VOICES_FAR[0]) + piece(*VOICES_FAR[1])
    wall = np.random.default_rng(3).standard_normal((int(0.9 * RATE), 2)) * 10 ** (-3 * np.linspace(0, 1, int(0.9 * RATE)))[:, None]
    far = np.stack([fftconvolve(far[:, c], wall[:, c])[:len(far)] for c in (0, 1)], 1)
    far *= 10 ** ((-37 - pyloudnorm.Meter(RATE).integrated_loudness(far)) / 20)
    w = far + piece(*BIRDS) + piece(*LEAVES)
    n, k = seconds * RATE, seam * RATE
    x = np.linspace(0, np.pi / 2, k)[:, None]
    head = w[:k] * np.sin(x) + w[n:n + k] * np.cos(x)
    out = np.concatenate([head, w[k:n]])
    return (out * 10 ** ((-34 - pyloudnorm.Meter(RATE).integrated_loudness(out)) / 20)).astype(np.float32)


# recording, second at which to begin, band in Hz, LUFS against the others
VOICES_FAR = ((452973, 0, 200, 850, -34), (452973, 105, 200, 850, -35, True))
BIRDS = (727609, 0, 900, 9000, -33, True)
LEAVES = (808163, 1, 250, 6000, -31)


def main():
    fetch()
    clips, kinds = {}, {}
    for name, (db, wet, makers) in SOUNDS.items():
        for k, make in enumerate(makers):
            w = level(room(make(), wet), db)
            clips["%s %d" % (name, k)] = w
            kinds.setdefault(name, []).append("%s %d" % (name, k))
        print("%-9s %d kinds, %.2f s, peak %.1f dB" % (name, len(makers), len(w) / RATE, 20 * np.log10(np.abs(w).max())))
    index = sprite(clips, RATE, OUT / "sounds.m4a", 96000)
    loop = courtyard()
    # More of it at both ends than is played, for the run-up of the encoder and the interpolation at the seam.
    yard = sprite({"yard": np.concatenate([loop[-RATE // 5:], loop, loop[:RATE // 5]])}, RATE, OUT / "courtyard.m4a", 64000)
    start = round(yard["yard"][0] + 0.2, 4)
    table = {name: [index[k] for k in ks] for name, ks in kinds.items()}
    (OUT / "sounds.json").write_text("{\n  \"courtyard\": %s,\n  \"sounds\": {\n%s\n  }\n}\n" % (
        json.dumps([start, len(loop) / RATE]), ",\n".join("    %s: %s" % (json.dumps(k), json.dumps(v, separators=(",", ":"))) for k, v in table.items())))
    for f in ("sounds.m4a", "courtyard.m4a"):
        print(f, (OUT / f).stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
