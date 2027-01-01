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
  '一共打了 {n} 副': { one: 'After {n} round', other: 'After {n} rounds' }, '双下，': 'First and second! ', '级数不变': 'Same level', '升 {n} 级': { one: 'Up {n} level', other: 'Up {n} levels' },
  '我们三次没过 A，退回 {rank}': 'Three misses at the ace: we drop to {rank}', '他们三次没过 A，退回 {rank}': 'Three misses at the ace: they drop to {rank}',
  '等 {names}': 'Waiting for {names}', '发牌了': 'Dealing…', '看结果': 'Show the result', '看剩下的牌': 'See the cards left', '再来一场': 'Play again', '下一副': 'Next round',

  // ---- at home ----
  '接着上回打': 'Continue', '和机器人打': 'Play the robots', '开房间，和朋友打': 'Play with friends', '挑对手，改规矩': 'Opponents and rules',
  '换一枚蛋': 'Another egg', '怎么称呼你': 'Your name', '你的名字': 'Your name',
  '机器人的本事没取到，先由简单的机器人陪你打': 'The clever robots couldn’t be loaded. Simple ones will play for now', '机器人在路上 {n}%': 'Robots on their way, {n}%',
  '朋友开好了房间，就等你': 'Your friend’s table is ready and waiting', '进房间': 'Join',
  '没打开。这个浏览器可能太旧了，换个新一点的再试。': 'That didn’t open. This browser may be too old. Please try a newer one.',

  // ---- the room ----
  '房间开着': 'Room is open', '摆桌子': 'Your table', '等开局': 'Waiting to start', '座位': 'Seats', '关掉房间': 'Close room', '开房间': 'Open a room',
  '我们一队': 'on our team', '对家一队': 'on their team', '换座位': 'change seats', '坐这里': 'Sit here', '换到哪里？': 'Move where?', '换到这里': 'Move here', '请离座': 'Ask to leave',
  '{name}打得多好': 'How good is {name}?', '本事': 'Skill', '机器人都用{level}': 'Make every robot {level}', '{name}的本事：{level}，点一下换': '{name} plays as {level}. Tap to change',
  '朋友就在旁边？开个房间，他们用手机浏览器就能进来，不用装东西。': 'Friends around? Open a room and they join in their phone’s browser. Nothing to install.',
  '点两个座位可以对调。在 Mac 或 iPhone 上装了掼蛋，就能开房间请朋友一起打。': 'Tap two seats to swap them. With the Guandan app on a Mac or iPhone you can open a room for friends.',
  '等人到齐，开房间的朋友就开局。空着的位子由机器人来坐。': 'Your friend starts once everyone is here. Robots take the empty seats.',
  '{n} 个人，开打': { one: '{n} player, deal', other: '{n} players, deal' }, '开打': 'Deal',
  '房间没开成。看看有没有连上 Wi-Fi，系统设置里有没有允许“掼蛋”使用本地网络。': 'The room didn’t open. Check that you’re on Wi-Fi, and that Guandan may use the local network in the system settings.',
  '请朋友进来': 'Invite friends', '进房间的二维码': 'QR code to join the room',
  '没有连上网络。先连 Wi-Fi，或者打开个人热点。': 'No network. Connect to Wi-Fi, or turn on a personal hotspot.',
  '连同一个 Wi-Fi，用相机扫一扫，在浏览器里就能进来。': 'On the same Wi-Fi, scan this with the camera and join in the browser.',
  '点一下复制': 'Tap to copy', '复制好了': 'Copied', '扫了进不来？换个地址': 'Can’t get in? Try another address',
  '正在进房间': 'Joining', '第一次会慢一点。': 'The first time takes a little longer.', '线断了': 'Connection lost', '正在重新连。你的牌先由机器人照看。': 'Reconnecting. A robot is minding your cards.',
  '坐满了': 'The table is full', '四个位子都有人了。': 'All four seats are taken.', '版本对不上': 'Versions don’t match', '刷新一下这个页面再进来。': 'Reload this page and join again.',
  '房间关了': 'The room is closed', '想再打，请朋友重新开一个。': 'To play on, ask your friend to open another.', '知道了': 'OK', '不等了': 'Leave',
  '掉线了': 'Offline', '{name}掉线了，换机器人来': 'Replace {name} (offline)',

  // ---- the rules ----
  '规矩': 'House rules', '规矩和时限': 'Rules and timer', '这场已经开打，规矩下一场再改。': 'The match has begun. Rules can change before the next one.',
  '打 A 不过': 'Stuck at the ace', '三次退回 2': '3 misses, back to 2', '三次退回 K': '3 misses, back to K', '一直打 A': 'Stay on A',
  '三次怎么算': 'The 3 misses', '累计': 'In total', '连续': 'In a row', '报牌': 'Card count shown', '一直看得到': 'Always',
  '双下': '1st and 2nd win', '级牌还贡': 'Give back level cards', '可以': 'Yes', '不可以': 'No', '每手时限': 'Time per turn', '不限': 'None', '{n} 秒': '{n} s',
  '三次不过 A 退回 2': 'Three misses at the ace: back to 2', '三次不过 A 退回 K': 'Three misses at the ace: back to K', '（连续算）': ' (in a row)',
  '剩 {n} 张报牌': 'Count shown from {n} cards', '张数一直看得到': 'Card count always shown', '双下升 4 级': '1st and 2nd: up 4 levels', '级牌可以还贡': 'Level cards may be given back',
  '每手 {n} 秒': '{n} seconds a turn', '不限时': 'No timer',

  // ---- settings ----
  '设置': 'Settings', '关闭': 'Close', '离开': 'Leave', '离开，下回接着打': 'Save and leave', '不打了，回去换座位': 'Back to the seats',
  '地方': 'Place', '院子': 'Courtyard', '灯下': 'Lamplight', '团圆': 'Reunion', '湖边': 'Lakeside',
  '声音': 'Sound', '关': 'Off', '开': 'On', '轻': 'Low', '正常': 'Normal', '说话': 'Voices', '不说': 'Off', '少说点': 'Few', '有说有笑': 'Chatty', '琴声': 'Music',
  '机器人出牌': 'Robot speed', '慢': 'Slow', '快': 'Fast', '要不起时': 'Nothing to play', '自己点': 'Ask me', '自动不出': 'Auto-pass',
  '手牌': 'Card size', '大一些': 'Larger', '画面': 'Table', '实景': 'Real', '简洁': 'Simple', '语言': 'Language',
  '有新版本，换上': 'Update to the new version', '没有账号，没有广告，什么都不收集。': 'No account, no ads, nothing collected.',
  '键盘：按点数选牌，或用方向键和空格，回车出牌，P 不出，H 提示。': 'Keyboard: a rank picks cards, or arrows and Space. Enter plays, P passes, H hints.',

  // ---- practising ----
  '练牌': 'Practice', '回看打过的牌': 'Look back', '一手一手看回去，从哪一手都能接着打。': 'Go through a round move by move, and play on from any of them.',
  '还没有。自己和机器人打完一副，就会记在这里。': 'Nothing yet. Rounds you finish alone with robots are kept here.',
  '残局': 'Endgames', '四家的牌都摊开，只有一手走得通。另外三家不会出错。': 'All hands lie open, and only one play works. The other three make no mistakes.',
  '先试试手': 'Warming up', '要想两步': 'Think ahead', '得算清楚': 'Work it out',
  '他们升 {n} 级': 'they go up {n}', '你{mine}，对家{partner}': 'You {mine}, partner {partner}', '{mine}，对家{partner}': '{mine}, partner {partner}',
  '{n} 处可以更好': { one: '{n} play could be better', other: '{n} plays could be better' }, '没有明显的失误': 'no clear mistakes',
  '退一手': 'Take back', '回到牌局': 'Back to the match', '回去接着看': 'Back to the look-back',
  '这时各家的牌': 'All hands at this moment', '亮出各家的牌': 'Show all hands', '{n} 张': { one: '{n} card', other: '{n} cards' }, '出完了': 'Out',
  '高手没请到，只能看看打过的牌': 'The expert could not be loaded, so there are only the plays', '高手还在看': 'The expert is still looking',
  '这一副有 {n} 处可以更好': { one: '{n} play could have been better', other: '{n} plays could have been better' }, '这一副没有明显的失误': 'No clear mistakes this round',
  '高手也这么出': 'The expert plays the same', '两手差不多': 'About as good', '平均少拿 {n} 级': 'Costs {n} levels on average',
  '回看': 'Look back', '上一手': 'Previous play', '下一手': 'Next play', '你的每一手': 'Each of your plays', '结果': 'Result', '第 {n} 手': 'Play {n}', '看第一处': 'Show the first',
  '从这里打': 'Play from here', '再打一遍': 'Play it again', '从这一手接着打': 'From this play on', '前面照旧，后面另走一条路': 'The same up to here, then another way',
  '从头再打': 'From the deal', '一样的牌，四家都从头来': 'The same cards, everybody starts over',
  '拿下家的牌': 'Take the next player’s cards', '拿对家的牌': 'Take your partner’s cards', '拿上家的牌': 'Take the previous player’s cards', '你坐{name}的位子，换它拿你的牌': '{name} gets yours',
  '试过：': 'Tried: ', '拿{who}的牌': 'With the cards of {who},', '自己': 'yourself', '下家': 'the next player', '对家': 'your partner', '上家': 'the previous player',
  '试打，不算数': 'Just trying', '试打，不算数。别家的牌另发过': 'Just trying. The other hands were dealt anew',
  '这样能赢': 'That wins', '这样也没赢': 'That does not win either', '这回更好': 'Better this time', '这回差一些': 'Not as good', '和那回一样': 'The same as before', '再来一遍': 'Once more',
  '回看这一遍': 'Look back at this', '这回': 'Now', '那回': 'Before', '那回这手牌': 'These cards before',
  '回看这一副': 'Look back at this round', '停一下，回看这一副': 'Pause and look back',
  '你和对家包下头游、二游': 'Finish 1st and 2nd', '头游归我们': '1st place for our side', '打 {rank}': 'level {rank}',
  '建议不出': 'Better to pass', '解开了': 'Solved', '{n} 题一次就解开': '{n} at the first go', '没走通': 'That does not work', '下一题': 'Next one', '都解开了': 'All solved', '回到走错的那手': 'Back to where it went wrong', '从头再来': 'From the start', '换一题': 'Another one', '不练了': 'Done',
  '第 {n} 手出{move}，就走不通了': 'Your play {n}, {move}, was where it was lost',
  '这一圈已经是对家最大': 'Your partner was already winning this trick', '你用了一个炸弹，它没有用': 'You spent a bomb, the expert did not', '你这一手拆了一个炸弹': 'Your play broke up a bomb', '你多用了一张逢人配': 'You spent one more wild card',
  '出完理一理，你还剩 {a} 手，它还剩 {b} 手': 'Sorted afterwards, you have {a} plays left, the expert {b}', '同样是{kind}，它出得更小': 'The same kind, {kind}, but a lower one', '外面没有比它更大的{kind}了': 'Nothing higher is out there: {kind}', '{name}这时只剩 {n} 张': 'only {n} left: {name}', '；': '; ',
};
