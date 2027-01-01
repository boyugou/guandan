// The voices of the device read the calls. Where there is none for Chinese, nobody speaks.

/** What a voice promises by its name. Exported for the tests. */
export function merit(v: { name: string; lang: string; localService: boolean }): number {
  const lang = v.lang.replace('_', '-').toLowerCase();
  if (!/^(zh|cmn)/.test(lang) || /-(hk|tw)|hant|yue/.test(lang) || /粤|cantonese/i.test(v.name)) return -1;
  let m = 10;
  if (/natural|premium|高音质|优质/i.test(v.name)) m += 8;
  else if (/enhanced|增强/i.test(v.name)) m += 6;
  if (/siri|xiaoxiao|yunxi|tingting|ting-ting|婷婷|lili|yue|月/i.test(v.name)) m += 2;
  // the robots that Apple ships in every language
  if (/eddy|flo\b|grandma|grandpa|reed|rocko|sandy|shelley/i.test(v.name)) m -= 6;
  // A voice from the net answers late, and not at all without a connection.
  if (v.localService) m += 4;
  return m;
}

let voice: SpeechSynthesisVoice | undefined;
let none = false;
let volume = 0.8;
let speaking: SpeechSynthesisUtterance | null = null;
let guard: ReturnType<typeof setTimeout> | undefined;
let waiting: { text: string; since: number }[] = [];
let unlocked = false;

const synth = () => (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined' ? null : speechSynthesis);

function choose() {
  const all = synth()?.getVoices() ?? [];
  const best = all.map((v) => [merit(v), v] as const).sort((a, b) => b[0] - a[0])[0];
  voice = best && best[0] > 0 ? best[1] : undefined;
  // An empty list may only mean that it has not been read yet, or an Android that does not tell.
  none = all.length > 0 && !voice;
}

function next() {
  clearTimeout(guard);
  speaking = null;
  const s = synth();
  // Whoever had to wait too long would be talking about another trick.
  waiting = waiting.filter((w) => Date.now() - w.since < 4000);
  const w = waiting.shift();
  if (!s || !w) return;
  try {
    const u = new SpeechSynthesisUtterance(w.text);
    u.lang = 'zh-CN';
    if (voice) u.voice = voice;
    u.volume = volume;
    u.rate = 1.12;
    speaking = u;
    const done = () => { if (speaking === u) next(); };
    u.onend = u.onerror = done;
    // Some browsers forget to say when they are done.
    guard = setTimeout(() => { if (speaking === u) { s.cancel(); done(); } }, 2500 + w.text.length * 350);
    s.speak(u);
  } catch { speaking = null; }
}

export function setVoice(v: number) {
  volume = v;
  if (!v) { waiting = []; if (speaking) { synth()?.cancel(); next(); } }
}

/** In a gesture: iPhones speak only after something was spoken in one. */
export function wakeVoice() {
  const s = synth();
  if (!s || unlocked) return;
  unlocked = true;
  choose();
  s.addEventListener?.('voiceschanged', choose);
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  u.lang = 'zh-CN';
  s.speak(u);
}

export function speak(text: string, o: { urgent?: boolean } = {}) {
  const s = synth();
  if (!s || !volume || !text) return;
  if (!voice) choose();
  if (none) return;
  const w = { text, since: Date.now() };
  if (o.urgent && speaking) {
    waiting = [w];
    speaking = null;
    clearTimeout(guard);
    s.cancel();
    // right after a cancel, some browsers swallow the next word
    guard = setTimeout(next, 60);
    return;
  }
  waiting = o.urgent ? [w] : [...waiting, w].slice(-2);
  if (!speaking && waiting.length === 1) { clearTimeout(guard); guard = setTimeout(next, 0); }
}
