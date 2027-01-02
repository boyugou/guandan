"""The recordings from https://freesound.org: what licence each has of its own, and fetching them.

    python3 art/freesound.py        # asks the page of every recording in sounds.py and air.py, one every few seconds

A page may show other recordings too, so only the link that gives the licence of this one counts. Anything but CC0 stops it.
"""
import html
import re
import sys
import time
import urllib.request
from pathlib import Path

AGENT = {"User-Agent": "Mozilla/5.0 asset-fetch"}
PAUSE = 4
CC0 = re.compile(r"https?://creativecommons\.org/publicdomain/zero/1\.0/?")


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=90) as answer:
        return answer.read(), answer.geturl()


def read(number):
    """The page of a recording, its author, its title and the address of its licence; None if that is not said exactly once."""
    page, url = get("https://freesound.org/s/%d/" % number)
    page = page.decode()
    found = [re.search(r'href="([^"]+)"', a).group(1) for a in re.findall(r'<a\s[^>]*title="Go to the full license text"[^>]*>', page)]
    who = re.search(r"/people/([^/]+)/sounds/%d/" % number, url)
    title = re.search(r"<title>\s*Freesound - (.*?)\s*</title>", page, re.S)
    return page, who and who.group(1), title and html.unescape(title.group(1)), found[0] if len(found) == 1 else None


def fetch(numbers, folder):
    """Puts those that are not there yet into the folder."""
    folder.mkdir(parents=True, exist_ok=True)
    for i in numbers:
        path = folder / ("%d.mp3" % i)
        if path.exists():
            continue
        page, _, _, licence = read(i)
        if not CC0.fullmatch(licence or ""):
            raise SystemExit("%d is not CC0: %s" % (i, licence))
        data, _ = get(re.search(r'data-mp3="([^"]+)"', page).group(1).replace("-lq", "-hq"))
        path.write_bytes(data)
        time.sleep(PAUSE)


def main():
    here, bad = Path(__file__).resolve().parent, []
    for file in ("sounds.py", "air.py"):
        for number, name in re.findall(r'^    (\d+): "(.*)",$', (here / file).read_text(), re.M):
            try:
                _, who, title, licence = read(int(number))
            except OSError as error:
                who, title, licence = None, None, "no answer: %s" % error
            fine = bool(CC0.fullmatch(licence or ""))
            if not fine:
                bad.append(number)
            named = bool(who) and name.lower().startswith(who.lower() + ",")
            print("%s %s %s\n     %s | %s, %s%s" % ("ok " if fine else "BAD", number, name, licence, who, title, "" if named else "  <- another author"), flush=True)
            time.sleep(PAUSE)
    print("not CC0 or not known: %s" % ", ".join(bad) if bad else "all CC0")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
