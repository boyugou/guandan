// A page in another language: its texts are looked up in the words of that language (en.mjs), and its links lead to the
// pages beside it. The Chinese pages stay as they are, and a text that nobody has translated stops the build.
const HAN = /[\p{Script=Han}，。、：；？！（）]/u;
/** What begins and ends a paragraph. Everything else stands within a text. */
const BLOCK = /(<\/?(?:html|head|body|title|meta|link|main|section|header|footer|nav|article|div|h[1-3]|p|ul|ol|li|table|thead|tbody|tr|t[hd]|small|span|figure|img|video|svg|script|style)\b[^>]*>)/;
/** Numbers that the build puts in. */
const SIZE = /\d+ MB/g;

/** @returns {{ html: string, missing: string[], used: string[] }} */
export function translate(html, words) {
  const missing = new Set();
  const used = new Set();
  const say = (text) => {
    if (text in words) return used.add(text), words[text];
    missing.add(text);
    return text;
  };
  const piece = (raw) => {
    if (!HAN.test(raw)) return raw;
    const sizes = raw.match(SIZE) ?? [];
    const whole = raw.replace(SIZE, '{MB}');
    // what stands around the text is left out, unless it belongs to it
    const [, before, text, after] = (whole.trim() in words ? /^(\s*)(.*?)(\s*)$/s : /^((?:\s|　|<[^>]*>)*)(.*?)((?:\s|　|<[^>]*>)*)$/s).exec(whole);
    const put = (s) => s.replace(/\{MB\}/g, () => sizes.shift());
    if (text in words || !/<a\b/.test(text)) return put(before + say(text) + after);
    // several links side by side
    return put(before + text.split(/(<[^>]*>)/).map((x) => (x.startsWith('<') || !HAN.test(x) ? x : say(x.trim()))).join('') + after);
  };
  let script = false;
  const named = (tags) => tags.replace(/(alt|aria-label|content|title|download)="([^"]*)"/g, (all, name, text) => (HAN.test(text) ? `${name}="${say(text)}"` : all));
  const out = html.split(BLOCK).map((part) => {
    if (/^<\/?(script|style)/.test(part)) script = !part.startsWith('</');
    if (script) return part;
    return named(BLOCK.test(part) ? part : piece(part));
  }).join('');
  return { html: out, missing: [...missing], used: [...used] };
}

/**
 * Moves a page from `from` to `<lang>/<from>`. `pages` are the addresses that exist in this language too, `has` tells
 * whether a file has a copy of its own in the folder of the language.
 */
export function move(html, from, lang, pages, has) {
  const up = '../'.repeat(`${lang}/${from}`.split('/').length - 1);
  const to = (url) => {
    if (/^(#|[a-z]+:|\/)/.test(url)) return url;
    const { pathname, hash } = new URL(url, `http://x/${from}`);
    const path = pathname.slice(1);
    return up + (pages.includes(path) || has(path) ? `${lang}/` : '') + path + (path === 'play/' ? `?lang=${lang}` : '') + hash;
  };
  return html
    .replace(/(href|src)="([^"]*)"/g, (_, name, url) => `${name}="${to(url)}"`)
    .replace(/srcset="([^"]*)"/g, (_, all) => `srcset="${all.replace(/\.\/[\w.-]+/g, to)}"`);
}
