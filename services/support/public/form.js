import { includesPrivateData } from './guard.js';

const get = (id) => document.getElementById(id);
const lang = document.documentElement.lang === 'en' ? 'en' : 'zh';
const t = (zh, en) => lang === 'en' ? en : zh;
const message = get('message');
const code = get('code');
const notice = (text) => { get('notice').textContent = text; };
const sensitive = t('请移除链接、联系方式、地址、识别码或隐藏字符，再试一次。', 'Remove links, contact details, addresses, identifiers or hidden characters, then try again.');
const limit = t('请写 1 到 500 个字。', 'Please enter between 1 and 500 characters.');
let draft;
let active;

function show(id) {
  for (const section of document.querySelectorAll('section')) section.hidden = section.id !== id;
  get('compose').setAttribute('aria-pressed', id !== 'track');
  get('lookup').setAttribute('aria-pressed', id === 'track');
  notice('');
  (get(id).querySelector('h2:not([hidden])') || get(id).querySelector('select, input'))?.focus();
}

function clearReply() {
  active = null;
  get('answer').hidden = true;
  get('reply').textContent = '';
  get('confirm').hidden = true;
  get('remove').hidden = false;
  notice('');
}
function count() {
  const n = [...message.value].length;
  get('count').textContent = n + ' / 500';
  get('count').classList.toggle('error', n > 500);
  notice('');
}
function edit() {
  draft = undefined;
  get('body').textContent = '';
  show('write');
  message.focus();
}
get('compose').onclick = edit;
get('lookup').onclick = () => {
  clearReply();
  show('track');
  code.focus();
};
get('edit').onclick = edit;
message.oninput = count;
get('preview').onclick = () => {
  const text = message.value.trim();
  if (!text || [...message.value].length > 500) return notice(limit);
  if (includesPrivateData(text)) return notice(sensitive);
  const select = get('kind');
  draft = { lang, kind: select.value, message: text };
  get('category').textContent = select.selectedOptions[0].textContent;
  get('body').textContent = text;
  show('review');
};

async function send(path, data, success) {
  const buttons = document.querySelectorAll('button');
  for (const b of buttons) b.disabled = true;
  code.disabled = true;
  notice(t('正在连接…', 'Connecting…'));
  try {
    const response = await fetch(path, {
      method: 'POST', redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 422) return notice(sensitive);
    if (response.status === 429) return notice(t('操作太频繁，请稍后再试。','Too many requests. Please try again later.'));
    if (path === '/status' && response.status === 404) return notice(t('暂时找不到。请核对回执码，或稍后再查。已过期或删除的反馈无法查询。','No result yet. Check the code or try again later. Deleted or expired reports are unavailable.'));
    if (!response.ok) throw new Error();
    notice('');
    success(await response.json());
  } catch {
    notice(t('未能确认结果，请检查网络后再试。','Could not confirm the result. Check your connection and try again.'));
  } finally {
    code.disabled = false;
    for (const b of buttons) b.disabled = false;
  }
}

get('submit').onclick = () => {
  if (!draft) return;
  void send('/submit', draft, ({ receipt }) => {
    if (typeof receipt !== 'string' || !receipt) throw new Error();
    draft = undefined;
    message.value = '';
    get('body').textContent = '';
    count();
    get('receipt').textContent = code.value = receipt;
    show('received');
  });
};
get('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(get('receipt').textContent);
    notice(t('回执码已复制。','Receipt copied.'));
  } catch { notice(t('请选中回执码手动复制。','Select the receipt and copy it manually.')); }
};
code.oninput = clearReply;
get('check').onclick = () => {
  clearReply();
  const receipt = code.value.trim().toLowerCase();
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(receipt)) return notice(t('请填写完整的回执码。','Enter the full receipt code.'));
  void send('/status', { receipt }, ({ reply, expiration }) => {
    if (!Number.isFinite(expiration)) throw new Error();
    active = receipt;
    get('answer').hidden = false;
    get('reply').textContent = reply || t('开发者还未答复，请稍后再查。','No reply yet. Please check back later.');
    get('expires').textContent = t('到期时间为 ', 'Expires on ') + new Date(expiration * 1000).toLocaleString(lang);
    get('answer').querySelector('h2').focus();
  });
};
get('remove').onclick = () => {
  get('remove').hidden = true;
  get('confirm').hidden = false;
  get('keep').focus();
};
get('keep').onclick = () => {
  get('confirm').hidden = true;
  get('remove').hidden = false;
  get('remove').focus();
};
get('erase').onclick = () => {
  if (!active || active !== code.value.trim().toLowerCase() || get('confirm').hidden) return;
  void send('/erase', { receipt: active }, ({ erased }) => {
    if (!erased) throw new Error();
    clearReply();
    code.value = get('receipt').textContent = '';
    notice(t('删除请求已生效。其他地区可能需要一点时间同步。','Deleted. Other locations may take a little longer to update.'));
  });
};
// A shared device must not reveal the previous visitor's message or receipt through the Back button.
addEventListener('pagehide', () => {
  draft = undefined;
  message.value = code.value = '';
  get('receipt').textContent = get('body').textContent = get('category').textContent = '';
  clearReply();
});
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
if (['#privacy', '#conduct', '#connection'].includes(location.hash)) {
  get('kind').value = location.hash.slice(1);
  get('lang').hash = location.hash;
} else if (!location.hash) get('kind').value = 'other';
