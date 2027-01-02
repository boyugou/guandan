// As much of Markdown as docs/rules.md and PRIVACY.md use.
export const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const inline = (s) =>
  escape(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*【选项】\*\*|【选项】/g, '<span class="tag">可选</span>')
    .replace(/\*\*【补充】\*\*|【补充】/g, '<span class="tag own">我们定的</span>')
    .replace(/【补充：([^】]+)】/g, '<span class="tag own">我们定的</span>$1')
    .replace(/\*\*\[Option\]\*\*/g, '<span class="tag">Option</span>')
    .replace(/\*\*\[Option\] ([^*]+)\*\*/g, '<span class="tag">Option</span><strong>$1</strong>')
    .replace(/\*\*\[Our choice\]\*\*|\[Our choice\]/g, '<span class="tag own">Our choice</span>')
    .replace(/\[Our choice: ([^\]]+)\]/g, '<span class="tag own">Our choice</span> $1')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/〔(\d)〕/g, '<a class="from" href="#from-$1" aria-label="〔$1〕">$1</a>');

/** @returns {{ html: string, heads: { id: string, text: string }[] }} */
export function markdown(source, ids = []) {
  const heads = [];
  const out = [];
  /** Open lists, the innermost last. */
  const lists = [];
  const close = (to = -1) => {
    while (lists.length && lists.at(-1).depth > to) out.push(`</li></${lists.pop().tag}>`);
  };
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if ((m = /^(#+) (.*)/.exec(line))) {
      close();
      const id = ids[heads.length] ?? `s${heads.length}`;
      if (m[1].length === 2) heads.push({ id, text: m[2] });
      out.push(m[1].length === 2 ? `<h2 id="${id}">${inline(m[2])}</h2>` : `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`);
    } else if ((m = /^( *)(\d+\.|-) (.*)/.exec(line))) {
      const depth = m[1].length;
      const tag = m[2] === '-' ? 'ul' : 'ol';
      close(depth);
      if (lists.at(-1)?.depth === depth) out.push('</li>');
      else {
        out.push(`<${tag}>`);
        lists.push({ depth, tag });
      }
      const from = /^〔(\d)〕(.*)/.exec(m[3]);
      out.push(from ? `<li id="from-${from[1]}"><span class="from">${from[1]}</span> ${inline(from[2])}` : `<li>${inline(m[3])}`);
    } else if (line.startsWith('|')) {
      close();
      const rows = [];
      for (; lines[i]?.startsWith('|'); i++) rows.push(lines[i].slice(1, -1).split('|').map((c) => inline(c.trim())));
      i--;
      const [head, , ...body] = rows;
      const row = (cells, tag) => `<tr>${cells.map((c) => `<${tag}>${c}</${tag}>`).join('')}</tr>`;
      out.push(`<div class="wide"><table><thead>${row(head, 'th')}</thead><tbody>${body.map((r) => row(r, 'td')).join('')}</tbody></table></div>`);
    } else if (line.trim()) {
      if (lists.length) out.push(`<p>${inline(line.trim())}</p>`);
      else out.push(`<p>${inline(line)}</p>`);
    }
  }
  close();
  return { html: out.join('\n'), heads };
}
