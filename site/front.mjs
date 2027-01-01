import { card, fan, row, symbols } from './cards.mjs';

const BOMBS = [
  ['四张', '7s 7h 7c 7d'],
  ['五张', '5s 5s 5h 5c 5d'],
  ['同花顺', '6h 7h 8h 9h 10h'],
  ['六张', '9s 9s 9h 9c 9c 9d'],
  ['四王', 'J J j j'],
];

const ROBOTS = [
  ['新手', '多半照几条老规矩出牌，也会看走眼。'],
  ['熟手', '出牌靠学来的本事，偶尔不挑最好的那手。'],
  ['高手', '每次都出它认为最好的一手。'],
  ['大师', '拿不准的时候，先把几种出法往后推一推，再决定。'],
];

const OPTIONS = [
  ['打 A 不过', '三次退回 2', '三次退回 K，或者一直打 A'],
  ['三次怎么算', '累计', '连续'],
  ['双下', '升 3 级', '升 4 级'],
  ['报牌', '剩 6 张', '剩 10 张，或者一直看得到'],
  ['级牌还贡', '不可以', '可以'],
  ['每手时限', '不限', '60 秒、30 秒、15 秒'],
];

const picture = (have, name, alt, drawing) => `<figure class="shot">${have.includes(name) ? `<img src="./${name}.webp" alt="${alt}" loading="lazy">` : `<div class="drawing ${name}" role="img" aria-label="${alt}">${drawing}</div>`}</figure>`;

const seat = (place, name, tail = '') => `<span class="seat ${place}"><b class="d">${name}</b>${tail}</span>`;
const some = (names) => names.split(' ').map((n) => card(n)).join('');

export const front = ({ links, pictures, single, game }) => `${symbols}
<main>
<section class="hero">
<div class="words"><h1>掼蛋</h1><p>四个人，两副牌，从 2 打到 A。一个人来，有三个机器人陪你；朋友在旁边，连上同一个 Wi-Fi 就能凑一桌。</p>
<p class="ways"><a class="button d" href="./play/">开打</a><a class="link" href="#take">带走一份</a></p></div>
<div class="hand" aria-hidden="true">${fan('J j 2h* 2s Ah As Ac Ks Kd Qh Js 10s 9s 8s 7s 6d 6c')}</div>
</section>

<section class="two">
<div><h2>三缺一，不用等</h2>
<p>空着的位子由机器人坐。它们的本事来自开源项目 <a href="https://github.com/wlx7/guandan-rl">guandan-rl</a> 的神经网络，是自己跟自己打牌练出来的。它们和你一样，只看得见自己的牌和桌上打过的牌。</p>
<dl class="robots">${ROBOTS.map(([n, t]) => `<div><dt class="d">${n}</dt><dd>${t}</dd></div>`).join('')}</dl></div>
${picture(pictures, 'table', '牌桌：对家刚出了三带二', `${seat('north', '对家')}${seat('west', '上家')}${seat('east', '下家')}<span class="row">${some('Ks Kh Kd 4s 4c')}</span>`)}
</section>

<section class="two turned">
<div><h2>坐在一起，各看各的牌</h2>
<ol class="steps"><li>一个人在 Mac、iPhone 或 iPad 的掼蛋应用里开房间。</li><li>其他人连同一个 Wi-Fi，用手机相机扫房间的二维码。没有 Wi-Fi，开个人热点也行。</li><li>牌桌在他们的浏览器里打开，不用装东西。缺几个人，就坐几个机器人。</li></ol>
<p>几台设备直接相连，牌局不经过别的服务器。网页版和单文件版不能开房间，只能进别人的。</p></div>
${picture(pictures, 'room', '房间：你和朋友坐对家，另外两边是朋友和机器人', `${seat('north', '朋友')}${seat('west', '朋友')}${seat('east', '机器人')}${seat('south', '你')}<span class="cloth d">掼蛋</span>`)}
</section>

<section class="bombs"><h2>谁炸得过谁</h2>
<p>从左到右，一个比一个大。六张再往上，张数越多越大，最多十张；四个王压住一切。</p>
<ol>${BOMBS.map(([name, cards]) => `<li>${row(cards, name)}<span class="d">${name}</span></li>`).join('')}</ol>
<p class="wild">${card('2h*')}<span>打几，红桃几就是逢人配，可以当作除王以外的任何一张牌。<a href="./rules/">完整的规则</a></span></p>
</section>

<section class="options"><h2>规矩照你们那儿的来</h2>
<div class="wide"><table><thead><tr><th>各处不同的地方</th><th>开局时</th><th>也可以</th></tr></thead><tbody>${OPTIONS.map(([a, b, c]) => `<tr><th scope="row">${a}</th><td>${b}</td><td>${c}</td></tr>`).join('')}</tbody></table></div>
</section>

<section class="take" id="take"><h2>带走一份</h2>
<div class="list">
<div><h3>放到主屏幕</h3><p>用浏览器打开<a href="./play/">网页版</a>，在菜单里选“添加到主屏幕”或“安装”。第一次要取大约 ${game}，取完以后没有网也能打。从主屏幕头一回打开，也要连着网。</p></div>
<div><h3>一个文件</h3><p>整个游戏装在一个网页文件里，在电脑上双击就开，不用联网，拷给别人也行。</p><p><a class="link" href="./guandan.html" download="掼蛋.html">下载掼蛋.html（${single}）</a></p></div>
<div><h3>应用</h3><p>${links.appstore || links.mac ? '能开房间，请朋友一起打。' : 'Mac、iPhone 和 iPad 的应用能开房间。现在还没有放出来，好了以后在这里下载。'}</p>${links.appstore || links.mac ? `<p>${[links.appstore && `<a class="link" href="${links.appstore}">App Store</a>`, links.mac && `<a class="link" href="${links.mac}">Mac 版</a>`].filter(Boolean).join('　')}</p>` : ''}</div>
<div><h3>不收集任何东西</h3><p>没有账号，没有广告，没有统计。牌局和设置存在你自己的设备上。<a href="./privacy/">隐私说明</a></p></div>
</div></section>
</main>`;
