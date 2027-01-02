"""What one hears in the places other than the courtyard, cut and mixed from CC0 recordings like art/sounds.py:

    uv run --no-project --with 'numpy<2.3' --with scipy --with librosa --with soundfile --with pyloudnorm art/air.py [place…]

Every loop is as long as the courtyard's and begins at the same place in its file, so that one cut serves for all.
Nobody can be understood in any of them: voices are two stretches at once behind the echo of a wall.
"""
import json
import sys

import numpy as np
import pyloudnorm
from scipy.ndimage import maximum_filter1d, uniform_filter1d
from scipy.signal import butter, fftconvolve, sosfiltfilt

import sounds
from sounds import OUT, RATE, WORK
from voices import sprite

# All of them CC0 1.0 on https://freesound.org/s/<number>/
SOURCES = {
    872228: "KoimeMatsuchiya, Shinkansen Hikari Green Car Interior Ambience 30s",
    474615: "mycompasstv, High Speed Train Cabin, China",
    346321: "nielstii, Crackling fireplace",
    670307: "bruno.auzet, silent windy pine forest",
    678060: "Swagturne, boiling water in electric kettle",
    755969: "lastraindrop, Evening food market atmosphere at street side",
    614299: "TheFlyFishingFilmmaker, Gentle waves on a lake",
    857163: "Goldenboy76, Quiet Night Atmosphere - Soft Crickets (Eagle Mountain, Utah)",
    456201: "Archos, New Year Celebration 2019 Distant Fireworks",
    473555: "timothyd4y, Light Rain Recorded from Inside a Shut Window 2",
    81818: "silencyo, Rain on Window, Reverberant room, Large Perspective",
}
SECONDS, SEAM = 48, 3
LENGTH = (SECONDS + SEAM) * RATE

loudness = lambda w: pyloudnorm.Meter(RATE).integrated_loudness(w)
to = lambda w, lufs: w * 10 ** ((lufs - loudness(w)) / 20)


def around(w, n, k):
    """n samples, whose end runs into their beginning over k."""
    x = np.linspace(0, np.pi / 2, k)[:, None]
    return np.concatenate([w[:k] * np.sin(x) + w[n:n + k] * np.cos(x), w[k:n]])


def piece(i, at, low, high, lufs, turn=False, even=3):
    """A stretch of a recording in one band; a shorter one goes round until it is long enough."""
    import librosa
    w, _ = librosa.load(WORK / "src" / ("%d.mp3" % i), sr=RATE, mono=False, offset=at, duration=SECONDS + SEAM)
    w = np.atleast_2d(w)
    w = np.stack([w[0], w[-1]], 1)[:, ::-1 if turn else 1]
    w = sosfiltfilt(butter(2, [low, high], "bandpass", fs=RATE, output="sos"), w, axis=0)
    if len(w) < LENGTH:
        k = 2 * RATE
        loop = around(w, len(w) - k, k)
        w = np.tile(loop, (LENGTH // len(loop) + 1, 1))
    w = w[:LENGTH]
    if even:     # what would be heard again at every turn is pulled down to the rest
        db = 20 * np.log10(np.sqrt(np.convolve((w ** 2).mean(1), np.ones(RATE // 2) / (RATE // 2), "same")) + 1e-9)
        w = w * 10 ** (-0.8 * np.maximum(0, db - np.median(db) - even) / 20)[:, None]
    return to(w, lufs)


def murmur(i, a, b, lufs, high=850, seconds=0.9):
    far = piece(i, a, 200, high, -30) + piece(i, b, 200, high, -31, True)
    n = int(seconds * RATE)
    wall = np.random.default_rng(3).standard_normal((n, 2)) * 10 ** (-3 * np.linspace(0, 1, n))[:, None]
    return to(np.stack([fftconvolve(far[:, c], wall[:, c])[:len(far)] for c in (0, 1)], 1), lufs)


def sizzle(lufs):
    """Fat on hot iron, somewhere to the left: it swells when something is put on."""
    r = np.random.default_rng(5)
    w = r.standard_normal((LENGTH, 2)) * .35 + (r.random((LENGTH, 2)) < .004) * r.standard_normal((LENGTH, 2)) * 6
    w = sosfiltfilt(butter(2, [2600, 9500], "bandpass", fs=RATE, output="sos"), w, axis=0)
    t = np.arange(LENGTH) / RATE
    swell = .25 + sum(np.where(t > a, np.minimum(1, (t - a) / .25) * np.exp(-np.maximum(0, t - a) / 4.5), 0) for a in (5, 17, 24, 38))
    return to(w * swell[:, None] * (1, .55), lufs)


# The loudest of each is what one notices first; the numbers are LUFS against each other.
AIRS = {
    "train": (-35, lambda: piece(872228, 1, 45, 5200, -28, even=2) + murmur(474615, 2, 20, -41, 800, .5)),
    "stove": (-35, lambda: piece(346321, 4, 250, 9000, -30, even=9) + piece(670307, 60, 90, 1100, -36) + piece(678060, 60, 1800, 7000, -47)),
    "market": (-33, lambda: murmur(755969, 30, 150, -29, 1300) + piece(755969, 210, 120, 5000, -38, True) + sizzle(-37)),
    "lake": (-36, lambda: piece(614299, 20, 150, 7000, -30) + piece(727609, 40, 900, 9000, -38, True)),
    "lamp": (-39, lambda: piece(857163, 120, 300, 7500, -32)),
    "desk": (-37, lambda: piece(473555, 2, 120, 8000, -31, even=4) + piece(81818, 2, 200, 6000, -37, True, even=4)),
    "summit": (-37, lambda: piece(670307, 150, 60, 1300, -31, even=5) + piece(670307, 240, 900, 6500, -42, True, even=5)),
    "feast": (-37, lambda: piece(456201, 90, 40, 700, -33, even=7) + murmur(452973, 30, 130, -35)),
}


def main():
    sounds.SOURCES = SOURCES
    sounds.fetch()
    cut = json.loads((OUT / "sounds.json").read_text())["courtyard"]
    for name in sys.argv[1:] or AIRS:
        lufs, make = AIRS[name]
        loop = to(around(make(), SECONDS * RATE, SEAM * RATE), lufs)
        # nothing in the background may make one start: a bang or a knock stays 16 dB above the rest
        top = 10 ** ((lufs + 16) / 20)
        near = maximum_filter1d(np.abs(loop).max(1), int(.03 * RATE), mode="wrap")
        loop = loop * uniform_filter1d(np.minimum(1, top / np.maximum(near, 1e-9)), int(.015 * RATE), mode="wrap")[:, None]
        path = OUT / "air" / (name + ".m4a")
        at, _ = sprite({name: np.concatenate([loop[-RATE // 5:], loop, loop[:RATE // 5]]).astype(np.float32)}, RATE, path, 64000)[name]
        assert [round(at + .2, 4), float(SECONDS)] == cut, (at, cut)
        print("%-7s %4d KB, peak %.1f dB" % (name, path.stat().st_size // 1024, 20 * np.log10(np.abs(loop).max())))


if __name__ == "__main__":
    main()
