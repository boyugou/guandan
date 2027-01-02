"""The voices of the eight eggs: acted clips, made in advance, one file per character.

    uv venv -p 3.12 env
    uv pip install -p env/bin/python mlx-audio mlx-whisper soundfile librosa pyloudnorm pypinyin speechbrain
    env/bin/python art/voices.py cast tempers takes judge third again third pack   # all eight
    env/bin/python art/voices.py takes judge pack --faces 0,2    # only some
    env/bin/python art/voices.py recall                          # on another computer: what is in the files, made again
    env/bin/python art/voices.py takes --lines say12,say13 --count 6   # lines that are new, then judge third pack

Needs a Mac with Apple silicon and ffmpeg. Work in progress lies in $GUANDAN_VOICES; only
src/assets/voices/ goes into the repository.

No person was recorded or imitated. `cast` lets a model invent a voice from a description. `tempers` lets another one
speak in that voice, excited, glad and rueful, and `takes` goes on from there with every line, several times. `judge` has
two recognisers write down what they hear and measures the rest, `third` asks another one about the best takes, and
`again` tries more often where none is good enough. `pack` cuts, levels and joins the best; art/voices.json tells
which they were, and with seed() each of them can be made again: `recall` does, and compares it with what is in the files.
"""
import argparse
import functools
import gc
import json
import os
import re
import subprocess
import sys
import zlib
from pathlib import Path

import numpy as np

WORK = Path(os.environ.get("GUANDAN_VOICES") or Path.home() / ".cache/guandan-voices")
OUT = Path(__file__).resolve().parent.parent / "src/assets/voices"
# which take of the casting, of each temper and of each line went into the files
USED = Path(__file__).resolve().parent / "voices.json"

# All of them Apache-2.0, weights and code, but for SenseVoice and ECAPA, which only listen: nothing of them is in the result.
CASTING = ("mlx-community/Qwen3-TTS-12Hz-1.7B-VoiceDesign-bf16", "7d3824abff87e49756bb0f83fb5411de75d160c4")
ACTING = ("mlx-community/VoxCPM2-bf16", "a7fb80d9056983135a54ca3f71fcc5a637ccddf5")  # of openbmb/VoxCPM2
HEARING = ("mlx-community/Qwen3-ASR-1.7B-8bit", "mlx-community/SenseVoiceSmall")
CHECKING = "mlx-community/whisper-large-v3-turbo"
KNOWING = "speechbrain/spkrec-ecapa-voxceleb"

RATE = 32000
BITS = 48000

# ---------------------------------------------------------------- who they are

# name, description for the casting, what is said there, and the pitch (Hz) that the voice should have
CAST = [
    ("茶叶蛋", "六十岁上下的大伯，男声，中低音，嗓音温暖、略带沙哑，说话不紧不慢，带着笑意和一点冷幽默，像在院子里跟老朋友打牌聊天，自然口语",
     "来来来，坐下坐下，茶刚泡好。我这手牌啊，说好也不好，说坏嘛，嘿，你们也别高兴得太早。", (95, 160)),
    ("咸鸭蛋", "五十多岁的阿姨，女声，中低音，嗓音偏厚、略带沙，不尖不细，干脆利落，语速快，热心肠，像在家里跟亲戚打牌拉家常，自然口语",
     "行了行了，别磨蹭，该你出了。牌都在手里，还想什么呀，输了算我的。来，喝口水，接着打。", (175, 260)),
    ("鹌鹑蛋", "十岁左右的小女孩，童声，声音清脆明亮，活泼机灵，爱笑，有点调皮，说话蹦蹦跳跳，自然口语",
     "哈哈，我又赢啦！爷爷你看你看，我这把牌可好了，你们谁都别想跑，快来跟我玩儿嘛！", (260, 420)),
    ("红蛋", "二十五岁左右的年轻女生，声音甜润，中音，开朗温暖，带着笑意，放松，像过年时和朋友坐在一起打牌闲聊，自然口语",
     "今天手气好像还不错嘛。来，再来一局，我跟你们说啊，这把我有预感，肯定是我先走。", (200, 290)),
    ("白蛋", "二十岁出头的男生，声音干净清亮，偏轻，有点腼腆害羞，说话稍微犹豫，真诚温和，自然口语",
     "啊，轮到我了吗？那个，不好意思啊，我再看一眼。嗯，那我就出这个吧，应该，应该可以吧。", (130, 190)),
    ("土鸡蛋", "四十多岁的大汉，男低音，嗓音粗犷沙哑、像砂纸一样粗粝，大嗓门，胸腔共鸣很足，豪爽憨厚，有江湖气，带笑，像跟兄弟喝着酒打牌，自然口语",
     "哈哈，行啊兄弟，你尽管放心打，有我在后头给你撑着呢。来，先把这杯喝了，咱们慢慢收拾他们。", (95, 165)),
    ("松花蛋", "八十岁的老爷爷，男声，非常苍老，极低沉，气声重，喉咙里带着颤音，语速很慢，慢悠悠，老谋深算，带着狡黠的笑，自然口语",
     "嗯，不急，不急。年轻人哪，打牌要沉得住气。你以为我没牌了？呵呵呵，再等等，再等等。", (75, 140)),
    ("白瓷蛋", "四十五岁左右的女士，成熟低沉的女低音，声音有磁性，略带烟嗓，气息松弛，语速偏慢，优雅从容，吐字讲究，含蓄的笑意，自然口语",
     "不着急，先喝口茶。这一手牌倒是有点意思，既然你们都不要，那我就不客气了，承让。", (145, 215)),
]

# ---------------------------------------------------------------- how they say it

# A short line with an order how to act comes out shouted, whatever the order. So each character first speaks a longer
# passage in each temper, and the lines are spoken as if that went on: calm ones from the casting itself.
TEMPERS = {
    "hot": ("激动，兴奋，把牌猛地拍在桌上，大声，有爆发力", "炸！看好了，这一手谁都别想拦！来呀，谁怕谁！", (2, 10)),
    "glad": ("高兴，满意，带着笑声", "哈哈，太好了！这一把打得真痛快，咱们再来！", (0, 7)),
    "low": ("无奈，懊恼，又好气又好笑，叹气", "唉，怎么会这样呢。就差那么一点点，真是的，算了算了。", (-4, 4)),
}
# Where slamming would be out of character.
HOT = {4: "鼓起勇气，激动，声音提高", 6: "突然提高嗓门，中气十足，得意", 7: "提高声音，干脆有力，得意，不失风度"}
TEMPER = {"card": "calm", "pair": "calm", "pass": "calm", "left": "calm", "think": "calm", "chat": "calm", "combo": "glad", "glad": "glad", "praise": "glad",
          "bomb": "hot", "huge": "hot", "dare": "hot", "alert": "glad", "sad": "low", "sigh": "low", "cross": "low"}
# How far a line may lie from the middle of the voice, in semitones.
REACH = {"calm": (-4, 5), "glad": (-2, 9), "hot": (2, 13), "low": (-5, 5)}

RANKS = ["二", "三", "四", "五", "六", "七", "八", "九", "十", "勾", "圈", "K", "尖", "小王", "大王"]
KEYS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "x", "X"]
COUNT = ["", "一", "两", "三", "四", "五", "六", "七", "八", "九", "十"]

SINGLE = ["一个{}", "一张{}", "一个{}", "来个{}", "一个{}", "一个{}", "一张{}", "一张{}"]
PAIR = ["一对{}", "对{}", "对{}", "对{}", "对{}", "一对{}", "对{}", "一对{}"]
TRIPLE = ["三个{}", "三张{}", "三个{}", "三个{}", "三个{}", "三个{}", "三个{}", "三张{}"]

# The same words that the bubbles show: src/lang/zh.phrases.ts.
PHRASES = [
    ("来来来，坐下打一局", "chat"), ("快点呀，茶都凉了", "cross"), ("这牌打得漂亮！", "praise"), ("你先走，我来挡着", "chat"),
    ("这把可就靠你了", "chat"), ("哎，别拆我的台呀", "cross"), ("手气真好呀", "glad"), ("哎呀，出错了！", "sad"),
    ("等我想想", "think"), ("炸得好！", "praise"), ("再来一局，不许走", "chat"), ("承让，承让", "glad"),
    ("快点快点！", "alert"), ("你在绣花吗？", "cross"), ("别催，在算牌呢", "chat"), ("等我一下，马上回来", "chat"),
    ("你猜我还有没有炸", "glad"), ("我这牌烂到家了", "sad"), ("真没炸了", "sad"), ("这把等我 carry", "glad"),
    ("别装了，你有炸", "praise"), ("我信你个鬼", "cross"), ("逗逗你的呀", "glad"), ("又炸？家里有矿啊", "praise"),
    ("你炸我干嘛", "cross"), ("炸的就是你", "dare"), ("就这？", "chat"), ("这才哪到哪", "chat"),
    ("这手气，借我点", "glad"), ("可以啊你", "praise"), ("你是哪边的？", "cross"), ("怪我，怪我", "sad"),
    ("没事，问题不大", "chat"), ("我躺平了，你来", "cross"), ("刚才那把不算", "cross"), ("先走啦，下次再约", "glad"),
    ("人呢？", "alert"),
]

OWN = [
    {  # the old uncle
        "full": ["三带二"], "straight": ["顺子", "顺子，慢慢走"], "tube": ["三连对"], "plate": ["钢板，结实着呢"],
        "flush": ["同花顺！"], "kings": ["四大天王！都请来了！"], "bomb": ["炸！四个！", "五个！炸！", "六个头的，炸！", "七个！炸！", "八个！炸！", "九个！炸！", "十个！炸翻天！"],
        "more": {"b4": "嘿嘿，炸你一下！"},
        "pass": ["不要", "过", "要不起", "您先请"], "wind": ["接风，我来"], "tribute": ["还你一张"], "resist": ["抗贡！不交了！"],
        "won": ["嘿嘿，姜还是老的辣", "赢了，喝茶喝茶"], "lost": ["得，这把算我请客", "哎，老了老了"],
        "ally": ["好搭档！", "嘿，配合得不错"], "cross": ["哎，你这是炸谁呢", "啧，这牌出的"], "think": ["嗯……", "容我想想"],
    },
    {  # the brisk auntie
        "full": ["三带二！"], "straight": ["顺子！"], "tube": ["三连对，要不要？"], "plate": ["钢板！"], "more": {"straight.1": "顺子，快点儿快点儿", "b4": "让你得意！炸！"},
        "flush": ["同花顺！看见没！"], "kings": ["四大天王！哎哟我的妈呀！"], "bomb": ["四炸！", "五炸！", "六炸！", "七炸！", "八炸！", "九炸！", "十炸！我的老天！"],
        "pass": ["不要不要", "过", "要不起", "不要，你快点儿"], "wind": ["接风接风，我来"], "tribute": ["喏，还给你"], "resist": ["抗贡！一张都没有！"],
        "won": ["哈哈，赢啦赢啦！", "怎么样，服不服？"], "lost": ["哎哟，气死我了", "再来再来，我就不信了"],
        "ally": ["漂亮！就这么打！", "哎，这就对了嘛"], "cross": ["哎呀，你炸我干嘛呀！", "急死我了"], "think": ["嗯，等会儿啊", "让我瞅瞅"],
    },
    {  # the girl
        "full": ["三带二"], "straight": ["顺子！", "顺子，排排队！"], "tube": ["三连对！"], "plate": ["钢板，当当当！"], "more": {"b4": "嘿嘿，炸你！"},
        "flush": ["哇，同花顺！"], "kings": ["四大天王！我有四大天王！"], "bomb": ["四炸！砰！", "五炸！砰！", "六炸！哈哈！", "七炸！哇！", "八炸！哇！", "九炸！哇！", "十炸！太厉害啦！"],
        "pass": ["不要", "过", "要不起啦", "不要嘛"], "wind": ["我接风！"], "tribute": ["还给你吧"], "resist": ["抗贡！才不给你呢！"],
        "won": ["耶，我赢啦！", "哈哈，你们都输给我啦"], "lost": ["呜，又输了", "不算不算，再来一次！"],
        "ally": ["哇，你好棒！", "我们俩最厉害！"], "cross": ["哼，你又炸我！", "哎呀，好慢哦"], "think": ["嗯……出哪个呢", "让我数一数"],
    },
    {  # the cheerful young woman
        "full": ["三带二"], "straight": ["顺子！", "顺子，顺顺利利！"], "tube": ["三连对！"], "plate": ["钢板来咯！"], "more": {"b4": "不好意思啦，炸！"},
        "flush": ["同花顺！太美了！"], "kings": ["四大天王！天哪！"], "bomb": ["四炸！", "五炸！", "六炸！", "七炸！", "八炸！", "九炸！", "十炸！我不是在做梦吧！"],
        "pass": ["不要", "过", "要不起呀", "你来你来"], "wind": ["接风咯"], "tribute": ["还你一张，收好哦"], "resist": ["抗贡！开心！"],
        "won": ["哈哈，赢啦！", "我就说今天手气好吧"], "lost": ["哎呀，就差一点点", "没事没事，下把赢回来"],
        "ally": ["太默契了吧！", "哇，打得好！"], "cross": ["啊，你怎么炸我呀", "讨厌，又来"], "think": ["嗯……", "出什么好呢"],
    },
    {  # the shy young man
        "full": ["三带二"], "straight": ["顺子", "那个，顺子"], "tube": ["三连对"], "plate": ["钢板，可以吧？"], "more": {"b4": "对不住了，炸！"},
        "flush": ["同花顺！真的是同花顺！"], "kings": ["四大天王！我没看错吧！"], "bomb": ["四炸！", "五炸！", "六炸！", "七炸！", "八炸！", "九炸！", "十炸！天哪！"],
        "pass": ["不要", "过", "要不起", "嗯，不要"], "wind": ["那，我接风"], "tribute": ["这张还给你"], "resist": ["抗贡，嘿嘿"],
        "won": ["赢了？真赢了！", "嘿嘿，运气好"], "lost": ["啊，怪我怪我", "唉，差一点"],
        "ally": ["谢谢，打得真好", "哇，厉害"], "cross": ["啊？又炸我", "不是吧"], "think": ["嗯……", "出哪张呢"],
    },
    {  # the hearty man
        "full": ["三带二！"], "straight": ["顺子！", "顺子，一路到底！"], "tube": ["三连对！"], "plate": ["钢板！硬得很！"], "more": {"b4": "吃我一炸！"},
        "flush": ["同花顺！哈哈！"], "kings": ["四大天王！谁敢接！"], "bomb": ["四炸！", "五炸！", "六炸！哈哈！", "七炸！", "八炸！", "九炸！", "十炸！天翻地覆！"],
        "pass": ["不要", "过", "要不起", "让你一手"], "wind": ["接风！看我的！"], "tribute": ["拿去，还你的"], "resist": ["抗贡！哈哈，不交！"],
        "won": ["哈哈哈，痛快！", "赢了！倒酒！"], "lost": ["嗨，认栽！", "再来！我就不信这个邪"],
        "ally": ["好兄弟，漂亮！", "哈哈，打得好！"], "cross": ["嘿，你小子！", "哎呀，可惜了"], "think": ["嗯，我瞧瞧", "这牌，有讲究"],
    },
    {  # the sly grandfather
        "full": ["三带二"], "straight": ["顺子", "顺子，不急"], "tube": ["三连对"], "plate": ["钢板，呵呵"], "more": {"b4": "等的就是你，炸！"},
        "flush": ["同花顺！没想到吧！"], "kings": ["四大天王！呵呵呵！"], "bomb": ["四炸！", "五炸！", "六炸！", "七炸！", "八炸！", "九炸！", "十炸！活久见喽！"],
        "pass": ["不要", "过", "不急，不急", "让你先走"], "wind": ["接风，承让"], "tribute": ["还你一张，收着"], "resist": ["抗贡！呵呵"],
        "won": ["呵呵呵，年轻人，嫩了点", "老头子我，又赢喽"], "lost": ["嗯，有长进", "留一手，下把再说"],
        "ally": ["嗯，孺子可教", "好，有我当年的样子"], "cross": ["哎，沉不住气", "小滑头"], "think": ["嗯……", "有意思"],
    },
    {  # the elegant lady
        "full": ["三带二"], "straight": ["顺子", "顺子，请"], "tube": ["三连对"], "plate": ["钢板"], "more": {"b4": "失礼了，炸！"},
        "flush": ["同花顺！漂亮吧！"], "kings": ["四大天王！"], "bomb": ["四炸！", "五炸！", "六炸！", "七炸！", "八炸！", "九炸！", "十炸！真是难得！"],
        "pass": ["不要", "过", "要不起", "您请"], "wind": ["那我来接风"], "tribute": ["还您一张"], "resist": ["抗贡，不好意思啦"],
        "won": ["承蒙关照，赢了", "呵呵，运气不错"], "lost": ["这把，打得可惜了", "没关系，再来"],
        "ally": ["配合得真好", "漂亮，这手牌高明"], "cross": ["哎呀，您可真舍得", "啧，不该这么打"], "think": ["嗯……", "让我想一想"],
    },
]


def script(face):
    """id -> (words, mood), everything that this character can say."""
    own, lines = OWN[face], {}
    for k, r in zip(KEYS, RANKS):
        lines["s" + k] = (SINGLE[face].format(r), "card")
        lines["p" + k] = (PAIR[face].format(r), "pair")
        if k not in "xX":
            lines["t" + k] = (TRIPLE[face].format(r), "pair")
    for name in ("full", "straight", "tube", "plate"):
        lines[name] = (own[name][0], "combo")
        if len(own[name]) > 1:
            lines[name + ".1"] = (own[name][1], "combo")
    for n, text in enumerate(own["bomb"], 4):
        lines["b%d" % n] = (text, "bomb" if n < 8 else "huge")
    lines["b4.1"] = (own["more"]["b4"], "bomb")
    if "straight.1" in own["more"]:
        lines["straight.1"] = (own["more"]["straight.1"], "combo")
    lines["flush"] = (own["flush"][0], "bomb")
    lines["kings"] = (own["kings"][0], "huge")
    for name, mood in (("pass", "pass"), ("wind", "glad"), ("tribute", "chat"), ("resist", "glad"), ("won", "glad"),
                       ("lost", "sad"), ("ally", "praise"), ("cross", "cross"), ("think", "think")):
        for i, text in enumerate(own[name]):
            if text == "要不起":
                mood = "sigh"
            lines[name + (".%d" % i if i else "")] = (text, mood)
    for n in range(1, 11):
        lines["left%d" % n] = (("就剩%s张了！" if n < 3 else "还剩%s张") % COUNT[n], "alert" if n < 3 else "left")
    for i, (text, mood) in enumerate(PHRASES):
        lines["say%d" % i] = (text, mood)
    return lines


def seed(face, line, take):
    return zlib.crc32(("%d %s %d" % (face, line, take)).encode())


# ---------------------------------------------------------------- measuring

def load(path, rate=None):
    import soundfile as sf
    w, r = sf.read(path, dtype="float32")
    if rate and r != rate:
        import librosa
        w, r = librosa.resample(w, orig_sr=r, target_sr=rate, res_type="soxr_hq"), rate
    return w, r


def envelope(w, rate, ms=5):
    n = int(rate * ms / 1000)
    w = w[: len(w) // n * n].reshape(-1, n)
    return 20 * np.log10(np.sqrt((w ** 2).mean(1)) + 1e-7), n


def trim(w, rate):
    """From just before the first sound to where the last one has died away."""
    db, n = envelope(w, rate)
    loud = np.flatnonzero(db > db.max() - 36)
    still = np.flatnonzero(db > db.max() - 44)
    a = max(0, loud[0] * n - int(0.015 * rate))
    b = min(len(w), (still[-1] + 1) * n + int(0.04 * rate))
    w = w[a:b].copy()
    for edge, ms in ((slice(None), 6), (slice(None, None, -1), 35)):
        k = min(len(w), int(rate * ms / 1000))
        w[edge][:k] *= np.linspace(0, 1, k) ** 2
    return w


def loudness(w, rate):
    """LUFS. The meter wants 400 ms, a called card may be shorter: heard over and over, it is as loud as once."""
    import pyloudnorm
    return pyloudnorm.Meter(rate).integrated_loudness(np.tile(w, int(np.ceil(2 * rate / len(w)))))


def spread(p):
    """How far the pitch wanders, in semitones, whatever a few wrong octaves say."""
    a, b = np.percentile(12 * np.log2(p), [16, 84])
    return float(b - a) / 2


def pitch(w, rate):
    import librosa
    f, voiced, _ = librosa.pyin(w, fmin=60, fmax=700, sr=rate, frame_length=int(rate * 0.064) // 2 * 2)
    return f[voiced & ~np.isnan(f)]


def sound_of(text):
    """Pinyin without tones, so that 勾 and 钩 are the same, and letters as they are pronounced."""
    from pypinyin import lazy_pinyin
    digits = dict(zip("0123456789", "零一二三四五六七八九"))
    text = re.sub("CARRY|[凯开][瑞锐]", "凯瑞", text.upper()).replace("10", "十")
    text = "".join(digits.get(c, c) for c in text)
    text = re.sub(r"[^\u4e00-\u9fffA-Z]", "", text)
    # a little tail on a word, or a click of the tongue, that recognisers write down or not
    text = re.sub("[啦喽咯]", "了", re.sub("[儿啧]", "", text)).replace("哟", "呦")
    alike = {"ei": "ai", "en": "eng", "n": "eng", "ng": "eng"}  # 哎/诶, 嗯
    return [alike.get(s, s) for s in lazy_pinyin(text)]


def distance(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        last, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            last, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, last + (x != y))
    return row[-1]


def match(said, heard):
    a, b = sound_of(said), sound_of(heard)
    return max(0.0, 1 - distance(a, b) / max(1, len(a)))


# ---------------------------------------------------------------- the steps

def recall(faces):
    """Makes again what art/voices.json names, where the work of that time is gone, and tells how alike it is to the files."""
    import soundfile as sf
    used = {f: json.loads(USED.read_text())[str(f)] for f in faces}
    def cast_of(f): return WORK / "cast" / str(f) / ("%d.wav" % used[f]["cast"])
    def temper_of(f, name): return WORK / "tempers" / str(f) / name / ("%d.wav" % used[f][name])
    if not all(cast_of(f).exists() for f in faces):
        m = model(CASTING)
        for f in faces:
            if not cast_of(f).exists():
                speak(m, CAST[f][2], seed(f, "cast", used[f]["cast"]), cast_of(f), instruct=CAST[f][1], lang_code="chinese")
        afresh()
    for f in faces:
        save(WORK / "cast" / ("%d.json" % f), [dict(take=used[f]["cast"])])
    if not all(temper_of(f, name).exists() for f in faces for name in TEMPERS):
        m = model(ACTING)
        for f in faces:
            for name, (how, text, _) in TEMPERS.items():
                if not temper_of(f, name).exists():
                    speak(m, text, seed(f, name, used[f][name]), temper_of(f, name), instruct=HOT.get(f, how) if name == "hot" else how, ref_audio=str(reference(f)), inference_timesteps=12, max_tokens=90)
        afresh()
    for f in faces:
        for name in TEMPERS:
            w, r = load(temper_of(f, name))
            sf.write(WORK / "tempers" / str(f) / (name + ".wav"), trim(w, r), r, subtype="FLOAT")
        save(WORK / "tempers" / ("%d.json" % f), dict(hz=float(np.median(pitch(*load(reference(f), RATE)))), **{name: used[f][name] for name in TEMPERS}))
    act(faces, lambda f, line: [used[f]["lines"][line]], {(f, line) for f in faces for line in used[f]["lines"] if line in script(f)})
    alike(faces)


def alike(faces):
    """The same take, from the file and made again: 1 where they are the same wave, but for what the encoder lost."""
    from scipy.signal import correlate
    import tempfile
    index, used = json.loads((OUT / "index.json").read_text()), json.loads(USED.read_text())
    for f in faces:
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEF32", str(OUT / ("%d.m4a" % f)), tmp + "/all.wav"], check=True)
            full, r = load(tmp + "/all.wav", RATE)
        blip = int(np.argmax(np.abs(full[: int(0.24 * r)]) > 0.4))
        rows = []
        for line, take in used[str(f)]["lines"].items():
            path = where(f, line, take)
            if not path.exists():
                continue
            w = trim(*load(path, RATE))
            start, length = index[f][line]
            old = full[max(0, blip + int((start - 0.02) * r)):blip + int((start + length + 0.02) * r)]
            best = np.abs(correlate(old, w, method="fft")).max() / (np.linalg.norm(old) * np.linalg.norm(w) + 1e-9)
            rows.append((float(best), line, len(w) / r - length))
        rows.sort()
        print("%s  %d lines; alike %.3f in the middle, least %s; length off by %.3f s at most" % (
            CAST[f][0], len(rows), np.median([x[0] for x in rows]), " ".join("%s %.2f" % (x[1], x[0]) for x in rows[:4]), max(abs(x[2]) for x in rows)), flush=True)


# How many clips a process makes or hears before it begins afresh.
LIFE = 150
lived = 0
# --most: the whole command ends after so many, and goes on from there when it is given again
most = None


def afresh():
    """The same command in a new process, which holds nothing of this one: never two models at once."""
    sys.stdout.flush()
    os.environ["GUANDAN_MADE"] = str(int(os.environ.get("GUANDAN_MADE", 0)) + lived)
    os.execv(sys.executable, [sys.executable, "-u", *sys.argv])


def narrow():
    """MLX keeps the memory of every clip for the next one, which never has the same size: two processes grew to 205 GB."""
    import mlx.core as mx
    mx.set_cache_limit(1 << 30)
    # more than that is a fault, and should end this process and not the machine
    mx.set_memory_limit(24 << 30)


def rest():
    """After every clip, when all that is known is on the disk: gives the memory back, and now and then starts again with
    the same command, which goes on where it was."""
    import mlx.core as mx
    global lived
    lived += 1
    gc.collect()
    mx.clear_cache()
    if lived % 25 == 0:
        print("%d clips, %.1f GB in use, %.1f at most" % (lived, mx.get_active_memory() / 2 ** 30, mx.get_peak_memory() / 2 ** 30), flush=True)
    if most and int(os.environ.get("GUANDAN_MADE", 0)) + lived >= most:
        print("stopped after %d, as asked; %.1f GB at most" % (most, mx.get_peak_memory() / 2 ** 30), flush=True)
        sys.exit()
    if lived >= LIFE:
        afresh()


def save(file, what):
    half = file.with_suffix(".half")
    half.write_text(json.dumps(what, ensure_ascii=False))
    half.rename(file)


def model(what):
    narrow()
    from mlx_audio.tts.utils import load_model
    return load_model(what[0], revision=what[1])


def speak(m, text, seed, path, **how):
    import mlx.core as mx
    import soundfile as sf
    mx.random.seed(seed)
    w = np.concatenate([np.array(x.audio, dtype=np.float32) for x in m.generate(text=text, **how)])
    path.parent.mkdir(parents=True, exist_ok=True)
    # a file that is there is whole, however this ends
    half = path.with_suffix(".half")
    sf.write(half, w, m.sample_rate, subtype="FLOAT", format="WAV")
    half.rename(path)
    del w
    rest()


def ears():
    narrow()
    from mlx_audio.stt.utils import load_model
    import librosa
    a, b = (load_model(x) for x in HEARING)

    def hear(w, rate):
        w = librosa.resample(w, orig_sr=rate, target_sr=16000)
        # some air around it, for a recogniser expects it
        w = np.concatenate([np.zeros(4800, np.float32), w, np.zeros(6400, np.float32)])
        x, y = a.generate(w, language="Chinese"), b.generate(w, language="zh")
        mood = (y.segments or [{}])[0].get("emotion")
        return [re.sub(r"<\|.*?\|>", "", t.text).strip() for t in (x, y)], str(mood).lower()
    return hear


def knower():
    import torch
    import librosa
    from speechbrain.inference.speaker import EncoderClassifier
    net = EncoderClassifier.from_hparams(KNOWING, savedir=str(WORK / "ecapa"))

    def know(w, rate):
        w = librosa.resample(w, orig_sr=rate, target_sr=16000)
        w = np.tile(w, int(np.ceil(24000 / len(w))))
        e = net.encode_batch(torch.from_numpy(w)[None]).squeeze().cpu().numpy()
        return e / np.linalg.norm(e)
    return know


def cast(faces, takes=14):
    """Invents each voice several times and keeps the one that says its words, has the right pitch, and lives most
    (but a pitch that is all over the place is a croak) without sounding like one of the others."""
    m = model(CASTING)
    for f in faces:
        for t in range(takes):
            path = WORK / "cast" / str(f) / ("%d.wav" % t)
            if not path.exists():
                speak(m, CAST[f][2], seed(f, "cast", t), path, instruct=CAST[f][1], lang_code="chinese")
    del m
    hear, know = ears(), knower()
    others = {f: know(*load(reference(f), RATE)) for f in range(len(CAST)) if f not in faces and (WORK / "cast" / ("%d.json" % f)).exists()}
    for f in faces:
        low, high = CAST[f][3]
        rows = []
        for t in range(takes):
            w, r = load(WORK / "cast" / str(f) / ("%d.wav" % t), 24000)
            p = pitch(w, r)
            mid, range_ = float(np.median(p)), spread(p)
            heard, _ = hear(w, r)
            said = max(match(CAST[f][2], h) for h in heard)
            out = max(0, 12 * np.log2(low / mid), 12 * np.log2(mid / high))
            db, _ = envelope(w, r)
            floor = float(np.percentile(db, 3) - db.max())
            alike = max([float(know(*load(WORK / "cast" / str(f) / ("%d.wav" % t), RATE)) @ x) for x in others.values()], default=0)
            rows.append(dict(take=t, said=said, alike=alike, hz=mid, lively=range_, out=out, seconds=len(w) / r, floor=floor,
                             score=6 * said - out - 5 * max(0, alike - 0.25) + 0.35 * min(range_, 5) - 0.2 * max(0, range_ - 7)))
        rows.sort(key=lambda x: -x["score"])
        (WORK / "cast" / ("%d.json" % f)).write_text(json.dumps(rows, indent=1))
        others[f] = know(*load(reference(f), RATE))
        print(CAST[f][0], *("  take %(take)d alike %(alike).2f said %(said).2f %(hz).0f Hz spread %(lively).1f st %(seconds).1f s floor %(floor).0f dB -> %(score).2f" % x for x in rows[:5]), sep="\n", flush=True)


def reference(face):
    return WORK / "cast" / str(face) / ("%d.wav" % json.loads((WORK / "cast" / ("%d.json" % face)).read_text())[0]["take"])


def tempers(faces, takes=8):
    """Lets each voice speak in each temper and keeps the take that is most itself."""
    m = model(ACTING)
    for f in faces:
        for name, (how, text, _) in TEMPERS.items():
            for t in range(takes):
                path = WORK / "tempers" / str(f) / name / ("%d.wav" % t)
                if not path.exists():
                    speak(m, text, seed(f, name, t), path, instruct=HOT.get(f, how) if name == "hot" else how, ref_audio=str(reference(f)), inference_timesteps=12, max_tokens=90)
    del m
    hear, know = ears(), knower()
    for f in faces:
        w, r = load(reference(f), RATE)
        me, mid, best = know(w, r), float(np.median(pitch(w, r))), {"hz": 0}
        best["hz"] = mid
        for name, (_, text, (low, high)) in TEMPERS.items():
            rows = []
            for t in range(takes):
                path = WORK / "tempers" / str(f) / name / ("%d.wav" % t)
                w, r = load(path, RATE)
                # what is continued should not begin with a silence nor end in one
                w = trim(w, r)
                heard, mood = hear(w, r)
                p = pitch(w, r)
                # a voice too hoarse to have a pitch is as far off as can be
                up = 12 * np.log2(float(np.median(p)) / mid) if len(p) > 20 else high + 12
                like, said = float(me @ know(w, r)), max(match(*(re.sub("[哈呵嘿啊呀哎唉]", "", x) for x in (text, h))) for h in heard)
                want = {"hot": ("angry", "happy", "surprised"), "glad": ("happy",), "low": ("sad",)}[name]
                rows.append((10 * said + 8 * like - 0.35 * (max(0, low - up) + max(0, up - high)) + 0.5 * (mood in want), t, said, like, up, mood))
            score, t, said, like, up, mood = max(rows)
            best[name] = t
            print("%s %s: take %d said %.2f like %.2f %+.1f st %s" % (CAST[f][0], name, t, said, like, up, mood), flush=True)
            import soundfile as sf
            w, r = load(WORK / "tempers" / str(f) / name / ("%d.wav" % t))
            sf.write(WORK / "tempers" / str(f) / (name + ".wav"), trim(w, r), r, subtype="FLOAT")
        (WORK / "tempers" / ("%d.json" % f)).write_text(json.dumps(best))


def where(face, line, take="*"):
    """Other words, other folder."""
    return WORK / "takes" / str(face) / ("%s-%08x" % (line, zlib.crc32(script(face)[line][0].encode()))) / ("%s.wav" % take)


def act(faces, takes, only=None):
    """`takes`: which ones, for a voice and a line."""
    m = model(ACTING)
    # The same few clips come before every line: read them once.
    read = m._encode_wav
    object.__setattr__(m, "_encode_wav", functools.lru_cache(8)(lambda path, padding_mode: read(path, padding_mode=padding_mode)))
    for f in faces:
        ref = str(reference(f))
        for line, (text, mood) in script(f).items():
            if only is not None and (f, line) not in only:
                continue
            # A full stop keeps a call of two syllables from sounding cut off.
            words = text if text[-1] in "！？……" else text + "。"
            temper = TEMPER[mood]
            before = (ref, CAST[f][2]) if temper == "calm" else (str(WORK / "tempers" / str(f) / (temper + ".wav")), TEMPERS[temper][1])
            for t in takes(f, line):
                path = where(f, line, t)
                if not path.exists():
                    speak(m, words, seed(f, line, t), path, ref_audio=ref, prompt_audio=before[0], prompt_text=before[1], inference_timesteps=12, max_tokens=12 + 3 * len(text))
        print("acted", CAST[f][0], flush=True)


def judge(faces):
    hear, know = ears(), knower()
    for f in faces:
        file = WORK / "judged" / ("%d.json" % f)
        file.parent.mkdir(parents=True, exist_ok=True)
        done = json.loads(file.read_text()) if file.exists() else {}
        for line, (text, _) in script(f).items():
            for path in sorted(where(f, line).parent.glob("*.wav")):
                key = "%s/%s" % (line, path.stem)
                if done.get(key, {}).get("text") == text:
                    continue
                w, r = load(path, RATE)
                clip = float((np.abs(w) > 0.995).mean())
                w = trim(w, r)
                heard, mood = hear(w, r)
                p = pitch(w, r)
                db, _ = envelope(w, r, 20)
                done[key] = dict(
                    text=text, heard=heard, mood=mood, said=[match(text, h) for h in heard], seconds=len(w) / r, clip=clip,
                    hz=float(np.median(p)) if len(p) > 3 else 0, spread=spread(p) if len(p) > 3 else 0,
                    swing=float(np.percentile(db, 95) - np.percentile(db, 20)), voice=[round(float(x), 4) for x in know(w, r)])
                save(file, done)
                rest()
        print("judged", CAST[f][0], flush=True)


def ranking(face):
    """line -> all its takes, the best first: (good enough, score, take, facts)."""
    facts = json.loads((WORK / "judged" / ("%d.json" % face)).read_text())
    lines = script(face)
    facts = {k: v for k, v in facts.items() if k.rsplit("/", 1)[0] in lines and v["text"] == lines[k.rsplit("/", 1)[0]][0]}
    sure = [v for v in facts.values() if min(v["said"]) == 1 and v["seconds"] > 0.5]
    centre = np.mean([v["voice"] for v in sure], axis=0)
    centre /= np.linalg.norm(centre)
    usual = json.loads((WORK / "tempers" / ("%d.json" % face)).read_text())["hz"]
    ranks = {}
    for line, (text, mood) in lines.items():
        n = len(re.sub(r"[^\u4e00-\u9fffA-Z]", "", text.replace("carry", "凯瑞")))
        low, high = 0.1 * n + 0.08, (0.36 if face == 6 else 0.3) * n + 0.45 + 0.12 * (len(re.findall("[，！……]", text)))
        hum = mood == "think" and n == 1
        rows = []
        for key, v in facts.items():
            name, take = key.rsplit("/", 1)
            if name != line:
                continue
            like = float(np.dot(centre, v["voice"]))
            said = [match(text, h) for h in v["heard"]]
            v = dict(v, said=said)
            said = max(said), min(said)
            high_st = 12 * np.log2(v["hz"] / usual) if v["hz"] else 0
            good = (said[0] == 1 or hum) and low <= v["seconds"] <= high + (1 if hum else 0.4 if TEMPER[mood] == "low" else 0) and v["clip"] < 0.0005 and like > (0.1 if hum else 0.3)
            score = 3 * said[0] + 1.5 * said[1] + 2.5 * min(like, 0.75) + 0.1 * min(v["spread"], 4) + 0.02 * min(v["swing"], 30)
            below, above = REACH[TEMPER[mood]]
            score -= 0.15 * (max(0, below - high_st) + max(0, high_st - above)) if v["hz"] else 0.1
            if mood in ("card", "pair", "pass", "left"):
                score -= 0.9 * max(0, v["seconds"] - 0.18 * n - 0.15)
            score += 0.25 * (v["mood"] in {"bomb": ("happy", "angry", "surprised"), "huge": ("happy", "surprised"), "glad": ("happy",), "praise": ("happy", "surprised"),
                                           "chat": ("happy", "neutral"), "card": ("happy", "neutral"), "pair": ("happy", "neutral"), "pass": ("neutral",), "left": ("neutral",), "combo": ("happy",), "sad": ("sad",), "sigh": ("sad",)}.get(mood, ()))
            # what a stranger to the game makes of it
            score += 1.5 * v.get("third", 0)
            rows.append((good, score, int(take), dict(v, like=like, high=high_st)))
        ranks[line] = sorted(rows, key=lambda x: x[:2], reverse=True)
    return ranks


def choose(face):
    """line -> (take, facts) with the best one for each, and which lines have none that is good enough."""
    best, bad = {}, []
    for line, rows in ranking(face).items():
        if rows:
            best[line] = (rows[0][2], rows[0][3])
        if not rows or not rows[0][0] or (rows[0][3].get("third", 1) < 0.6 and len(rows) < 20 and "think" not in line):
            bad.append(line)
    return best, bad


def third(faces, few=6):
    """A recogniser that knows nothing of cards listens to the best few takes of every line."""
    import librosa
    import mlx_whisper
    narrow()
    for f in faces:
        file = WORK / "judged" / ("%d.json" % f)
        facts = json.loads(file.read_text())
        for line, rows in ranking(f).items():
            text = script(f)[line][0]
            for _, _, take, v in rows[:few]:
                if "third" not in v:
                    w, r = load(where(f, line, take), 16000)
                    w = np.concatenate([np.zeros(4800, np.float32), trim(w, r), np.zeros(8000, np.float32)])
                    heard = mlx_whisper.transcribe(w, path_or_hf_repo=CHECKING, language="zh", temperature=0, condition_on_previous_text=False, sample_len=int(6 + 2.5 * len(text)))["text"]
                    facts["%s/%d" % (line, take)].update(third=match(text, heard), third_heard=heard)
                    save(file, facts)
                    rest()
        print("checked", CAST[f][0], flush=True)


LEVEL = {"bomb": -15.5, "huge": -15, "alert": -17.5, "dare": -18, "praise": -18, "think": -23, "pass": -20.5, "sigh": -21, "card": -19.5, "pair": -19.5}
CEILING = 10 ** (-1.5 / 20)


def level(w, rate, lufs):
    """To a loudness, with the peaks turned down and not cut off."""
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    for _ in range(4):
        w = w * 10 ** ((lufs - loudness(w, rate)) / 20)
        n = int(0.004 * rate)
        need = np.minimum(1, CEILING / np.maximum(maximum_filter1d(np.abs(w), 2 * n + 1), 1e-9))
        w = w * uniform_filter1d(-maximum_filter1d(-need, 2 * n + 1), 2 * n + 1)
    return np.clip(w, -CEILING, CEILING)


# Decoders differ in how much silence they put in front (the encoder's run-up). The player looks for this blip.
MARK = 0.1
LEAD = 0.25


def sprite(clips, rate, path, bits):
    """Joins {name: samples} with gaps into one .m4a and tells [start, length] after the blip, in seconds."""
    shape = next(iter(clips.values())).shape[1:]
    lead = np.zeros((int(LEAD * rate), *shape), np.float32)
    at = int(MARK * rate)
    lead[at:at + int(0.002 * rate)] = 0.9
    gap = np.zeros((int(0.06 * rate), *shape), np.float32)
    parts, index, t = [lead], {}, len(lead)
    for name, w in clips.items():
        index[name] = [round(t / rate - MARK, 4), round(len(w) / rate, 4)]
        parts += [w, gap]
        t += len(w) + len(gap)
    path.parent.mkdir(parents=True, exist_ok=True)
    encode(np.concatenate(parts), rate, path, bits)
    return index


def encode(w, rate, path, bits):
    import soundfile as sf
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / "raw.wav"
        sf.write(raw, w, rate, subtype="PCM_16")
        # Apple's encoder, which is the better one at these rates
        subprocess.run(["afconvert", "-f", "m4af", "-d", "aac@%d" % rate, "-b", str(bits), "-q", "127", "-s", "2", str(raw), str(path)], check=True)


def pack(faces):
    file = OUT / "index.json"
    index = json.loads(file.read_text()) if file.exists() else [{} for _ in CAST]
    used = json.loads(USED.read_text()) if USED.exists() else {}
    for f in faces:
        best, bad = choose(f)
        clips = {}
        for line, (take, _) in best.items():
            w, r = load(where(f, line, take), RATE)
            clips[line] = trim(level(trim(w, r), r, LEVEL.get(script(f)[line][1], -19)), r).astype(np.float32)
        index[f] = sprite(clips, RATE, OUT / ("%d.m4a" % f), BITS)
        used[str(f)] = dict(cast=int(reference(f).stem), **{k: v for k, v in json.loads((WORK / "tempers" / ("%d.json" % f)).read_text()).items() if k != "hz"},
                            lines={k: t for k, (t, _) in best.items()})
        both = np.mean([min(v["said"]) == 1 for _, v in best.values()])
        one = np.mean([max(v["said"]) == 1 for _, v in best.values()])
        print("%s  %d lines, %.0f s, %.0f KB; right by both ears %.0f %%, by one %.0f %%; like itself %.2f, worst %.2f; to do: %s" % (
            CAST[f][0], len(best), sum(map(len, clips.values())) / RATE, (OUT / ("%d.m4a" % f)).stat().st_size / 1024, 100 * both, 100 * one,
            np.mean([v["like"] for _, v in best.values()]), min(v["like"] for _, v in best.values()), " ".join(bad) or "nothing"), flush=True)
    file.write_text("[\n" + ",\n".join(json.dumps(x, separators=(",", ":")) for x in index) + "\n]\n")
    USED.write_text("{\n" + ",\n".join("%s: %s" % (json.dumps(k), json.dumps(used[k], separators=(",", ":"))) for k in sorted(used)) + "\n}\n")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("steps", nargs="+", choices=["recall", "alike", "cast", "tempers", "takes", "judge", "third", "again", "pack"])
    p.add_argument("--faces", default="0,1,2,3,4,5,6,7")
    p.add_argument("--count", type=int, default=4)
    p.add_argument("--first", type=int, default=0)
    p.add_argument("--most", type=int, help="end after so many clips; the same command goes on from there")
    p.add_argument("--lines", help="takes for these only, as say12,say13")
    p.add_argument("--tempers", default="calm,glad,hot,low", help="more takes for some tempers only")
    a = p.parse_args()
    global most
    most = a.most
    faces = [int(x) for x in a.faces.split(",")]
    some = a.lines and a.lines.split(",")
    def takes(f, line): return range(a.first, a.first + a.count)
    for step in a.steps:
        if step == "recall":
            recall(faces)
        elif step == "alike":
            alike(faces)
        elif step == "cast":
            cast(faces)
        elif step == "tempers":
            tempers(faces)
        elif step == "takes":
            act(faces, takes, {(f, line) for f in faces for line, (_, mood) in script(f).items() if TEMPER[mood] in a.tempers.split(",") and (not some or line in some)})
        elif step == "judge":
            judge(faces)
        elif step == "again":  # more takes of the lines without a good one
            act(faces, takes, {(f, line) for f in faces for line in choose(f)[1] if not some or line in some})
            judge(faces)
        elif step == "third":
            third(faces)
        else:
            pack(faces)


if __name__ == "__main__":
    sys.exit(main())
