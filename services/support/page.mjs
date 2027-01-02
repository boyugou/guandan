// Two language URLs, no analytics or externally hosted resources.
export function page(en) {
  const t = (zh, english) => en ? english : zh;
  const lang = t('zh-Hans', 'en');
  const home = 'https://boyugou.github.io/guandan/' + t('', 'en/');
  const name = t('掼蛋', 'Guandan');
  const title = t('联系开发者', 'Contact the developer');
  const categories = [
    ['conduct', t('聊天骚扰或不当内容', 'Abusive chat or content')],
    ['voice', t('语音骚扰', 'Voice abuse')],
    ['name', t('不当昵称', 'Inappropriate name')],
    ['privacy', t('隐私或删除请求', 'Privacy or deletion request')],
    ['connection', t('联机故障', 'Connection problem')],
    ['other', t('其他问题或建议', 'Other question or feedback')],
  ];
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${title} · ${name}</title>
<link rel="stylesheet" href="/support.css">
<script type="module" src="/form.js"></script>
</head>
<body>
<header>
  <a class="brand" href="${home}"><span class="pips" aria-hidden="true"><i>♠</i><i>♥</i></span>${name}</a>
  <a href="${t('/en/', '/')}" hreflang="${t('en', 'zh-Hans')}" id="lang">${t('English', '中文')}</a>
</header>
<main>
<h1>${title}</h1>
<p class="intro">${t('私下联系掼蛋开发者 Boyu Gou。无需账号，凭回执码查看答复。', 'Write privately to Boyu Gou, the developer of Guandan. Keep your receipt to check for a reply. No account needed.')}</p>
<nav aria-label="${t('选择操作','Choose an action')}">
  <button id="compose" aria-pressed="true">${t('举报或反馈', 'Report or ask for help')}</button>
  <button id="lookup" aria-pressed="false">${t('查看答复或删除', 'Check or delete')}</button>
</nav>
<noscript>${t('请启用 JavaScript 以预览和发送。', 'Enable JavaScript to preview and send.')}</noscript>
<section id="write">
  <label for="kind">${t('遇到了什么？', 'What happened?')}</label>
  <select id="kind">${categories.map(([code, label]) => `<option value="${code}">${label}</option>`).join('')}</select>
  <label for="message">${t('简要说明', 'Short description')}</label>
  <p class="help" id="hint">${t('请概述情况，不要填写真名、联系方式、IP 地址、房间链接、密钥或聊天原文。', 'Describe the issue in your own words. Omit names, contact details, IP addresses, invitations, keys and message transcripts.')}</p>
  <textarea rows="5" id="message" maxlength="1000" autocomplete="off" spellcheck="false" aria-describedby="hint count"></textarea>
  <div class="actions"><span id="count">0 / 500</span><button class="main" id="preview">${t('预览', 'Preview')}</button></div>
</section>
<section id="review" hidden>
  <h2 tabindex="-1">${t('确认发送内容', 'Review your message')}</h2>
  <p class="help">${t('开发者收到的只有下方内容、提交时间和随机回执码。', 'The developer receives only the information below, a submission time and a random receipt.')}</p>
  <p><b id="category"></b> · ${t('中文','English')}</p>
  <blockquote id="body"></blockquote>
  <div class="actions"><button id="edit">${t('返回修改','Edit')}</button><button class="main" id="submit">${t('私密发送','Send privately')}</button></div>
</section>
<section id="received" hidden>
  <h2 tabindex="-1">${t('已送达，请保存回执码','Delivered. Save your receipt.')}</h2>
  <p>${t('这是查看答复或删除反馈的唯一凭证，离开本页后无法找回。请勿分享。','You need this code to read the reply or delete the report. You cannot recover it after leaving this page. Keep it private.')}</p>
  <output id="receipt"></output>
  <div class="actions"><button id="copy">${t('复制回执码','Copy receipt')}</button></div>
</section>
<section id="track" hidden>
  <label for="code">${t('回执码', 'Receipt code')}</label>
  <input id="code" type="text" autocomplete="off" spellcheck="false" maxlength="36" autocapitalize="none">
  <div class="actions"><button class="main" id="check">${t('查看答复', 'Check for reply')}</button></div>
  <div id="answer" hidden>
    <h2 tabindex="-1">${t('处理情况','Status')}</h2>
    <blockquote id="reply"></blockquote>
    <p id="expires"></p>
    <button id="remove">${t('提前删除', 'Delete early')}</button>
    <div id="confirm" hidden>
      <p>${t('反馈和答复将一并删除，无法撤销。','This permanently deletes your report and any reply.')}</p>
      <div class="actions"><button id="keep">${t('保留', 'Keep')}</button><button class="main" id="erase">${t('确认删除', 'Delete permanently')}</button></div>
    </div>
  </div>
</section>
<p id="notice" role="status"></p>
<p class="fine">${t('本页和收件箱由 Cloudflare 托管。连接时会处理 IP 地址等网络信息。反馈和答复 14 天后自动到期，删除可能需要一点时间同步。游戏不会附上聊天记录、录音或存档。','Cloudflare hosts this page and inbox and processes connection data such as IP addresses. Reports and replies expire after 14 days. Deletions may take time to sync. The game attaches no chats, recordings or saves.')}</p>
<details><summary>${t('如何立即停止骚扰？','How do I stop unwanted contact?')}</summary>
<p>${t('在菜单的“屏蔽玩家”里屏蔽对方。房主可以关闭打字聊天、移出玩家。若有紧急危险，请联系当地紧急服务。','Use Block players in the menu. The host can turn off typing and remove a player. For immediate danger, contact local emergency services.')}</p>
<p>${t('撤回网上邀请时，看房主的版本。1.1.0 点“关闭房间”即可。从 1.2.0 起，重开房间仍用原链接。原房主需在座位页点“换新链接”。已入座或排队的网上玩家会收到新链接，请先核对名单并移出不信任的玩家。','To revoke an online invitation, check the host’s version. On 1.1.0, choose Close room. From 1.2.0 on, reopening the room reuses the link. The owner can choose New link at the seats. Seated and waiting online players are sent the new link. Check who is there and remove unwanted players first.')}</p>
</details>
</main>
<footer><a href="${home}privacy/">${t('隐私政策','Privacy Policy')}</a><a href="https://github.com/boyugou/guandan/issues">${t('普通问题公开讨论','Public issues for non-sensitive topics')}</a></footer>
</body></html>`;
}
