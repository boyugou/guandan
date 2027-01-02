//! Players for six people, without a network: the one of four people knows only four seats and two decks.
//!
//! A hand is worth what it takes to be rid of it (`plan`). A move is good if it makes that less, wins the trick when
//! the lead is worth something, and serves the team: who of the partners and opponents is about to go out counts as
//! much as one's own cards. The best level also deals the unseen cards many times and plays each deal to the end by
//! simple rules (`Playout`). Like the others, all see what a person in their seat sees and nothing else.

use crate::cards::*;
use crate::clock::now_ms;
use crate::fastnet::FastNet;
use crate::game::*;
use crate::moves::*;

// ---- what a hand is worth ----

/// A combination as far as the play goes: its cards do not matter any more.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Group {
    pub kind: Kind,
    pub key: u8,
    pub n: u8,
}
impl Group {
    const NONE: Group = Group { kind: Kind::Pass, key: 0, n: 0 };
    fn is_bomb(self) -> bool {
        matches!(self.kind, Kind::Bomb | Kind::StraightFlush | Kind::JokerBomb)
    }
    fn power(self) -> i32 {
        let class = match self.kind {
            Kind::Bomb if self.n <= 5 => self.n as i32 - 4,
            Kind::Bomb => self.n as i32 - 3,
            Kind::StraightFlush => 2,
            _ => 20,
        };
        class * 32 + self.key as i32
    }
    fn beats(self, on: Group) -> bool {
        match (self.is_bomb(), on.is_bomb()) {
            (true, true) => self.power() > on.power(),
            (true, false) => true,
            (false, true) => false,
            _ => self.kind == on.kind && self.key > on.key,
        }
    }
    fn of(m: &Move) -> Group {
        Group { kind: m.kind, key: m.key, n: m.cards.len() as u8 }
    }
}

/// The numbers by which a hand and a move are weighed: see `NUMBERS`.
pub type Numbers = [f64; 32];
/// What each is, in the order of the array.
pub const NAMES: [&str; 32] = [
    "single", "single low", "single high", "pair", "pair low", "pair high", "triple", "triple low", "full house", "full house low", "straight", "tube", "plate",
    "flush", "four", "five", "six", "more", "jokers", "wild spent",
    "lead", "lead late", "stop", "stop small", "give away", "trust", "trust sure", "trust near", "trust lead", "bomb", "bomb led", "held",
];
pub const NUMBERS: Numbers = [
    52.0, 5.0, 18.0, 62.0, 4.0, 30.0, 62.0, 2.0, 74.0, 2.0, 80.0, 76.0, 72.0,
    -95.0, -45.0, -75.0, -100.0, -12.0, -170.0, 45.0,
    20.0, 1.5, 90.0, 27.0, 90.0, 35.0, 91.0, 84.0, 1.0, 0.0, 60.0, 1.0,
];

/// How many turns each combination costs, a hundred to a turn or less. Bombs give turns back.
#[derive(Clone)]
pub struct Costs {
    plain: [[i32; 16]; 8],
    bombs: [i32; 16],
    flush: i32,
    jokers: i32,
    wild: i32,
}
impl Costs {
    pub fn new(x: &Numbers) -> Costs {
        let mut plain = [[0; 16]; 8];
        for key in 0..16 {
            let low = (12 - key.min(12)) as f64;
            let high = (key as f64 - 12.0).max(0.0);
            let all = [
                0.0,
                x[0] + low * x[1] - high * x[2],
                x[3] + low * x[4] - high.min(1.0) * x[5],
                x[6] + low * x[7],
                x[8] + low * x[9],
                x[10],
                x[11],
                x[12],
            ];
            for (k, v) in all.into_iter().enumerate() {
                plain[k][key] = v as i32;
            }
        }
        let bombs = std::array::from_fn(|n| match n {
            0..=4 => x[14] as i32,
            5 => x[15] as i32,
            _ => (x[16] + x[17] * (n as f64 - 6.0)) as i32,
        });
        Costs { plain, bombs, flush: x[13] as i32, jokers: x[18] as i32, wild: x[19] as i32 }
    }
    #[inline]
    fn of(&self, g: Group) -> i32 {
        match g.kind {
            Kind::JokerBomb => self.jokers,
            Kind::StraightFlush => self.flush,
            Kind::Bomb => self.bombs[g.n as usize],
            k => self.plain[k as usize & 7][g.key as usize],
        }
    }
}

#[derive(Clone)]
pub struct Plan {
    pub cost: i32,
    pub groups: Vec<Group>,
}

/// The cards by rank, wild cards apart.
#[derive(Clone, Copy)]
struct Counts {
    of: [u8; 13],
    wild: u8,
    jokers: [u8; 2],
}

/// What is left when all sequences are taken out: every rank is one combination, three of a kind takes a low pair, and
/// each wild card goes where it does most.
fn rest(c: &Counts, level: u8, decks: u8, costs: &Costs, mut out: Option<&mut Vec<Group>>) -> i32 {
    let by_rank = |r: usize, n: u8| -> Group {
        let kind = match n {
            0 => return Group::NONE,
            1 => Kind::Single,
            2 => Kind::Pair,
            3 => Kind::Triple,
            _ => Kind::Bomb,
        };
        Group { kind, key: strength(r as u8, level), n }
    };
    let price = |g: Group| if g.n == 0 { 0 } else { costs.of(g) };
    let mut of = c.of;
    for _ in 0..c.wild {
        // alone it is a level card
        let alone = if of[level as usize] < 3 { 0 } else { 10 };
        let (mut best, mut to) = (i32::MAX, 13);
        for r in 0..13 {
            if of[r] == 0 && r != level as usize {
                continue;
            }
            let d = price(by_rank(r, of[r] + 1)) - price(by_rank(r, of[r])) + if r == level as usize { alone } else if of[r] < 3 { costs.wild } else { 0 };
            if d < best {
                (best, to) = (d, r);
            }
        }
        of[to] += 1;
    }
    let mut total = 0;
    let (mut pairs, mut triples) = ([Group::NONE; 15], [Group::NONE; 13]);
    let (mut np, mut nt) = (0, 0);
    // from low to high: the level stands above the ace
    for i in 0..13 {
        let r = if i == 12 { level as usize } else { i + (i >= level as usize) as usize };
        let g = by_rank(r, of[r]);
        match g.kind {
            Kind::Pass => {}
            Kind::Pair => (pairs[np], np) = (g, np + 1),
            Kind::Triple => (triples[nt], nt) = (g, nt + 1),
            _ => {
                total += costs.of(g);
                if let Some(o) = out.as_deref_mut() {
                    o.push(g);
                }
            }
        }
    }
    let [small, big] = c.jokers;
    if small == decks && big == decks {
        let g = Group { kind: Kind::JokerBomb, key: 0, n: 2 * decks };
        total += costs.of(g);
        if let Some(o) = out.as_deref_mut() {
            o.push(g);
        }
    } else {
        for (n, key) in [(small, 14), (big, 15)] {
            // three of them are a pair and a single one
            for g in [(n / 2, Kind::Pair, 2), (n % 2, Kind::Single, 1)].map(|(k, kind, n)| if k > 0 { Group { kind, key, n } } else { Group::NONE }) {
                if g.n > 0 {
                    total += costs.of(g);
                    if let Some(o) = out.as_deref_mut() {
                        o.push(g);
                    }
                }
            }
        }
    }
    let mut taken = 0;
    for &t in &triples[..nt] {
        let g = if taken < np && pairs[taken].key < 11 {
            taken += 1;
            Group { kind: Kind::FullHouse, key: t.key, n: 5 }
        } else {
            t
        };
        total += costs.of(g);
        if let Some(o) = out.as_deref_mut() {
            o.push(g);
        }
    }
    for &g in &pairs[taken..np] {
        total += costs.of(g);
        if let Some(o) = out.as_deref_mut() {
            o.push(g);
        }
    }
    total
}

/// A good way to play a hand, found quickly: whatever sequence helps most is taken out, again and again.
pub fn plan(hand: &Hand, level: u8, decks: u8, costs: &Costs) -> Plan {
    let wild = wild_type(level) as usize;
    let mut suits = [[0u8; 4]; 13];
    let mut c = Counts { of: [0; 13], wild: hand[wild], jokers: [hand[52], hand[53]] };
    for t in (0..52).filter(|&t| t != wild) {
        suits[t / 4][t % 4] = hand[t];
        c.of[t / 4] += hand[t];
    }
    let mut groups = Vec::with_capacity(14);
    let mut taken = 0;
    let mut now = rest(&c, level, decks, costs, None);
    // straight flushes first, while the suits are known
    loop {
        let mut best: Option<(i32, usize, u8, Counts)> = None;
        for s in 0..4 {
            for p in 0..10u8 {
                let lack = (0..5).filter(|&i| suits[seq_rank(p + i) as usize][s] == 0).count() as u8;
                if lack > c.wild.min(2) {
                    continue;
                }
                let mut d = c;
                for i in 0..5 {
                    let r = seq_rank(p + i) as usize;
                    d.of[r] -= (suits[r][s] > 0) as u8;
                }
                d.wild -= lack;
                let after = rest(&d, level, decks, costs, None) + costs.of(Group { kind: Kind::StraightFlush, key: p, n: 5 }) + 40 * lack.saturating_sub(1) as i32;
                if after < now && best.as_ref().map_or(true, |b| after < b.0) {
                    best = Some((after, s, p, d));
                }
            }
        }
        let Some((after, s, p, d)) = best else { break };
        for i in 0..5 {
            let r = seq_rank(p + i) as usize;
            suits[r][s] = suits[r][s].saturating_sub(1);
        }
        c = d;
        now = rest(&c, level, decks, costs, None);
        taken += after - now;
        groups.push(Group { kind: Kind::StraightFlush, key: p, n: 5 });
    }
    loop {
        let mut best: Option<(i32, Group, Counts)> = None;
        for (kind, width, each) in [(Kind::Straight, 5u8, 1u8), (Kind::Tube, 3, 2), (Kind::Plate, 2, 3)] {
            for p in 0..=14 - width {
                if (0..width).any(|i| c.of[seq_rank(p + i) as usize] < each) {
                    continue;
                }
                let mut d = c;
                (0..width).for_each(|i| d.of[seq_rank(p + i) as usize] -= each);
                let g = Group { kind, key: p, n: width * each };
                let after = rest(&d, level, decks, costs, None) + costs.of(g);
                if after < now && best.as_ref().map_or(true, |b| after < b.0) {
                    best = Some((after, g, d));
                }
            }
        }
        let Some((after, g, d)) = best else { break };
        taken += costs.of(g);
        now = after - costs.of(g);
        c = d;
        groups.push(g);
    }
    let cost = taken + rest(&c, level, decks, costs, Some(&mut groups));
    Plan { cost, groups }
}

// ---- the cards of the others ----

/// How many of each card are in none of the hands this seat knows.
fn unseen<const N: usize>(g: &Table<N>, me: u8) -> Hand {
    std::array::from_fn(|t| Table::<N>::DECKS.saturating_sub(g.hands[me as usize][t] + g.played.iter().map(|h| h[t]).sum::<u8>()))
}

/// The game as `me` knows it, with the other hands dealt anew: as many cards each, those one has seen them take in the
/// tribute and not play, and for who paid, nothing higher than what they paid.
pub fn deal_anew<const N: usize>(g: &Table<N>, me: u8, rng: &mut Rng) -> Table<N> {
    let mut pool = unseen(g, me);
    let mut hands = [[0u8; 54]; N];
    let mut want = [0u32; N];
    for p in (0..N).filter(|&p| p != me as usize) {
        want[p] = hand_count(&g.hands[p]);
    }
    hands[me as usize] = g.hands[me as usize];
    let mut most = [99u8; N];
    for t in &g.tribute {
        let (from, to, c) = (t.from as usize, t.to as usize, t.card as usize);
        if to != me as usize && g.played[to][c] == 0 && pool[c] > 0 && want[to] > 0 {
            hands[to][c] += 1;
            pool[c] -= 1;
            want[to] -= 1;
        }
        if !t.is_return {
            most[from] = strength(rank_of(t.card), g.level);
        }
    }
    let wild = wild_type(g.level);
    let mut cards: Vec<u8> = (0..54u8).flat_map(|c| std::iter::repeat(c).take(pool[c as usize] as usize)).collect();
    rng.shuffle(&mut cards);
    // what not everybody can have is dealt first
    let s = |c: u8| if c == wild { 0 } else { strength(rank_of(c), g.level) };
    let lowest = most.iter().copied().min().unwrap_or(99);
    cards.sort_by_key(|&c| s(c) <= lowest);
    for c in cards {
        let total: u32 = (0..N).map(|p| if s(c) <= most[p] { want[p] } else { 0 }).sum();
        let free = total == 0;
        let all: u32 = if free { want.iter().sum() } else { total };
        if all == 0 {
            break;
        }
        let mut at = rng.below(all as u64) as u32;
        for p in 0..N {
            let w = if free || s(c) <= most[p] { want[p] } else { 0 };
            if at < w {
                hands[p][c as usize] += 1;
                want[p] -= 1;
                break;
            }
            at -= w;
        }
    }
    let mut seen = g.clone();
    seen.hands = hands;
    seen.dealt = [[0; 54]; N];
    seen.rng = Rng::new(rng.next_u64());
    seen
}

// ---- by rules ----

/// How somebody plays.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Style {
    pub numbers: Numbers,
    /// How far the weighing of a move is off.
    pub vague: f64,
    /// How often a combination that is hard to see is missed.
    pub miss: f64,
    /// How often they look at how many cards the others have.
    pub watch: f64,
}

pub const CAREFUL: Style = Style { numbers: NUMBERS, vague: 0.0, miss: 0.0, watch: 1.0 };

struct Weigher<'a, const N: usize> {
    g: &'a Table<N>,
    me: usize,
    x: Numbers,
    costs: Costs,
    before: i32,
    /// Of each strength, how many cards nobody has shown yet.
    out: [u8; 16],
    left: [u8; N],
}

impl<'a, const N: usize> Weigher<'a, N> {
    fn new(g: &'a Table<N>, style: &Style) -> Self {
        let me = g.current as usize;
        let un = unseen(g, g.current);
        let mut out = [0u8; 16];
        for c in 0..54u8 {
            out[strength(rank_of(c), g.level) as usize] += un[c as usize];
        }
        let left = std::array::from_fn(|p| hand_count(&g.hands[p]) as u8);
        let costs = Costs::new(&style.numbers);
        Weigher { g, me, x: style.numbers, before: plan(&g.hands[me], g.level, Table::<N>::DECKS, &costs).cost, costs, out, left }
    }
    fn ours(&self, p: usize) -> bool {
        p % 2 == self.me % 2
    }
    /// How likely nobody of the others beats it, from what is still out.
    fn holds(&self, m: Group) -> f64 {
        let above = |n: u8| (m.key as usize + 1..16).map(|s| self.out[s] / n).map(|k| k as f64).sum::<f64>();
        let foes = (0..N).filter(|&p| !self.ours(p) && self.left[p] >= m.n.min(5)).count() as f64;
        let share = foes / 3.0 * self.x[31];
        match m.kind {
            Kind::Single => (-above(1) * 0.16 * share).exp(),
            Kind::Pair => (-above(2) * 0.17 * share).exp(),
            Kind::Triple => (-above(3) * 0.14 * share).exp(),
            Kind::FullHouse => (-above(3) * 0.12 * share).exp(),
            Kind::Straight | Kind::Tube | Kind::Plate => 0.45 + 0.05 * m.key as f64,
            Kind::Bomb => (0.55 + 0.11 * (m.n as f64 - 4.0) + 0.01 * m.key as f64).min(0.98),
            Kind::StraightFlush => 0.8,
            _ => 1.0,
        }
    }
    /// The higher the better, 100 to a turn. To pass is 0.
    fn weigh(&self, m: &Move) -> f64 {
        let (g, me) = (self.g, self.me);
        let [lead, late, stop, small, away, trust, sure, close, trust_lead, bomb, bomb_led, _] = self.x[20..].try_into().unwrap();
        let mut hand = g.hands[me];
        m.cards.iter().for_each(|&c| hand[c as usize] -= 1);
        let go = Group::of(m);
        let mine = self.left[me] - go.n;
        if mine == 0 {
            return 1e6;
        }
        let after = plan(&hand, g.level, Table::<N>::DECKS, &self.costs);
        let gain = (self.before - after.cost) as f64;
        let holds = self.holds(go);
        let turns = after.groups.iter().filter(|g| !g.is_bomb()).count() as f64;
        // the lead is worth more the sooner one is out
        let lead = lead * (1.0 + late / (turns + 0.5));
        let foes = (0..N).filter(|&p| !self.ours(p) && self.left[p] > 0);
        let near = |n: u8| ((9.0 - n as f64) / 8.0).clamp(0.0, 1.0);
        let mut v = gain + holds * lead;
        if g.is_leading() {
            for p in foes {
                // what they could go out with
                if self.left[p] == go.n || (self.left[p] < go.n && go.is_bomb()) {
                    v -= away * (1.0 - holds) * if go.n <= 2 { 1.0 } else { 0.5 };
                }
                // and what they cannot follow
                if self.left[p] < go.n && !go.is_bomb() {
                    v += small * near(self.left[p]);
                }
            }
            for p in (0..N).filter(|&p| self.ours(p) && p != me && self.left[p] > 0) {
                if self.left[p] == go.n && !go.is_bomb() && go.key < 10 {
                    v += trust;
                }
            }
            return if go.is_bomb() { v - bomb_led } else { v };
        }
        let on = Group::of(g.last_move.as_ref().unwrap());
        let owner = g.last_player as usize;
        if self.ours(owner) {
            // a partner has the trick: it is left to them, the more so the surer it is theirs and the nearer they are to the end
            let safe = self.holds(on);
            v -= trust + sure * safe + close * near(self.left[owner]) + trust_lead * lead * safe;
            if go.is_bomb() {
                v -= 2.0 * trust;
            }
        } else {
            v += stop * near(self.left[owner]) * holds + small * foes.map(|p| near(self.left[p])).fold(0.0, f64::max) * holds;
            if go.is_bomb() {
                v += bomb;
            }
        }
        v
    }
}

/// The moves with what each is worth by rules; to pass is 0.
fn weighed<const N: usize>(g: &Table<N>, moves: &[Move], style: Style, rng: &mut Rng) -> Vec<f64> {
    let mut w = Weigher::new(g, &style);
    if style.watch < 1.0 && rng.uniform() >= style.watch {
        // without a look at the others everybody seems to have many
        for p in (0..N).filter(|&p| p != w.me) {
            w.left[p] = if w.left[p] > 0 { w.left[p].max(14) } else { 0 };
        }
    }
    let missed: [bool; NUM_KINDS] = std::array::from_fn(|k| matches!(Kind::from_u8(k as u8), Some(Kind::Straight | Kind::Tube | Kind::Plate | Kind::StraightFlush)) && style.miss > 0.0 && rng.uniform() < style.miss);
    moves
        .iter()
        .map(|m| {
            if m.is_pass() {
                return 0.0;
            }
            let off = if style.vague > 0.0 { (rng.uniform() - 0.5) * 2.0 * style.vague } else { 0.0 };
            w.weigh(m) + off - if missed[m.kind as usize] && w.left[w.me] as usize > m.cards.len() { 1e5 } else { 0.0 }
        })
        .collect()
}

/// What is given back: what one does not miss, and to a partner what helps.
fn give_back<const N: usize>(g: &Table<N>, moves: &[Move], style: &Style) -> usize {
    let costs = Costs::new(&style.numbers);
    let me = g.current as usize;
    let to = g.pending_returns.first().map_or(me, |r| r.1 as usize);
    let partner = to % 2 == me % 2;
    let value = |m: &Move| {
        let mut hand = g.hands[me];
        hand[m.cards[0] as usize] -= 1;
        let key = strength(rank_of(m.cards[0]), g.level) as i32;
        // among what costs the same, the lowest for an opponent and the highest for a partner
        plan(&hand, g.level, Table::<N>::DECKS, &costs).cost + if partner { -3 * key } else { 2 * key }
    };
    (0..moves.len()).min_by_key(|&i| value(&moves[i])).unwrap_or(0)
}

fn best(v: &[f64]) -> usize {
    (0..v.len()).max_by(|&a, &b| v[a].total_cmp(&v[b])).unwrap_or(0)
}

// ---- the network of four ----

/// Six people as the network of four can take them in. The one to move is seat 0. Of the partners it sees the one that
/// matters more, and of the three opponents one on each side; what the others did counts for these.
fn squeeze(g: &GameOfSix) -> Game {
    let me = g.current;
    let count = |p: u8| hand_count(&g.hands[p as usize]) as u8;
    let pick = |a: u8, b: u8| -> u8 {
        let key = |p: u8| (count(p) == 0, g.last_move.is_none() || g.last_player != p, count(p));
        if key(a) <= key(b) { a } else { b }
    };
    let at = |k: u8| (me + k) % 6;
    // the one in the middle stands in for whoever beside it is out
    let (mut next, mut before) = (at(1), at(5));
    let middle = at(3);
    if count(next) == 0 || (count(before) > 0 && g.last_move.is_some() && g.last_player == middle) {
        next = pick(next, middle);
    } else if count(before) == 0 {
        before = pick(before, middle);
    }
    let mate = pick(at(2), at(4));
    let seat = |p: u8| -> u8 {
        if p == me {
            0
        } else if p % 2 == me % 2 {
            2
        } else if p == before || (p == middle && next != middle && count(before) < count(next)) {
            3
        } else {
            1
        }
    };
    let mut f = Game::new(0, g.rules.clone());
    let two = |h: &Hand| -> Hand { std::array::from_fn(|t| h[t].min(2)) };
    f.hands[0] = two(&g.hands[me as usize]);
    // only how many they have is looked at
    for (s, p) in [(1, next), (2, mate), (3, before)] {
        f.hands[s] = [0; 54];
        f.hands[s][0] = count(p);
    }
    f.played = [[0; 54]; 4];
    for t in 0..54 {
        // as many as can still come are out, as far as it can count
        let gone: u8 = g.played.iter().map(|h| h[t]).sum();
        let out = (3 - gone - g.hands[me as usize][t]).min(2);
        let mut room = (2 - f.hands[0][t]).saturating_sub(out);
        for p in 0..6u8 {
            let n = g.played[p as usize][t].min(room);
            f.played[seat(p) as usize][t] += n;
            room -= n;
        }
    }
    let team = (me % 2) as usize;
    f.team_level = [g.team_level[team], g.team_level[1 - team]];
    f.a_fail = [g.a_fail[team], g.a_fail[1 - team]];
    f.banker = if g.banker < 0 { -1 } else { (g.banker as usize != team) as i8 };
    (f.level, f.phase, f.current) = (g.level, g.phase, 0);
    f.last_move = g.last_move.clone();
    f.last_player = seat(g.last_player);
    f.passes = g.passes.min(3);
    f.finished = vec![];
    for &p in &g.finished {
        let s = seat(p);
        if [next, mate, before].contains(&p) && !f.finished.contains(&s) {
            f.finished.push(s);
        }
    }
    f.history = g.history.iter().filter(|(p, m)| !m.is_pass() || [me, next, mate, before].contains(p)).map(|(p, m)| (seat(*p), m.clone())).collect();
    f.leads = vec![];
    f.anti_tribute = g.anti_tribute;
    f.tribute = g.tribute.iter().map(|t| TributeRec { from: seat(t.from), to: seat(t.to), card: t.card, is_return: t.is_return }).collect();
    f
}

// ---- to the end of a round ----

/// A deal played on by simple rules, with every hand as it was put together in the beginning.
#[derive(Clone)]
struct Playout<const N: usize> {
    hands: [[Group; 28]; N],
    len: [u8; N],
    left: [u8; N],
    order: [u8; N],
    out: usize,
    turn: usize,
    top: Option<(Group, usize)>,
    passes: usize,
}

impl<const N: usize> Playout<N> {
    fn new(g: &Table<N>) -> Self {
        let mut p = Playout { hands: [[Group::NONE; 28]; N], len: [0; N], left: [0; N], order: [0; N], out: g.finished.len(), turn: g.current as usize, top: g.last_move.as_ref().map(|m| (Group::of(m), g.last_player as usize)), passes: g.passes as usize };
        p.order[..g.finished.len()].copy_from_slice(&g.finished);
        p
    }
    fn hold(&mut self, p: usize, plan: &Plan) {
        self.len[p] = plan.groups.len() as u8;
        self.hands[p][..plan.groups.len()].copy_from_slice(&plan.groups);
        self.left[p] = plan.groups.iter().map(|g| g.n).sum();
    }
    fn over(&self) -> bool {
        self.out >= N - 1 || (self.out >= N / 2 && self.order[..N / 2].iter().all(|p| p % 2 == self.order[0] % 2))
    }
    /// The seat has put down `what`, whose cards are out of its hand already.
    fn put(&mut self, what: Group) {
        let p = self.turn;
        self.top = Some((what, p));
        self.passes = 0;
        if self.left[p] == 0 {
            self.order[self.out] = p as u8;
            self.out += 1;
        }
        self.next();
    }
    fn pass(&mut self) {
        self.passes += 1;
        self.next();
    }
    fn next(&mut self) {
        if self.over() {
            return;
        }
        let after = |s: &Self, p: usize| (1..=N).map(|k| (p + k) % N).find(|&q| s.left[q] > 0).unwrap();
        let Some((_, owner)) = self.top else { return };
        let others = (0..N).filter(|&q| q != owner && self.left[q] > 0).count();
        if self.passes >= others {
            self.top = None;
            self.passes = 0;
            self.turn = if self.left[owner] > 0 { owner } else { (1..N / 2).map(|k| (owner + 2 * k) % N).find(|&q| self.left[q] > 0).unwrap_or_else(|| after(self, owner)) };
        } else {
            self.turn = after(self, self.turn);
        }
    }
    fn take(&mut self, p: usize, i: usize) -> Group {
        let g = self.hands[p][i];
        self.len[p] -= 1;
        self.hands[p][i] = self.hands[p][self.len[p] as usize];
        self.left[p] -= g.n;
        g
    }
    fn add(&mut self, p: usize, kind: Kind, key: u8, n: u8) {
        self.hands[p][self.len[p] as usize] = Group { kind, key, n };
        self.len[p] += 1;
    }
    fn step(&mut self, rng: &mut Rng) {
        let p = self.turn;
        let len = self.len[p] as usize;
        let hand = self.hands[p];
        let hand = &hand[..len];
        let bombs = hand.iter().filter(|g| g.is_bomb()).count();
        let plain = len - bombs;
        let foe = (0..N).filter(|&q| q % 2 != p % 2 && self.left[q] > 0).map(|q| self.left[q]).min().unwrap_or(27);
        let chance = rng.next_u64();
        let Some((on, owner)) = self.top else {
            // the lead
            if plain == 0 {
                let i = (0..len).min_by_key(|&i| hand[i].power()).unwrap();
                let g = self.take(p, i);
                return self.put(g);
            }
            let mate = (0..N).any(|q| q != p && q % 2 == p % 2 && self.left[q] == 1);
            let worth = |g: &Group| {
                let mut v = g.key as i32 * 4 - g.n as i32 * 3 + (chance >> (g.key & 15) & 15) as i32;
                if matches!(g.kind, Kind::Straight | Kind::Tube | Kind::Plate) {
                    v += 8;
                }
                if g.n == foe && foe <= 5 {
                    v += 90 - 7 * g.key as i32;
                }
                if mate && g.n == 1 && foe > 1 {
                    v -= 40;
                }
                // with two left, the one that holds goes first
                if plain == 2 && bombs == 0 && g.key >= 13 {
                    v -= 80;
                }
                v
            };
            let i = (0..len).filter(|&i| !hand[i].is_bomb()).min_by_key(|&i| worth(&hand[i])).unwrap();
            let g = self.take(p, i);
            return self.put(g);
        };
        if len == 1 && hand[0].beats(on) {
            let g = self.take(p, 0);
            return self.put(g);
        }
        let ours = owner % 2 == p % 2;
        let fit = (0..len).filter(|&i| !hand[i].is_bomb() && hand[i].beats(on)).min_by_key(|&i| hand[i].key);
        if ours {
            // only something low, and not where a partner is about to go out
            if let Some(i) = fit.filter(|&i| on.key < 8 && hand[i].key < 12 && self.left[owner] > 4) {
                let g = self.take(p, i);
                return self.put(g);
            }
            return self.pass();
        }
        let near = self.left[owner] <= 8 || foe <= 3;
        if let Some(i) = fit {
            if hand[i].key < 13 || near || plain <= 4 || chance & 3 > 0 {
                let g = self.take(p, i);
                return self.put(g);
            }
        }
        // something is taken apart
        if near || plain <= 4 || chance & 7 == 1 {
            let high = |g: &Group| g.key > on.key && (near || g.key >= 11);
            let apart = match on.kind {
                Kind::Single => (0..len).filter(|&i| matches!(hand[i].kind, Kind::Pair | Kind::Triple) && high(&hand[i])).min_by_key(|&i| (hand[i].n, hand[i].key)),
                Kind::Pair => (0..len).filter(|&i| hand[i].kind == Kind::Triple && high(&hand[i])).min_by_key(|&i| hand[i].key),
                Kind::Triple => (0..len).filter(|&i| hand[i].kind == Kind::FullHouse && high(&hand[i])).min_by_key(|&i| hand[i].key),
                Kind::FullHouse => (0..len).filter(|&i| hand[i].kind == Kind::Triple && hand[i].key > on.key && hand.iter().any(|g| g.kind == Kind::Pair)).min_by_key(|&i| hand[i].key),
                _ => None,
            };
            if let Some(i) = apart {
                let g = self.take(p, i);
                match on.kind {
                    Kind::Single if g.n == 2 => self.add(p, Kind::Single, g.key, 1),
                    Kind::Single => self.add(p, Kind::Pair, g.key, 2),
                    Kind::Pair => self.add(p, Kind::Single, g.key, 1),
                    Kind::Triple => self.add(p, Kind::Pair, 3, 2),
                    _ => {
                        let j = (0..self.len[p] as usize).filter(|&j| self.hands[p][j].kind == Kind::Pair).min_by_key(|&j| self.hands[p][j].key).unwrap();
                        self.take(p, j);
                    }
                }
                self.left[p] = self.hands[p][..self.len[p] as usize].iter().map(|g| g.n).sum();
                return self.put(Group { kind: on.kind, key: g.key, n: on.n });
            }
        }
        if bombs > 0 {
            let i = (0..len).filter(|&i| hand[i].is_bomb() && hand[i].beats(on)).min_by_key(|&i| hand[i].power());
            if let Some(i) = i.filter(|_| self.left[owner] <= 10 || foe <= 4 || plain <= bombs + 1 || chance & 15 < if on.n >= 5 || on.key >= 13 { 5 } else { 1 }) {
                let g = self.take(p, i);
                return self.put(g);
            }
        }
        self.pass();
    }
    /// What it comes to for the even seats, in levels, with a little for the points.
    fn finish(mut self, rng: &mut Rng) -> f64 {
        for _ in 0..3000 {
            if self.over() {
                break;
            }
            self.step(rng);
        }
        let mut n = self.out;
        for p in 0..N as u8 {
            if !self.order[..self.out].contains(&p) && n < N {
                self.order[n] = p;
                n += 1;
            }
        }
        worth(&self.order)
    }
}

/// What an order of finishing is worth for the even seats.
fn worth<const N: usize>(order: &[u8; N]) -> f64 {
    let first = order[0] % 2;
    let sign = if first == 0 { 1.0 } else { -1.0 };
    if N == 4 {
        let at = order.iter().skip(1).position(|p| p % 2 == first).unwrap();
        return sign * [3.0, 2.0, 1.0][at];
    }
    const POINTS: [f64; 6] = [5.0, 4.0, 3.0, 3.0, 1.0, 0.0];
    let ahead: f64 = order.iter().zip(POINTS).map(|(p, n)| if p % 2 == first { n } else { -n }).sum();
    sign * (if ahead >= 7.0 { 3.0 } else if ahead >= 4.0 { 2.0 } else if ahead >= 1.0 { 1.0 } else { 0.0 } + 0.06 * ahead + 0.1)
}

/// How much is thought over.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Deep {
    /// So many moves are compared at most, and only such as look nearly as good by the rules.
    pub moves: usize,
    pub within: f64,
    /// So many deals at most, and each played so often.
    pub deals: usize,
    pub times: usize,
    /// How much what the rules say counts beside it, in levels for a turn.
    pub prior: f64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Skill {
    pub style: Style,
    /// Asks the network of four first, if it is there.
    pub net: bool,
    /// How much the rules count beside it.
    pub mix: f64,
    pub deep: Option<Deep>,
}

pub static SKILLS: [Skill; 3] = [
    Skill { style: Style { vague: 70.0, miss: 0.5, watch: 0.3, ..CAREFUL }, net: false, mix: 0.0, deep: None },
    Skill { style: CAREFUL, net: false, mix: 0.0, deep: None },
    Skill { style: CAREFUL, net: false, mix: 0.0, deep: Some(Deep { moves: 12, within: 160.0, deals: 300, times: 4, prior: 0.25 }) },
];

/// Of the seven levels of four people six have three: 1 and 2, 3 to 5, 6 and 7 are each the same.
pub fn skill(level: usize) -> &'static Skill {
    &SKILLS[match level {
        0..=2 => 0,
        3..=5 => 1,
        _ => 2,
    }]
}

/// The index of the chosen one of `g.legal_moves()`. `budget` in ms, only for a level that deals.
pub fn choose(net: Option<&FastNet>, real: &GameOfSix, skill: &Skill, budget: f64, seed: u64) -> usize {
    let deadline = now_ms() + budget;
    let mut rng = Rng::new(seed);
    let g = &deal_anew(real, real.current, &mut rng);
    let moves = g.legal_moves();
    if moves.len() < 2 {
        return 0;
    }
    let net = net.filter(|_| skill.net);
    if let Some(net) = net {
        let (_, q, _) = net.evaluate_moves(&squeeze(g), moves.clone(), false);
        // it counts in three levels, and here a turn is a hundred
        let mut w: Vec<f64> = q.iter().map(|&q| q as f64 * 300.0).collect();
        if skill.mix > 0.0 && g.phase == Phase::Play {
            let own = weighed(g, &moves, skill.style, &mut rng);
            w.iter_mut().zip(own).for_each(|(w, v)| *w += skill.mix * v.clamp(-500.0, 500.0));
        }
        return match &skill.deep {
            Some(deep) if g.phase == Phase::Play && moves.iter().all(|m| m.cards.len() < hand_count(&g.hands[g.current as usize]) as usize) => think(g, &moves, &w, deep, &Costs::new(&skill.style.numbers), deadline, &mut rng),
            _ => best(&w),
        };
    }
    if g.phase == Phase::Return {
        return give_back(g, &moves, &skill.style);
    }
    let w = weighed(g, &moves, skill.style, &mut rng);
    let top = best(&w);
    match &skill.deep {
        Some(deep) if w[top] < 1e5 => think(g, &moves, &w, deep, &Costs::new(&skill.style.numbers), deadline, &mut rng),
        _ => top,
    }
}

/// Good moves for somebody who asks, the best first.
pub fn advise(net: Option<&FastNet>, real: &GameOfSix, seed: u64) -> Vec<Move> {
    let mut rng = Rng::new(seed);
    let g = &deal_anew(real, real.current, &mut rng);
    let moves = g.legal_moves();
    let w: Vec<f64> = match net {
        Some(net) => net.evaluate_moves(&squeeze(g), moves.clone(), false).1.iter().map(|&q| q as f64).collect(),
        None if g.phase == Phase::Return => {
            let first = give_back(g, &moves, &CAREFUL);
            (0..moves.len()).map(|i| (i == first) as u8 as f64).collect()
        }
        None => weighed(g, &moves, CAREFUL, &mut rng),
    };
    let mut order: Vec<usize> = (0..moves.len()).collect();
    order.sort_by(|&a, &b| w[b].total_cmp(&w[a]));
    order.into_iter().map(|i| moves[i].clone()).collect()
}

fn think<const N: usize>(g: &Table<N>, moves: &[Move], w: &[f64], deep: &Deep, costs: &Costs, deadline: f64, rng: &mut Rng) -> usize {
    let me = g.current as usize;
    let mut cands: Vec<usize> = (0..moves.len()).collect();
    cands.sort_by(|&a, &b| w[b].total_cmp(&w[a]));
    let top = cands[0];
    cands.retain(|&i| w[i] > w[top] - deep.within || moves[i].is_pass());
    cands.truncate(deep.moves);
    if cands.len() < 2 {
        return top;
    }
    // one's own hand after each
    let plans: Vec<Plan> = cands
        .iter()
        .map(|&i| {
            let mut hand = g.hands[me];
            moves[i].cards.iter().for_each(|&c| hand[c as usize] -= 1);
            plan(&hand, g.level, Table::<N>::DECKS, costs)
        })
        .collect();
    let sign = if me % 2 == 0 { 1.0 } else { -1.0 };
    let start = Playout::new(g);
    let mut sums = vec![0.0; cands.len()];
    let mut n = 0.0;
    for _ in 0..deep.deals {
        let world = deal_anew(g, me as u8, rng);
        let mut base = start.clone();
        for p in (0..N).filter(|&p| p != me) {
            base.hold(p, &plan(&world.hands[p], g.level, Table::<N>::DECKS, costs));
        }
        for _ in 0..deep.times {
            let luck = rng.next_u64();
            for (k, &i) in cands.iter().enumerate() {
                let mut o = base.clone();
                o.hold(me, &plans[k]);
                if moves[i].is_pass() { o.pass() } else { o.put(Group::of(&moves[i])) }
                sums[k] += sign * o.finish(&mut Rng::new(luck));
            }
            n += 1.0;
        }
        if now_ms() > deadline {
            break;
        }
    }
    let score = |k: usize| sums[k] / n + deep.prior * w[cands[k]].max(-500.0) / 100.0;
    cands[(0..cands.len()).max_by(|&a, &b| score(a).total_cmp(&score(b))).unwrap()]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::game::Rules;

    fn net() -> FastNet {
        crate::net::load(std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/../src/nets/brain.bin")).unwrap()).unwrap()
    }
    fn of_six(seed: u64) -> GameOfSix {
        GameOfSix::new(seed, Rules { people: 6, rounds: 4, ..Rules::default() })
    }

    /// A plan has every card of the hand once, and its cost is that of its combinations.
    #[test]
    fn plans_keep_all_cards() {
        let mut costs = Costs::new(&NUMBERS);
        let mut rng = Rng::new(5);
        for n in 0..3000u32 {
            let mut deck: Vec<u8> = (0..162).map(|i| i % 54).collect();
            rng.shuffle(&mut deck);
            let mut hand = [0; 54];
            let many = 1 + n as usize % 28;
            deck[..many].iter().for_each(|&c| hand[c as usize] += 1);
            let level = (n % 13) as u8;
            let p = plan(&hand, level, 3, &costs);
            assert_eq!(p.groups.iter().map(|g| g.n as usize).sum::<usize>(), many, "{hand:?}");
            let sum: i32 = p.groups.iter().map(|&g| costs.of(g)).sum();
            // a second wild card in a straight flush is paid for as well
            assert!(p.cost == sum || (p.cost - sum) % 40 == 0 && hand[wild_type(level) as usize] > 1, "{} {sum}", p.cost);
            assert!(p.groups.iter().filter(|g| g.kind == Kind::JokerBomb).all(|g| g.n == 6));
        }
        // where bombs are worth nothing nothing is a reason to fail either
        costs.bombs = [500; 16];
        assert_eq!(plan(&[1; 54], 3, 3, &costs).groups.iter().map(|g| g.n as u32).sum::<u32>(), 54);
    }

    /// Dealt anew, everybody has as many cards as before, one's own hand is the same, and no card is there too often.
    /// And nobody looks into the hands of others: whatever is in them, the move is the same.
    #[test]
    fn players_are_blind() {
        let net = net();
        let mut rng = Rng::new(3);
        let (mut asked, mut really_other) = (0u64, 0);
        for seed in 0..3 {
            let mut g = of_six(seed);
            // from the second round on there is tribute
            while g.round_no <= 3 && g.phase != Phase::MatchOver {
                if g.phase == Phase::RoundOver {
                    g.next_round();
                    continue;
                }
                let other = deal_anew(&g, g.current, &mut rng);
                really_other += (other.hands != g.hands) as u32;
                assert_eq!(other.hands[g.current as usize], g.hands[g.current as usize]);
                for t in 0..54 {
                    assert_eq!(other.hands.iter().chain(&g.played).map(|h| h[t]).sum::<u8>(), 3);
                }
                for p in 0..6 {
                    assert_eq!(hand_count(&other.hands[p]), hand_count(&g.hands[p]));
                }
                asked += 1;
                for (i, skill) in SKILLS.iter().enumerate() {
                    for net in [None, Some(&net)] {
                        // how many deals are tried must not hang on the clock here
                        let skill = Skill { deep: skill.deep.map(|d| Deep { deals: 2, ..d }), ..*skill };
                        if skill.deep.is_some() && asked % 7 > 0 {
                            continue;
                        }
                        let a = choose(net, &g, &skill, 1e9, asked);
                        assert_eq!(a, choose(net, &other, &skill, 1e9, asked), "level {i}");
                        assert!(a < g.legal_moves().len());
                    }
                }
                assert_eq!(advise(Some(&net), &g, asked), advise(Some(&net), &other, asked));
                let m = g.legal_moves()[choose(None, &g, &SKILLS[1], 0.0, asked)].clone();
                g.apply(&m).unwrap();
            }
        }
        assert!(asked > 300 && really_other > 200, "{asked} {really_other}");
    }

    /// Who finishes the round with the next move does so.
    #[test]
    fn nobody_keeps_the_last_cards() {
        let mut g = of_six(9);
        let mut last = 0;
        for n in 0.. {
            if matches!(g.phase, Phase::RoundOver | Phase::MatchOver) || n > 3000 {
                break;
            }
            let moves = g.legal_moves();
            let i = choose(None, &g, &SKILLS[1], 0.0, n);
            let many = hand_count(&g.hands[g.current as usize]) as usize;
            if moves.iter().any(|m| m.cards.len() == many) {
                assert_eq!(moves[i].cards.len(), many);
                last += 1;
            }
            g.apply(&moves[i].clone()).unwrap();
        }
        assert!(last > 2);
    }
}
