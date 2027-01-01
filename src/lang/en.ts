// English. The words of the game are those of docs/languages.md.
import type { Words } from './index';

export const en: Words = {
  // ---- cards and combinations ----
  '黑桃': 'spades', '红桃': 'hearts', '梅花': 'clubs', '方块': 'diamonds',
  '{suit}{rank}': '{rank} of {suit}',
  '小王': 'Small Joker', '大王': 'Big Joker', '小王|牌角': 'Joker', '大王|牌角': 'Joker', '小|王': 'Sm', '大|王': 'Big', '配': 'W',
  '不出': 'Pass', '单张': 'Single', '对子': 'Pair', '三张': 'Triple', '三带二': 'Full House', '顺子': 'Straight', '三连对': 'Tube', '钢板': 'Plate', '炸弹': 'Bomb',
  '同花顺': 'Straight Flush', '四大天王': 'Joker Bomb', '还贡': 'Give back',
  '四张炸': '4-Card Bomb', '五张炸': '5-Card Bomb', '六张炸': '6-Card Bomb', '七张炸': '7-Card Bomb', '八张炸': '8-Card Bomb', '九张炸': '9-Card Bomb', '十张炸': '10-Card Bomb',
  '{name} {from} 到 {to}': '{name} {from} to {to}',
  '{name} {rank}': '{name}, {rank}s',

  // ---- carved on the wooden discs ----
  '出|木饼': 'PLAY', '过|木饼': 'PASS', '帮|木饼': 'HINT', '理|木饼': 'SORT', '组|木饼': 'GROUP', '拆|木饼': 'SPLIT', '聊|木饼': 'CHAT', '开|木饼': 'DEAL', '续|木饼': 'NEXT', '再|木饼': 'AGAIN',

  // ---- who plays ----
  '掼蛋': 'Guandan',
  '老秦': 'Old Qin', '三姐': 'Sister San', '豆豆': 'Doudou', '小满': 'Manman', '小周': 'Little Zhou', '大刘': 'Big Liu', '九爷': 'Grandpa Jiu', '梅姨': 'Auntie Mei',
  '我': 'Me', '你': 'You', '房主': 'Host', '牌友': 'Friend', '{name}（你）': '{name} (you)',
  '我们': 'Us', '他们': 'Them', '你的队友': 'Your partner', '对手': 'Opponent', '机器人': 'Robot',
  '入门': 'Beginner', '新手': 'Novice', '常客': 'Regular', '熟手': 'Skilled', '老手': 'Veteran', '高手': 'Expert', '大师': 'Master',
  '刚学会，常看漏，炸弹捏不住': 'Just learned. Misses plays, wastes bombs',
  '会理牌，不记牌，有时看走眼': 'Sorts a hand well, counts nothing',
  '记得最近两圈，偶尔出错一手': 'Remembers two tricks, slips now and then',
  '出牌稳，只记得最近两圈和大牌': 'Steady. Remembers two tricks and the big cards',
  '记得最近八圈，再往前只记大牌': 'Remembers eight tricks, and all the big cards',
  '打过的每张牌都记得': 'Remembers every card played',
  '都记得，还会往后算': 'Remembers everything, and thinks ahead',

  // ---- at the table ----
  '头游': '1st', '二游': '2nd', '三游': '3rd', '末游': 'Last',
  '打|级': 'Level', '打 {level}，我们 {us}，他们 {them}': 'Playing level {level}. We are on {us}, they are on {them}',
  'A 失 {n}': 'A missed ×{n}', '打 A 没过的次数': 'Failed tries at the ace',
  '剩 {n} 张': { one: '{n} card left', other: '{n} cards left' }, '张|报牌': 'left', '还不用报牌': 'Number of cards not shown yet',
  '外面还有的牌': 'Cards still out', '你的牌': 'Your cards',
  '抗贡': 'No tribute!', '两张大王在手，这副不进贡': 'Both Big Jokers in hand, so nothing is paid',
  '你进贡 {card}': 'You pay the {card}', '你还 {card}': 'You give back the {card}', '{name}进贡 {card}': '{name} pays the {card}', '{name}还 {card}': '{name} gives back the {card}',
  '还一张给{name}': 'Give a card back to {name}',
  '，': ', ', '。': '. ', '、': ', ',
  '你先出': 'You lead', '你接风': 'The lead is yours', '{name}接风': '{name} takes the lead',
  '要不起': 'Can’t beat it', '不要': 'Pass', '提示': 'Hint', '出牌': 'Play', '算了': 'Never mind', '自己来': 'I’ll play',
  '没有牌压得过': 'Nothing beats that', '压不过上家': 'That doesn’t beat it', '这几张凑不成牌型': 'That’s not a combination', '这张不能还': 'You can’t give that one back', '这样不能出': 'You can’t play that',
  '建议不出，再点一次看能出什么': 'Better to pass. Tap again to see what you could play',
  '你出完了，看他们打': 'You’re out! Watch them finish',
  '换一种理牌': 'Sort another way', '按牌型理': 'By combination', '按点数理': 'By rank', '成组': 'Group', '拆开': 'Ungroup',
  '看出过的牌': 'Tricks so far', '记牌器': 'Card counter', '说句话': 'Say something', '托管': 'Autoplay', '菜单': 'Menu',
  '第 {n} 轮': 'Trick {n}', '上一轮': 'Previous', '下一轮': 'Next',

  // ---- what is said, short enough for two columns ----
  '来来来，坐下打一局': 'Sit down, let’s play!', '快点呀，茶都凉了': 'The tea’s getting cold!', '这牌打得漂亮！': 'Beautifully played!', '你先走，我来挡着': 'Go on, I’ll cover you',
  '这把可就靠你了': 'It’s all up to you', '哎，别拆我的台呀': 'Whose side are you on?', '手气真好呀': 'What luck you have!', '哎呀，出错了！': 'Oops, wrong card!',
  '等我想想': 'Let me think…', '炸得好！': 'Nice bomb!', '再来一局，不许走': 'One more, nobody leaves!', '承让，承让': 'You were too kind',

  // ---- a round is over ----
  '过 A，我们赢了': 'Past the ace. We win!', '他们过了 A': 'They got past the ace', '这一副我们赢': 'We win this round', '这一副他们赢': 'They win this round',
  '一共打了 {n} 副': { one: 'After {n} round', other: 'After {n} rounds' }, '双下，': '1-2 win! ', '级数不变': 'Same level', '升 {n} 级': { one: 'Up {n} level', other: 'Up {n} levels' },
  '我们三次没过 A，退回 {rank}': 'Three misses at the ace: we drop to {rank}', '他们三次没过 A，退回 {rank}': 'Three misses at the ace: they drop to {rank}',
  '等 {names}': 'Waiting for {names}', '发牌了': 'Dealing…', '看结果': 'Show the result', '看剩下的牌': 'See the cards left', '再来一场': 'Play again', '下一副': 'Next round',

  // ---- at home ----
  '接着上回打': 'Continue', '和机器人打': 'Play the robots', '开房间，和朋友打': 'Play with friends', '挑对手，改规矩': 'Opponents and rules',
  '机器人的本事没取到，先由简单的机器人陪你打': 'The clever robots couldn’t be loaded. Simple ones will play for now', '机器人在路上 {n}%': 'Robots on their way, {n}%',
  '朋友开好了房间，就等你': 'Your friend’s table is ready and waiting', '进房间': 'Join',
  '没打开。这个浏览器可能太旧了，换个新一点的再试。': 'That didn’t open. This browser may be too old. Please try a newer one.',

  // ---- the room ----
  '房间开着': 'Room is open', '摆桌子': 'Table', '等开局': 'Waiting to start', '座位': 'Seats', '关掉房间': 'Close room', '开房间': 'Open a room',
  '我们一队': 'on our team', '对家一队': 'on their team', '换座位': 'change seats', '坐这里': 'Sit here', '换到哪里？': 'Move where?', '换到这里': 'Move here', '请离座': 'Ask to leave',
  '{name}打得多好': 'How good is {name}?', '本事': 'Skill', '机器人都用{level}': 'Make every robot {level}', '{name}的本事：{level}，点一下换': '{name} plays as {level}. Tap to change',
  '开个房间，朋友用浏览器就能进来，不用装东西。': 'Open a room and friends join in their browser. Nothing to install.',
  '点自己的蛋换样子，点两个座位可以对调。在 Mac 或 iPhone 上装了掼蛋，就能开房间请朋友一起打。': 'Tap your own egg to change its look, or two seats to swap them. With the Guandan app on a Mac or iPhone you can open a room for friends.',
  '怎么称呼你': 'Your name', '你的名字': 'Your name',
  '换个样子': 'Change your look',
  '样子': 'Looks',
  '换': 'Edit',
  '就它了': 'That’s me',
  '茶叶蛋': 'Tea egg',
  '咸鸭蛋': 'Salted egg',
  '鹌鹑蛋': 'Quail egg',
  '红蛋': 'Red egg',
  '白煮蛋': 'Boiled egg',
  '土鸡蛋': 'Farm egg',
  '松花蛋': 'Century egg',
  '青花蛋': 'Porcelain egg',
  '等人到齐，开房间的朋友就开局。空着的位子由机器人来坐。': 'Your friend starts once everyone is here. Robots take the empty seats.',
  '{n} 个人，开打': { one: '{n} player, deal', other: '{n} players, deal' }, '开打': 'Deal',
  '房间没开成。看看有没有连上 Wi-Fi，系统设置里有没有允许“掼蛋”使用本地网络。': 'The room didn’t open. Check that you’re on Wi-Fi, and that Guandan may use the local network in the system settings.',
  '房间没开成。过一会儿再试。': 'The room didn’t open. Try again in a moment.',
  '网上': 'Online', '同一个 Wi-Fi': 'Same Wi-Fi', '朋友在别处？开个网上的链接': 'Friends elsewhere? Get a link for the web',
  '扫一扫，或者把链接发给朋友，点开就能进来。这一页要开着。': 'Scan this, or send the link: one tap and they’re in. Keep this page open.',
  '正在开门，稍等一下。': 'Opening the door, one moment.', '连不上网，还在试。朋友现在进不来。': 'No connection yet, still trying. Friends can’t get in right now.',
  '发给朋友': 'Send to a friend', '复制链接': 'Copy link', '来打掼蛋，三缺一。': 'We’re one player short. Come and play Guandan!',
  '朋友的设备要在同一个 Tailscale 网络里。': 'Your friend’s device has to be in the same Tailscale network.',
  '还没连上网，正在再试。': 'No connection yet. Trying again.', '房主还没应声。请他回到牌桌那一页，你在这儿等着就行。': 'The host hasn’t answered yet. Ask them to go back to the table’s page, and just wait here.',
  '关话筒': 'Mute microphone', '开话筒，和朋友说话': 'Turn on microphone and talk', '听{name}说话': 'Hear {name}', '不听{name}说话': 'Mute {name}',
  '没有用话筒的权限。在浏览器或系统的设置里允许，再点一次。': 'No access to the microphone. Allow it in the browser or system settings, then tap again.',
  '没找到话筒，或者别的程序占着它。': 'No microphone found, or another app is using it.',
  '还没和朋友直接连上，话传不过去。牌照常打。': 'No direct connection to your friends yet, so voices can’t get through. The game goes on.',
  '先自己玩': 'Play alone for now',
  '请朋友进来': 'Invite friends', '进房间的二维码': 'QR code to join the room',
  '没有连上网络。先连 Wi-Fi，或者打开个人热点。': 'No network. Connect to Wi-Fi, or turn on a personal hotspot.',
  '连同一个 Wi-Fi，用相机扫一扫，在浏览器里就能进来。': 'On the same Wi-Fi, scan this with the camera and join in the browser.',
  '点一下复制': 'Tap to copy', '复制好了': 'Copied', '扫了进不来？换个地址': 'Can’t get in? Try another address',
  '正在进房间': 'Joining', '第一次会慢一点。': 'The first time takes a little longer.', '线断了': 'Connection lost', '正在重新连。你的牌先由机器人照看。': 'Reconnecting. A robot is minding your cards.',
  '坐满了': 'The table is full', '四个位子都有人了。': 'All four seats are taken.', '版本对不上': 'Versions don’t match', '刷新一下这个页面再进来。': 'Reload this page and join again.',
  '房间关了': 'The room is closed', '想再打，请朋友重新开一个。': 'To play on, ask your friend to open another.', '知道了': 'OK', '不等了': 'Leave',
  '掉线了': 'Offline', '{name}掉线了，换机器人来': 'Replace {name} (offline)',

  // ---- the rules ----
 
  '打 A 不过': '3 misses', '三次退回 2': 'Back to 2', '三次退回 K': 'Back to K', '一直打 A': 'Stay on A',
  '三次怎么算': 'Misses count', '累计': 'In total', '连续': 'In a row', '报牌': 'Count shown', '剩 {n} 张|规矩': '{n} cards', '一直看得到': 'Always',
  '双下': '1-2 win', '级牌还贡': 'Give back level cards', '可以': 'Yes', '不可以': 'No', '每手时限': 'Turn timer', '不限': 'Off', '{n} 秒': '{n} s',
  '三次不过 A 退回 2': 'Three misses at the ace: back to 2', '三次不过 A 退回 K': 'Three misses at the ace: back to K', '（连续算）': ' (in a row)',
  '剩 {n} 张报牌': 'Count shown from {n} cards', '张数一直看得到': 'Card count always shown', '双下升 4 级': 'Up 4 levels for a 1-2 win', '级牌可以还贡': 'Level cards may be given back',
  '每手 {n} 秒': '{n} seconds a turn', '不限时': 'No timer',

  // ---- settings ----
  '设置': 'Settings', '关闭': 'Close', '离开': 'Leave', '离开，下回接着打': 'Save and leave', '不打了，回去换座位': 'Back to the seats',
  '地方': 'Place', '车上': 'Train',
  '正在过去': 'On the way', '“{name}”还没下载过，连上网再去。': '“{name}” has not been downloaded yet. Go there when you are online.',
  '大小王': 'Jokers', '院子': 'Courtyard', '灯下': 'Lamplight', '团圆': 'Reunion', '湖边': 'Lakeside',
  '声音': 'Sound', '关': 'Off', '开': 'On', '轻': 'Low', '正常': 'Normal', '说话': 'Voices', '不说': 'Off', '少说点': 'Few', '有说有笑': 'Chatty', '周围的声音': 'Surroundings', '琴声': 'Music',
  '机器人出牌': 'Robot speed', '慢': 'Slow', '快': 'Fast', '要不起时': 'Nothing to play', '自己点': 'Ask me', '自动不出': 'Auto-pass',
  '手牌': 'Card size', '大一些': 'Larger', '画面': 'Table', '实景': 'Real', '简洁': 'Simple', '语言': 'Language',
  '有新版本，换上': 'Update to the new version', '没有账号，没有广告，什么都不收集。': 'No account, no ads, nothing collected.',
  '键盘：按点数选牌，或用方向键和空格，回车出牌，P 不出，H 提示。': 'Keyboard: a rank picks cards, or arrows and Space. Enter plays, P passes, H hints.',

  // ---- looking back, and typing ----
  '出过的牌': 'Played cards', '随时能翻看': 'All', '只看上一轮': 'Last trick', '不能看': 'None', '出过的牌只能看上一轮': 'Only the last trick can be reviewed', '出过的牌不能翻看': 'Played cards cannot be reviewed',
  '打字聊天': 'Typed chat', '不打字聊天': 'No typed chat', '写一句…': 'Write something…', '房主关掉了打字': 'The host has turned typing off', '刚才说的': 'Recent', '表情和短句': 'Quick chat',
  '屏蔽': 'Mute', '已屏蔽': 'Muted', '还没有人说话': 'Nobody has said anything yet', '写给大家': 'Message to everyone', '写给大家，最多 {n} 个字': 'To everyone, up to {n} characters',
  '发送': 'Send', '不写了': 'Stop writing', '说得太快了，歇一下': 'Too fast. Take a breath', '轮到你出牌了': 'Your turn to play',

  // ---- one's own settings and those of the table ----
  '只管自己': 'Just me', '只改这台设备': 'On this device only', '全桌一样': 'Whole table', '下一桌照这样打': 'For your next table', '你来定，四家都一样': 'You decide for everyone', '房主定的，四家都一样': 'Set by the host for everyone',
  '这场已经开打，只有时限和打字还能改，别的下一场再改。': 'The match has begun. Only the timer and typed chat can still change.', '这场已经开打。': 'The match has begun.',
  '打牌': 'Play', '理牌': 'Sort', '从大到小': 'High first', '从小到大': 'Low first', '按牌型': 'By type', '拆炸弹': 'Breaking a bomb', '直接出': 'Just play', '先问一声': 'Ask me', '这样就拆了炸弹': 'This breaks a bomb',
  '音量': 'Volume', '牌面': 'Cards', '花色': 'Suits', '两种颜色': '2 colors', '四种颜色': '4 colors', '画面和语言': 'Table and language',
  '成套的规矩': 'Sets of rules', '通用': 'Usual', '比赛': 'Tournament', '短场': 'Short', '打到过 A': 'Past the ace', '8 副，限时，不能翻牌': '8 rounds, timed', '4 副分胜负': '4 rounds',
  '一场打多长': 'Length', '{n} 副': { one: '{n} round', other: '{n} rounds' }, '打 {n} 副': { one: '{n} round', other: '{n} rounds' }, '洗牌': 'Shuffle', '洗匀': 'Full', '不洗牌，炸弹多': 'Light, more bombs', '不洗牌': 'Light shuffle', '进贡': 'Tribute', '要': 'Yes', '不要|进贡': 'No', '不进贡': 'No tribute',
  '更多规矩': 'More rules', '收起': 'Fewer rules', '怎么算过 A': 'Past the ace', '队友不是末游': 'Partner not last', '必须双上': '1-2 win only', '双上才过 A': 'Ace needs a 1-2 win',
  '打满了，我们赢了': 'All rounds played. We win!', '打满了，他们赢了': 'All rounds played. They win', '加赛的头游定胜负，': 'Decided in the extra round. ', '级数高的赢，': 'The higher level wins. ', '级数一样，加赛一副': 'Levels are equal: one extra round', '加赛': 'Extra round', '第 {n}/{all} 副': 'Round {n} of {all}',
};
