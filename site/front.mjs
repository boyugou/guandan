import { card, row, symbols } from './cards.mjs';

const BOMBS = [
  ['四张', '7s 7h 7c 7d'],
  ['五张', '5s 5s 5h 5c 5d'],
  ['同花顺', '6h 7h 8h 9h 10h'],
  ['六张', '9s 9s 9h 9c 9c 9d'],
  ['四王', 'J J j j'],
];

/** By their faces, as in src/table/table.ts. */
const EGGS = [
  ['老秦', '茶叶蛋'],
  ['三姐', '咸鸭蛋'],
  ['豆豆', '鹌鹑蛋'],
  ['小满', '红鸡蛋'],
  ['小周', '白煮蛋'],
  ['大刘', '土鸡蛋'],
  ['九爷', '松花蛋'],
  ['梅姨', '青花瓷蛋'],
];

const OPTIONS = [
  ['一场打多长', '打到过 A', '4 副或 8 副，级数高的赢'],
  ['洗牌', '洗匀', '不洗牌，炸弹多'],
  ['进贡', '要', '不要'],
  ['出过的牌', '随时能翻看', '只看上一轮，或者不能看'],
  ['怎么算过 A', '队友不是末游', '必须双上'],
  ['打 A 不过', '三次退回 2', '三次退回 K，或者一直打 A'],
  ['三次怎么算', '累计', '连续'],
  ['双下', '升 3 级', '升 4 级'],
  ['报牌', '剩 6 张', '剩 10 张，或者一直看得到'],
  ['级牌还贡', '不可以', '可以'],
  ['每手时限', '不限', '60 秒、30 秒、15 秒'],
];

/** A picture of the game in two sizes; `share` is how much of the width of the window it takes. */
const picture = (name, alt, [w, h], share, more = 'loading="lazy"') =>
  `<img src="./${name}.webp" srcset="./${name}-small.webp 1200w, ./${name}.webp ${w}w" sizes="${share}" width="${w}" height="${h}" alt="${alt}" ${more}>`;
/** Silent, and only where it is seen: the script at the end chooses the file and starts it. */
const film = (name, label, tall = '') => `<video muted loop playsinline preload="none" data-film="${name}"${tall && ` data-tall="${tall}"`} aria-label="${label}"></video>`;
const play = (up) => `<a class="play" href="${up}play/"><span class="disc d" aria-hidden="true">玩</span><span><b class="d">直接玩</b><small>打开网页就开局，不用注册</small></span></a>`;

const SCRIPT = `
const still = matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData;
const seen = new IntersectionObserver((all) => all.forEach(({ target: v, isIntersecting }) => {
  if (!isIntersecting) return v.pause();
  if (!v.src) {
    const name = v.dataset.tall && innerWidth / innerHeight < 0.8 ? v.dataset.tall : v.dataset.film;
    v.src = './' + name + (v.canPlayType('video/mp4; codecs="avc1.640028"') ? '.mp4' : '.webm');
    v.onplaying = () => v.classList.add('on');
  }
  v.play().catch(() => {});
}), { rootMargin: '120px' });
if (!still) document.querySelectorAll('video').forEach((v) => seen.observe(v));
`;

export const front = ({ links, single, game }) => `${symbols}
<main>
<section class="hero">
${film('hero', '牌桌上立着两张大牌：掼、蛋', 'hero-tall')}
<div class="words"><h1><span class="sr">掼蛋：</span>四人两副牌，<br>六人三副牌</h1>${play('./')}</div>
</section>

<section class="scene">
<div class="say"><h2>一炸下去，桌子都跳</h2><p>牌有分量，桌上的东西也有。炸弹落下来，瓜子乱蹦，一桌蛋跟着抖一抖。这一段就是游戏里的样子。</p></div>
<div class="screen">${film('bomb', '一手炸弹落到桌上，碎屑飞起来')}</div>
</section>

<section class="eggs">
<div class="say"><h2>三缺一，有蛋</h2><p>八位蛋友随时来补位。七档难度，每个座位可以单独选。入门和新手按简单的规则出牌，常客往上用开源项目 <a href="https://github.com/wlx7/guandan-rl">guandan-rl</a> 通过自我对弈训练的模型。就算是大师，也看不到你的手牌。</p></div>
<ul>${EGGS.map(([name, kind], i) => `<li><img src="./eggs/${i}.webp" width="256" height="256" alt="" loading="lazy"><b class="d">${name}</b><small>${kind}</small></li>`).join('')}</ul>
</section>

<section class="scene room">
<div class="screen">${picture('room', '房间：你和两位朋友坐在桌边，旁边是请人进来的二维码', [2532, 1170], '(min-width: 1240px) 1160px, 100vw')}</div>
<div class="say"><h2>人不在一处，<br>也能开一桌</h2>
<ol><li>一个人打开网页版，点「好友对战」，在左上角选「四人」或「六人」。</li><li>把链接私发给朋友，或者让他们扫码。大家用浏览器就能入座，房主记得开着网页。</li><li>四人桌有机器人补位。六人桌要等六位真人到齐才发牌，三副牌，队友隔位坐。</li></ol>
<p>牌局在开房间的设备上进行。连不上对方时，公共服务器会转发加密的牌局消息。</p></div>
</section>

<section class="wide-picture">
<div class="shade">${picture('end', '一副打完：梅姨头游，老秦二游，我们从 2 升到 5', [2560, 1184], '100vw')}</div>
<div class="say"><h2>头游、二游，都是自己人</h2><p>四人桌上，双下升三级，三次打 A 不过退回 2。规矩各处不一样，开局前照你们那儿的改。</p></div>
</section>

<section class="options">
<div class="wide"><table><thead><tr><th>规矩</th><th>默认</th><th>也可以</th></tr></thead><tbody>${OPTIONS.map(([a, b, c]) => `<tr><th scope="row">${a}</th><td>${b}</td><td>${c}</td></tr>`).join('')}</tbody></table></div>
<p><a href="./rules/">完整的规则，连同来源</a></p>
</section>

<section class="bombs"><div class="say"><h2>谁炸得过谁</h2>
<p>图里是四人桌，越往后越大。六张起，张数越多越大，最多十张，四王最大。六人桌最多能凑十五张，王炸要集齐三张大王和三张小王。</p></div>
<ol>${BOMBS.map(([name, cards]) => `<li>${row(cards, name)}<b class="d">${name}</b></li>`).join('')}</ol>
<p class="wild">${card('2h*')}<span>打几，红桃几就是<strong>逢人配</strong>，可以当作除王以外的任何一张牌。</span></p>
</section>

<section class="devices">
<div class="say"><h2>手机横过来，就是牌桌</h2><p>电脑、平板、手机，大小都合适。手机竖着拿也行，桌子自己会躺下来。</p></div>
<div class="stand">
<span class="device mac">${picture('mac', '在电脑上：打开游戏看到的第一眼', [2880, 1800], '(min-width: 1240px) 860px, 75vw')}</span>
<span class="device pad">${picture('pad', '在平板上：炸弹落桌', [2360, 1640], '(min-width: 1240px) 440px, 40vw')}</span>
<span class="device phone">${picture('phone', '在手机上：轮到你出牌', [2532, 1170], '(min-width: 1240px) 420px, 46vw')}</span>
</div>
</section>

<section class="take" id="take"><h2>带走一份</h2>
${links.preview ? `<p class="editions"><span>六人桌用<a href="./play/">网页版</a>或 </span><a href="${links.preview}">v1.1.0 预发布版</a><span>。下方的 v1.0.0 稳定版只支持四人桌。</span></p>` : ''}
<div class="list">
<div><h3>放到主屏幕</h3><p>打开<a href="./play/">网页版</a>，在浏览器的菜单里选“添加到主屏幕”或“安装”。等它把东西取全（大约 ${game}），没有网也能打。从主屏幕头一回打开，也要连着网。</p></div>
<div><h3>一个文件</h3><p>一个网页文件，双击就能离线玩。内含四个场景，应用版还有“车上”和“围炉”。</p>${links.html ? `<p><a href="${links.html}">下载 HTML 发布版</a></p>` : ''}<p><a href="./guandan.html" download="guandan.html">网站同步版，${single}</a> · <a href="./guandan.html.sha256" download>SHA-256</a></p></div>
${links.mac || links.appstore ? `<div><h3>Mac</h3><p>支持 Apple 芯片和 Intel 芯片，需 macOS 13.3 或更新版本。同一 Wi-Fi 下，没有外网也能开房间。</p><p>${[links.mac && `<a href="${links.mac}">下载已公证的 DMG</a>`, links.appstore && `<a href="${links.appstore}">App Store</a>`].filter(Boolean).join('　')}</p></div>` : ''}
${links.windows ? `<div><h3>Windows</h3><p>适用于 Windows 10 和 11 的 64 位电脑（x64）。完整解压后打开 Guandan.exe。需要 WebView2 和 .NET Framework 4.8，程序未签名。</p><p><a href="${links.windows}">下载 Windows ZIP</a></p></div>` : ''}
${links.android ? `<div><h3>Android</h3><p>适用于 Android 8.0 或更新版本的手机和平板。请保持系统 WebView 为最新版本。</p><p><a href="${links.android}">下载已签名的 APK</a></p></div>` : ''}
<div><h3>隐私</h3><p>没有账号，没有广告，没有统计，也没有金币。牌局和设置存在你自己的设备上。<a href="./privacy/">隐私说明</a></p>${links.releases ? `<p><a href="${links.releases}">版本说明与 SHA-256 校验值</a></p>` : ''}</div>
</div></section>

<section class="last"><img src="./eggs/gold.webp" width="256" height="256" alt="" loading="lazy">${play('./')}</section>
</main>
<script>${SCRIPT}</script>`;
