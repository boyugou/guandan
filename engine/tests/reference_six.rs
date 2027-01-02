//! The rules for six people and three decks once more, used as a differential test.
//!
//! Like `reference.rs` for four people, this was written from `docs/rules.md` only, without looking
//! at `engine/src`. "13" in comments is the section on six people; the other numbers are those of the
//! sections for four, which hold wherever section 13 is silent. Every combination is described as a
//! list of "so many cards of this rank", and wild cards fill whatever is missing; `brute` is another
//! reading that tries every card a wild card may stand for. The engine and this model then play the
//! same random games in lock-step.
//!
//! `cargo test --release --test reference_six -- --nocapture`; ROUNDS and SETS override the amounts.

use guandan_engine::cards::{Hand, Rng};
use guandan_engine::game::{GameOfSix, Phase, Rules};
use guandan_engine::moves::{classify_for, Kind, Move};
use std::collections::{BTreeMap, BTreeSet};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Instant;

// ---------------------------------------------------------------- cards (sections 1 and 2)

const TEN: u8 = 8;
const ACE: u8 = 12;
const SMALL: u8 = 13; // rank numbers of the jokers in this file
const BIG: u8 = 14;
const LEVEL_KEY: u8 = 13;
const SEATS: usize = 6;
const COPIES: u8 = 3;
const LONGEST: usize = 15; // twelve cards of a rank and three wild cards

fn rank(t: u8) -> u8 {
    match t {
        52 => SMALL,
        53 => BIG,
        _ => t / 4,
    }
}
fn is_joker(t: u8) -> bool {
    t >= 52
}
fn wild(level: u8) -> u8 {
    level * 4 + 1
}
/// 2.1: big joker, small joker, level cards, A, K, ... 2.
fn strength(rank: u8, level: u8) -> u8 {
    match rank {
        BIG => 15,
        SMALL => 14,
        r if r == level => LEVEL_KEY,
        r => r,
    }
}
/// 2.4: position 0 is the ace as one, 13 the ace on top.
fn rank_at(pos: u8) -> u8 {
    if pos == 0 {
        ACE
    } else {
        pos - 1
    }
}
fn list(h: &Hand) -> Vec<u8> {
    (0..54u8).flat_map(|t| std::iter::repeat(t).take(h[t as usize] as usize)).collect()
}
fn holds(h: &Hand, cards: &[u8]) -> bool {
    (0..54u8).all(|t| cards.iter().filter(|&&c| c == t).count() <= h[t as usize] as usize)
}
fn size(h: &Hand) -> u8 {
    h.iter().sum()
}
fn show(cards: &[u8]) -> String {
    let one = |t: u8| match t {
        52 => "sj".to_string(),
        53 => "BJ".to_string(),
        _ => {
            let r = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
            format!("{}{}", ["♠", "♥", "♣", "♦"][t as usize % 4], r[t as usize / 4])
        }
    };
    cards.iter().map(|&t| one(t)).collect::<Vec<_>>().join(" ")
}

// ---------------------------------------------------------------- combinations (sections 3 and 4)

/// What is compared between two plays.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
struct Play {
    kind: Kind,
    key: u8,
    n: u8,
}

struct Pattern {
    play: Play,
    need: Vec<(u8, u8)>, // (rank, how many); for a full house the triple comes first
    suit: Option<u8>,    // straight flushes only
}

/// Everything section 4 lists, for one level.
fn patterns(level: u8) -> Vec<Pattern> {
    let mut v = Vec::new();
    let mut add = |kind, key, need: Vec<(u8, u8)>, suit| {
        let n = need.iter().map(|x| x.1).sum();
        v.push(Pattern { play: Play { kind, key, n }, need, suit });
    };
    for r in 0..=BIG {
        let key = strength(r, level);
        add(Kind::Single, key, vec![(r, 1)], None);
        add(Kind::Pair, key, vec![(r, 2)], None);
        if r >= SMALL {
            continue;
        }
        add(Kind::Triple, key, vec![(r, 3)], None);
        for p in (0..=BIG).filter(|&p| p != r) {
            add(Kind::FullHouse, key, vec![(r, 3), (p, 2)], None);
        }
        for n in 4..=LONGEST as u8 {
            add(Kind::Bomb, key, vec![(r, n)], None);
        }
    }
    let run = |start: u8, len: u8, each: u8| (start..start + len).map(|p| (rank_at(p), each)).collect::<Vec<_>>();
    for start in 0..=9 {
        add(Kind::Straight, start, run(start, 5, 1), None);
        for s in 0..4 {
            add(Kind::StraightFlush, start, run(start, 5, 1), Some(s));
        }
    }
    for start in 0..=11 {
        add(Kind::Tube, start, run(start, 3, 2), None);
    }
    for start in 0..=12 {
        add(Kind::Plate, start, run(start, 2, 3), None);
    }
    add(Kind::JokerBomb, 0, vec![(SMALL, 3), (BIG, 3)], None);
    v
}

struct Book {
    level: u8,
    pats: Vec<Pattern>,
    by_play: BTreeMap<Play, Vec<usize>>,
    by_size: Vec<Vec<usize>>,
}

impl Book {
    fn new(level: u8) -> Book {
        let pats = patterns(level);
        let mut by_play: BTreeMap<Play, Vec<usize>> = BTreeMap::new();
        let mut by_size = vec![Vec::new(); LONGEST + 1];
        for (i, p) in pats.iter().enumerate() {
            by_play.entry(p.play).or_default().push(i);
            by_size[p.play.n as usize].push(i);
        }
        Book { level, pats, by_play, by_size }
    }

    /// Do exactly these cards make this pattern?
    fn fits(&self, p: &Pattern, cards: &[u8]) -> bool {
        if cards.len() != p.play.n as usize {
            return false;
        }
        let w = wild(self.level);
        let mut have = [0u8; 15];
        let (mut wilds, mut first_suit, mut one_suit) = (0, None, true);
        for &c in cards {
            if c == w {
                wilds += 1;
                continue;
            }
            have[rank(c) as usize] += 1;
            if p.suit.is_some() && (is_joker(c) || Some(c % 4) != p.suit) {
                return false;
            }
            one_suit &= *first_suit.get_or_insert(c % 4) == c % 4;
        }
        // 3.5 and 13: nothing but wild cards is one, two or three level cards
        if wilds == cards.len() {
            return matches!(p.play.kind, Kind::Single | Kind::Pair | Kind::Triple) && p.play.key == LEVEL_KEY;
        }
        // the same for the three of a full house; its pair may be wild cards of any rank
        if p.play.kind == Kind::FullHouse && have[p.need[0].0 as usize] == 0 && p.play.key != LEVEL_KEY {
            return false;
        }
        // 4: five natural cards of one suit are a straight flush, never a straight
        if p.play.kind == Kind::Straight && wilds == 0 && one_suit {
            return false;
        }
        let mut used = 0;
        for &(r, n) in &p.need {
            let h = have[r as usize];
            // 3.1: a wild card is never a joker
            if h > n || (r >= SMALL && h < n) {
                return false;
            }
            used += h as usize;
        }
        used + wilds == cards.len()
    }

    fn is(&self, play: Play, cards: &[u8]) -> bool {
        self.by_play.get(&play).map_or(false, |v| v.iter().any(|&i| self.fits(&self.pats[i], cards)))
    }

    fn readings(&self, cards: &[u8]) -> BTreeSet<(Kind, u8)> {
        if cards.is_empty() || cards.len() > LONGEST {
            return BTreeSet::new();
        }
        let ps = self.by_size[cards.len()].iter().map(|&i| &self.pats[i]);
        ps.filter(|p| self.fits(p, cards)).map(|p| (p.play.kind, p.play.key)).collect()
    }

    /// Can this hand make the pattern at all?
    fn reachable(&self, p: &Pattern, h: &Hand, by_rank: &[u8; 15]) -> bool {
        let w = wild(self.level);
        let wilds = h[w as usize];
        if let Some(s) = p.suit {
            let natural = |r: u8| r * 4 + s != w && h[(r * 4 + s) as usize] > 0;
            return p.need.iter().filter(|x| !natural(x.0)).count() <= wilds as usize;
        }
        let mut missing = 0;
        for &(r, n) in &p.need {
            let lack = n.saturating_sub(by_rank[r as usize]);
            if r >= SMALL && lack > 0 {
                return false;
            }
            missing += lack;
        }
        if missing > wilds {
            return false;
        }
        match p.play.kind {
            Kind::Single | Kind::Pair | Kind::Triple => missing < p.play.n || p.play.key == LEVEL_KEY,
            Kind::FullHouse => by_rank[p.need[0].0 as usize] > 0 || p.play.key == LEVEL_KEY,
            // without a wild card there must be a choice that is not all one suit
            Kind::Straight => {
                wilds > 0
                    || !(0..4).any(|s| p.need.iter().all(|x| (0..4).all(|q| (q == s) == (h[(x.0 * 4 + q) as usize] > 0))))
            }
            _ => true,
        }
    }

    /// Random cards out of `h` for the pattern, sometimes with more wild cards than necessary.
    fn pick(&self, p: &Pattern, h: &Hand, rng: &mut Rng) -> Option<Vec<u8>> {
        let w = wild(self.level);
        let mut spare = h[w as usize];
        let eager = rng.below(3);
        let mut out = Vec::new();
        for &(r, n) in &p.need {
            let types: Vec<u8> = match r {
                SMALL => vec![52],
                BIG => vec![53],
                _ => (0..4).map(|s| r * 4 + s).filter(|&t| t != w && p.suit.map_or(true, |s| t % 4 == s)).collect(),
            };
            let mut have: Vec<u8> = types.iter().flat_map(|&t| vec![t; h[t as usize] as usize]).collect();
            rng.shuffle(&mut have);
            for _ in 0..n {
                let want_wild = r < SMALL && spare > 0 && rng.below(6) < eager;
                match if want_wild { None } else { have.pop() } {
                    Some(c) => out.push(c),
                    None if spare > 0 => {
                        spare -= 1;
                        out.push(w);
                    }
                    None => return None,
                }
            }
        }
        out.sort();
        Some(out)
    }
}

/// Section 3 taken literally: try every card for every wild card and look at what lies there.
fn brute(cards: &[u8], level: u8) -> BTreeSet<(Kind, u8)> {
    let w = wild(level);
    let mut table: Vec<u8> = cards.iter().copied().filter(|&c| c != w).collect();
    let real = table.len();
    let mut out = BTreeSet::new();
    if real == 0 {
        if let Some(&kind) = [Kind::Single, Kind::Pair, Kind::Triple].get(cards.len() - 1) {
            out.insert((kind, LEVEL_KEY));
        }
        return out;
    }
    stand_in(&mut table, real, cards.len(), 0, level, &mut out);
    out
}

fn stand_in(table: &mut Vec<u8>, real: usize, full: usize, from: u8, level: u8, out: &mut BTreeSet<(Kind, u8)>) {
    if table.len() == full {
        return natural(table, real, level, out);
    }
    for t in from..52 {
        table.push(t);
        stand_in(table, real, full, t, level, out);
        table.pop();
    }
}

/// Recognises cards as they lie. Only the first `real` are themselves, wild cards stand for the rest.
fn natural(cards: &[u8], real: usize, level: u8, out: &mut BTreeSet<(Kind, u8)>) {
    let mut count = [0u8; 15];
    cards.iter().for_each(|&c| count[rank(c) as usize] += 1);
    let ranks: Vec<u8> = (0..15).filter(|&r| count[r as usize] > 0).collect();
    let n = cards.len();
    if ranks.len() == 1 {
        let r = ranks[0];
        let kind = match n {
            1 => Some(Kind::Single),
            2 => Some(Kind::Pair),
            3 if r < SMALL => Some(Kind::Triple),
            4..=LONGEST if r < SMALL => Some(Kind::Bomb),
            _ => None,
        };
        kind.map(|k| out.insert((k, strength(r, level))));
        return;
    }
    if n == 6 && count[13] == 3 && count[14] == 3 {
        out.insert((Kind::JokerBomb, 0));
    }
    if n == 5 && ranks.len() == 2 {
        for &r in &ranks {
            // 13: three wild cards are three level cards and no others
            let own = r == level || cards[..real].iter().any(|&c| rank(c) == r);
            if count[r as usize] == 3 && r < SMALL && own {
                out.insert((Kind::FullHouse, strength(r, level)));
            }
        }
    }
    for (len, each) in [(5u8, 1u8), (3, 2), (2, 3)] {
        if n != (len * each) as usize || ranks.len() != len as usize {
            continue;
        }
        for start in 0..=14 - len {
            if (start..start + len).all(|p| count[rank_at(p) as usize] == each) {
                let flush = cards.iter().all(|c| c % 4 == cards[0] % 4);
                let kind = match len {
                    5 if flush => Kind::StraightFlush,
                    5 => Kind::Straight,
                    3 => Kind::Tube,
                    _ => Kind::Plate,
                };
                out.insert((kind, start));
            }
        }
    }
}

// ---------------------------------------------------------------- who beats whom (section 5)

const BOMBS: [(Kind, u8); 14] = [
    (Kind::Bomb, 4),
    (Kind::Bomb, 5),
    (Kind::StraightFlush, 5),
    (Kind::Bomb, 6),
    (Kind::Bomb, 7),
    (Kind::Bomb, 8),
    (Kind::Bomb, 9),
    (Kind::Bomb, 10),
    (Kind::Bomb, 11),
    (Kind::Bomb, 12),
    (Kind::Bomb, 13),
    (Kind::Bomb, 14),
    (Kind::Bomb, 15),
    (Kind::JokerBomb, 6),
];

fn beats(a: Play, b: Play) -> bool {
    let class = |p: Play| BOMBS.iter().position(|&x| x == (p.kind, p.n));
    match (class(a), class(b)) {
        (None, None) => a.kind == b.kind && a.key > b.key,
        (Some(_), None) => true,
        (None, Some(_)) => false,
        (Some(x), Some(y)) => x > y || (x == y && a.key > b.key),
    }
}

// ---------------------------------------------------------------- events

macro_rules! events {
    ($($name:ident),* $(,)?) => {
        #[derive(Clone, Copy, PartialEq, Debug)]
        enum Ev { $($name),* }
        const EVENTS: &[Ev] = &[$(Ev::$name),*];
    };
}
events!(
    TopThree, LastTwoMates, Gain0, Gain1, Gain2, Gain3, OtherSideHasMore, GainCutAtA, BothTeamsAtA,
    PassedA, PassedByOne, PassedByTwo, PassedByThree, FailWithSecond, FailWithThird, FailWithFourth, FailWithFifth,
    FailOppHead, FailOppHeadNoGain, ResetOwnHead, ResetOppHead, FailsKept, FailsCleared,
    SingleTribute, TributeToPartner, SingleAfterFirstTwo, TripleTribute, EqualFirstTwo, EqualLastTwo, AllEqual,
    EqualTurned, AntiSingle, AntiTripleOne, AntiTripleTwo, AntiTripleThree, LevelReturned, LevelReturnBarred,
    NothingReturnable, WindNear, WindFar, WindOpponentNext, WindOpponentLater, PlaysAfterPass, CountHidden, HeadLeads,
    PassedEarly, PassedInLast, PassedInExtra, EndByLevel, EndByLevelHeadLoses, EndByLevelAfterReset, ExtraNeeded,
    ExtraWonByHigher, ExtraWonAtEqual, ExtraWonByLower,
);

const SLOTS: [&str; N_SLOTS] = [
    "a:forever", "a:3->2", "a:3->K", "cumulative", "consecutive", "report6", "report10", "report27", "double3",
    "double4", "level-ret:no", "level-ret:yes", "tribute:yes", "tribute:no", "pass:not-last", "pass:double",
    "until-A", "rounds4", "rounds8", "shuffled", "bunched",
];
const N_SLOTS: usize = 21;
const COMBOS: u64 = 1728;

/// The options of one of the combinations (`double_gain` and `a_double` must not matter to six), and the columns of the event table it counts for.
fn combo(i: u64) -> (Rules, [usize; 9]) {
    let (m, c, r, d, l) = (i % 3, i / 3 % 2, i / 6 % 3, i / 18 % 2, i / 36 % 2);
    let (t, a, n, b) = (i / 72 % 2, i / 144 % 2, i / 288 % 3, i / 864 % 2);
    let rules = Rules {
        a_fail_limit: [0, 3, 3][m as usize],
        a_fail_to: [0, 0, 11][m as usize],
        a_fail_consecutive: c == 1,
        report: [6, 10, 27][r as usize],
        double_gain: [3, 4][d as usize],
        return_level: l == 1,
        tribute: t == 0,
        a_double: a == 1,
        rounds: [0, 4, 8][n as usize],
        bunched: b == 1,
        people: 6,
        ..Rules::default()
    };
    (rules, [m, 3 + c, 5 + r, 8 + d, 10 + l, 12 + t, 14 + a, 16 + n, 19 + b].map(|x| x as usize))
}

/// Events an option rules out.
fn impossible(e: Ev, slot: usize) -> bool {
    use Ev::*;
    match SLOTS[slot] {
        "a:forever" => matches!(
            e,
            ResetOwnHead | ResetOppHead | FailsKept | FailsCleared | EndByLevelAfterReset | ExtraWonByLower
        ),
        "cumulative" => e == FailsCleared,
        "consecutive" => e == FailsKept,
        "report27" => e == CountHidden,
        "level-ret:no" => e == LevelReturned,
        "level-ret:yes" => e == LevelReturnBarred,
        "tribute:yes" => e == HeadLeads,
        "tribute:no" => matches!(
            e,
            SingleTribute | TributeToPartner | SingleAfterFirstTwo | TripleTribute | EqualFirstTwo | EqualLastTwo
                | AllEqual | EqualTurned | AntiSingle | AntiTripleOne | AntiTripleTwo | AntiTripleThree
                | LevelReturned | LevelReturnBarred | NothingReturnable
        ),
        "until-A" => matches!(
            e,
            PassedEarly | PassedInLast | PassedInExtra | EndByLevel | EndByLevelHeadLoses | EndByLevelAfterReset
                | ExtraNeeded | ExtraWonByHigher | ExtraWonAtEqual | ExtraWonByLower
        ),
        _ => false,
    }
}

#[derive(Default, Clone)]
struct Stats {
    rounds: u64,
    matches: u64,
    steps: u64,
    listed: u64,
    reachable: u64,
    sampled: u64,
    refused: u64,
    /// Rules changed, changes refused, ends announced, taken back, matches that ended so.
    changed: [u64; 5],
    kinds: BTreeMap<(Kind, u8, u8), u64>, // kind, cards, wild cards among them
    three_wilds: [u64; 2],                // played as three level cards: alone, in a full house
    events: Vec<[u64; N_SLOTS]>,
    combos: Vec<u64>,    // rounds of each combination
    dealt: [[u64; 3]; 2], // shuffled and bunched: hands, ranks of four or more, hands with all jokers
}

impl Stats {
    fn new() -> Stats {
        Stats { events: vec![[0; N_SLOTS]; EVENTS.len()], combos: vec![0; COMBOS as usize], ..Default::default() }
    }
    fn add(&mut self, o: &Stats) {
        self.rounds += o.rounds;
        self.matches += o.matches;
        self.steps += o.steps;
        self.listed += o.listed;
        self.reachable += o.reachable;
        self.sampled += o.sampled;
        self.refused += o.refused;
        self.changed.iter_mut().zip(o.changed).for_each(|(a, b)| *a += b);
        (0..2).for_each(|i| self.three_wilds[i] += o.three_wilds[i]);
        self.combos.iter_mut().zip(&o.combos).for_each(|(a, b)| *a += b);
        self.dealt.iter_mut().flatten().zip(o.dealt.iter().flatten()).for_each(|(a, b)| *a += b);
        o.kinds.iter().for_each(|(k, v)| *self.kinds.entry(*k).or_default() += v);
        for (a, b) in self.events.iter_mut().zip(&o.events) {
            a.iter_mut().zip(b).for_each(|(x, y)| *x += y);
        }
    }
}

// ---------------------------------------------------------------- the game (sections 6 to 10, 12 and 13)

#[derive(Clone, Copy, PartialEq, Debug)]
enum Stage {
    Returning,
    Playing,
    RoundDone,
    MatchDone,
}

struct Model {
    rules: Rules,
    levels: [u8; 2],
    fails: [u8; 2],
    banker: Option<u8>,
    level: u8,
    stage: Stage,
    hands: [Hand; SEATS],
    played: [Hand; SEATS],
    history: Vec<(u8, Option<(Play, Vec<u8>)>)>,
    turn: u8,
    top: Option<(Play, Vec<u8>, u8)>, // the play to beat and who made it
    passed: Vec<u8>,                  // who passed since then
    sat_out: [bool; SEATS],           // who passed at all in this trick; only for the event count
    out: Vec<u8>,
    order: Option<[u8; SEATS]>, // of the last finished round
    gain: u8,
    was_reset: bool,
    winner: Option<u8>,
    round_no: u32,
    /// 12.4: the round after which the host ends the match.
    ends_after: Option<u32>,
    passed_a: bool,
    gives: Vec<(u8, u8, u8)>, // from, to, card
    returns: Vec<(u8, u8, u8)>,
    anti: bool,
    slots: [usize; 9],
    log: Vec<Ev>,
}

fn side(p: u8) -> u8 {
    p % 2
}
/// 13: the partners, the nearer one first.
fn mates(p: u8) -> [u8; 2] {
    [(p + 2) % 6, (p + 4) % 6]
}
/// How many seats `to` comes after `from`.
fn distance(from: u8, to: u8) -> u8 {
    (to + 6 - from) % 6
}

/// 13: levels gained by the head's team, from the points of the places.
fn gain(order: &[u8; SEATS]) -> u8 {
    let points = [5i32, 4, 3, 3, 1, 0];
    let of = |team: u8| order.iter().zip(points).filter(|x| side(*x.0) == team).map(|x| x.1).sum::<i32>();
    match of(side(order[0])) - of(1 - side(order[0])) {
        7.. => 3,
        4..=6 => 2,
        1..=3 => 1,
        _ => 0,
    }
}

impl Model {
    /// 12: the round after which levels are compared, 0 for none.
    fn limit(&self) -> u32 {
        self.ends_after.unwrap_or(self.rules.rounds as u32)
    }
    /// 12.6 and 14: the last round has come, or has been played and another one is due.
    fn at_the_end(&self) -> bool {
        self.limit() > 0 && self.round_no >= self.limit()
    }
    fn between(&self) -> bool {
        self.stage == Stage::RoundDone
    }
    /// 12.4: this round, or between two the next one.
    fn end_early(&mut self) -> bool {
        let round = self.round_no + self.between() as u32;
        if self.ends_after.is_some() || self.at_the_end() || self.limit() == round {
            return false;
        }
        self.ends_after = Some(round);
        true
    }
    /// 12.5: until that round is over.
    fn take_back(&mut self) -> bool {
        let over = |n: u32| self.round_no > n || (self.round_no == n && self.between());
        if self.ends_after.map_or(true, over) {
            return false;
        }
        self.ends_after = None;
        true
    }
    /// 14.1 to 14.3, between two rounds.
    fn change(&mut self, rules: &Rules) -> bool {
        if rules.rounds != self.rules.rounds && (self.at_the_end() || (rules.rounds > 0 && rules.rounds as u32 <= self.round_no)) {
            return false;
        }
        self.rules = rules.clone();
        if self.rules.a_fail_limit == 0 {
            self.fails = [0; 2];
        }
        true
    }

    fn owed(&self) -> Option<(u8, u8)> {
        // 13: first the head, then the second, then the third
        let done = self.returns.len();
        let order = self.order.unwrap();
        let receivers: Vec<u8> = order.iter().copied().filter(|p| self.gives.iter().any(|g| g.1 == *p)).collect();
        receivers.get(done).map(|&r| (r, self.gives.iter().find(|g| g.1 == r).unwrap().0))
    }

    /// 7.3: the largest card except wild cards, in suit order among equals.
    fn must_give(&self, h: &Hand) -> u8 {
        let mut best: Option<u8> = None;
        for t in (0..54u8).filter(|&t| h[t as usize] > 0 && t != wild(self.level)) {
            if best.map_or(true, |b| strength(rank(t), self.level) > strength(rank(b), self.level)) {
                best = Some(t);
            }
        }
        best.unwrap()
    }

    /// 7.5
    fn may_return(&self, h: &Hand) -> Vec<u8> {
        let held: Vec<u8> = (0..54u8).filter(|&t| h[t as usize] > 0 && t != wild(self.level)).collect();
        let ok = |t: &u8| rank(*t) <= TEN && (self.rules.return_level || rank(*t) != self.level);
        let low: Vec<u8> = held.iter().copied().filter(|t| ok(t)).collect();
        if !low.is_empty() {
            return low;
        }
        held.into_iter().min_by_key(|&t| (strength(rank(t), self.level), t)).into_iter().collect()
    }

    /// A new round with freshly dealt hands; `opener` is used only when the rules leave it to chance.
    fn deal(&mut self, hands: [Hand; SEATS], opener: u8) {
        self.round_no += 1;
        self.level = self.banker.map_or(0, |b| self.levels[b as usize]);
        self.hands = hands;
        self.played = [[0; 54]; SEATS];
        self.history.clear();
        self.top = None;
        self.passed.clear();
        self.sat_out = [false; SEATS];
        self.out.clear();
        self.gives.clear();
        self.returns.clear();
        self.anti = false;
        self.was_reset = false;
        self.stage = Stage::Playing;
        self.turn = opener;
        let Some(order) = self.order else { return };
        let (head, last) = (order[0], order[5]);
        if !self.rules.tribute {
            self.turn = head;
            self.log.push(Ev::HeadLeads);
            return;
        }
        // 13: three give when a team took the first three places, otherwise only the last
        let triple = order[..3].iter().all(|&p| side(p) == side(head));
        let mut givers = if triple { order[3..].to_vec() } else { vec![last] };
        let bigs: Vec<u8> = givers.iter().map(|&g| self.hands[g as usize][53]).collect();
        if bigs.iter().sum::<u8>() == 3 {
            self.anti = true;
            self.turn = head;
            self.log.push(match (triple, bigs.iter().filter(|&&n| n > 0).count()) {
                (false, _) => Ev::AntiSingle,
                (true, 1) => Ev::AntiTripleOne,
                (true, 2) => Ev::AntiTripleTwo,
                _ => Ev::AntiTripleThree,
            });
            return;
        }
        let card = |g: u8| self.must_give(&self.hands[g as usize]);
        let value = |g: u8| strength(rank(card(g)), self.level);
        // the largest first, among equals the first one after the head
        givers.sort_by_key(|&g| (std::cmp::Reverse(value(g)), distance(head, g)));
        let values: Vec<u8> = givers.iter().map(|&g| value(g)).collect();
        self.gives = givers.iter().zip(order).map(|(&g, to)| (g, to, card(g))).collect();
        if triple {
            let (a, b) = (values[0] == values[1], values[1] == values[2]);
            self.log.push(Ev::TripleTribute);
            match (a, b) {
                (true, true) => self.log.push(Ev::AllEqual),
                (true, false) => self.log.push(Ev::EqualFirstTwo),
                (false, true) => self.log.push(Ev::EqualLastTwo),
                _ => {}
            }
            // here counting from seat 0 would give another result
            if (a && givers[0] > givers[1]) || (b && givers[1] > givers[2]) {
                self.log.push(Ev::EqualTurned);
            }
        } else {
            self.log.push(if side(last) == side(head) { Ev::TributeToPartner } else { Ev::SingleTribute });
            if side(head) == side(order[1]) {
                self.log.push(Ev::SingleAfterFirstTwo);
            }
        }
        for &(from, to, c) in &self.gives {
            self.hands[from as usize][c as usize] -= 1;
            self.hands[to as usize][c as usize] += 1;
        }
        self.stage = Stage::Returning;
        self.turn = head;
    }

    fn give_back(&mut self, card: u8) {
        let (from, to) = self.owed().unwrap();
        if rank(card) == self.level && rank(card) <= TEN {
            self.log.push(Ev::LevelReturned);
        }
        self.hands[from as usize][card as usize] -= 1;
        self.hands[to as usize][card as usize] += 1;
        self.returns.push((from, to, card));
        match self.owed() {
            Some((next, _)) => self.turn = next,
            None => {
                self.stage = Stage::Playing;
                // 13: whoever gave to the head leads
                self.turn = self.gives.iter().find(|g| g.1 == self.order.unwrap()[0]).unwrap().0;
            }
        }
    }

    fn allowed(&self, p: Play) -> bool {
        self.top.as_ref().map_or(true, |t| beats(p, t.0))
    }

    fn has_cards(&self, p: u8) -> bool {
        size(&self.hands[p as usize]) > 0
    }

    /// `None` is a pass.
    fn play(&mut self, what: Option<(Play, Vec<u8>)>) {
        let me = self.turn;
        self.history.push((me, what.clone()));
        match what {
            None => {
                self.passed.push(me);
                self.sat_out[me as usize] = true;
            }
            Some((p, cards)) => {
                if self.sat_out[me as usize] {
                    self.log.push(Ev::PlaysAfterPass);
                }
                for &c in &cards {
                    self.hands[me as usize][c as usize] -= 1;
                    self.played[me as usize][c as usize] += 1;
                }
                self.top = Some((p, cards, me));
                self.passed.clear();
                if !self.has_cards(me) {
                    self.out.push(me);
                }
            }
        }
        // 13: over when a team has the first three places, or when five are out
        let n = self.out.len();
        if n == 5 || (n == 3 && self.out.iter().all(|&p| side(p) == side(self.out[0]))) {
            let rest: Vec<u8> = (0..6).filter(|p| !self.out.contains(p)).collect();
            self.score([&self.out[..], &rest[..]].concat().try_into().unwrap());
            return;
        }
        // 6.3 and 13
        let owner = self.top.as_ref().unwrap().2;
        if (0..6).all(|p| p == owner || !self.has_cards(p) || self.passed.contains(&p)) {
            self.top = None;
            self.passed.clear();
            self.sat_out = [false; SEATS];
            self.turn = if self.has_cards(owner) {
                owner
            } else {
                let after = |d: &u8| self.has_cards((owner + d) % 6);
                let d = [2, 4].into_iter().find(after).or_else(|| [1, 3, 5].into_iter().find(after)).unwrap();
                self.log.push(match d {
                    2 => Ev::WindNear,
                    4 => Ev::WindFar,
                    1 => Ev::WindOpponentNext,
                    _ => Ev::WindOpponentLater,
                });
                (owner + d) % 6
            };
            return;
        }
        self.turn = (1..6).map(|i| (me + i) % 6).find(|&p| self.has_cards(p)).unwrap();
    }

    /// Sections 8, 9, 12 and 13.
    fn score(&mut self, order: [u8; SEATS]) {
        self.order = Some(order);
        let head = side(order[0]);
        let places: Vec<usize> = (1..6).filter(|&i| side(order[i]) == head).collect(); // of the two partners
        self.gain = gain(&order);
        self.log.push([Ev::Gain0, Ev::Gain1, Ev::Gain2, Ev::Gain3][self.gain as usize]);
        if places == [1, 2] {
            self.log.push(Ev::TopThree);
        } else if side(order[4]) == side(order[5]) {
            self.log.push(Ev::LastTwoMates);
        }
        if places == [4, 5] {
            self.log.push(Ev::OtherSideHasMore);
        }
        self.stage = Stage::RoundDone;

        let own_a = self.banker.filter(|&b| self.levels[b as usize] == ACE);
        if self.levels == [ACE; 2] {
            self.log.push(Ev::BothTeamsAtA);
        }
        self.banker = Some(head);
        // 12: the round after the last one is the extra one
        let limit = self.limit();
        let extra = limit > 0 && self.round_no > limit;
        // 13: neither partner is last
        if own_a == Some(head) && places[1] != 5 {
            self.stage = Stage::MatchDone;
            self.winner = Some(head);
            self.passed_a = true;
            self.log.push(Ev::PassedA);
            self.log.push([Ev::PassedByOne, Ev::PassedByTwo, Ev::PassedByThree][self.gain as usize - 1]);
            if limit > 0 {
                self.log.push(match self.round_no.cmp(&limit) {
                    std::cmp::Ordering::Less => Ev::PassedEarly,
                    std::cmp::Ordering::Equal => Ev::PassedInLast,
                    std::cmp::Ordering::Greater => Ev::PassedInExtra,
                });
            }
            return;
        }
        let mut rises = true;
        for t in 0..2u8 {
            let i = t as usize;
            if own_a == Some(t) {
                self.log.push(match (t == head, places[0]) {
                    (true, 1) => Ev::FailWithSecond,
                    (true, 2) => Ev::FailWithThird,
                    (true, 3) => Ev::FailWithFourth,
                    (true, _) => Ev::FailWithFifth,
                    (false, _) if self.gain == 0 => Ev::FailOppHeadNoGain,
                    _ => Ev::FailOppHead,
                });
                if self.rules.a_fail_limit == 0 {
                    continue;
                }
                self.fails[i] += 1;
                if self.fails[i] == 3 {
                    self.fails[i] = 0;
                    self.levels[i] = self.rules.a_fail_to;
                    self.was_reset = true;
                    rises &= t != head;
                    self.log.push(if t == head { Ev::ResetOwnHead } else { Ev::ResetOppHead });
                }
            } else if self.fails[i] > 0 {
                // 9.4
                if self.rules.a_fail_consecutive {
                    self.fails[i] = 0;
                    self.log.push(Ev::FailsCleared);
                } else {
                    self.log.push(Ev::FailsKept);
                }
            }
        }
        if rises {
            let to = self.levels[head as usize] + self.gain;
            if to > ACE {
                self.log.push(Ev::GainCutAtA);
            }
            self.levels[head as usize] = to.min(ACE);
        }
        if limit == 0 || self.round_no < limit {
            return;
        }
        let (mine, other) = (self.levels[head as usize], self.levels[1 - head as usize]);
        if extra {
            // 12.3: the head's team wins, whatever the levels
            self.winner = Some(head);
            self.log.push(match mine.cmp(&other) {
                std::cmp::Ordering::Less => Ev::ExtraWonByLower,
                std::cmp::Ordering::Equal => Ev::ExtraWonAtEqual,
                std::cmp::Ordering::Greater => Ev::ExtraWonByHigher,
            });
        } else if mine == other {
            self.log.push(Ev::ExtraNeeded);
            return;
        } else {
            // 12.2
            self.winner = Some(if mine > other { head } else { 1 - head });
            self.log.push(if mine > other { Ev::EndByLevel } else { Ev::EndByLevelHeadLoses });
            if self.was_reset {
                self.log.push(Ev::EndByLevelAfterReset);
            }
        }
        self.stage = Stage::MatchDone;
    }
}

// ---------------------------------------------------------------- lock-step play

#[derive(Clone, Copy, PartialEq)]
enum Style {
    Random,
    Strong,
    Weak,
}

/// Who plays well and who badly, so that lopsided finishes come often.
fn styles(rng: &mut Rng) -> [Style; SEATS] {
    let s = rng.below(6) as u8;
    let mut v = [Style::Random; SEATS];
    match rng.below(6) {
        0 => {}
        1 | 2 => {
            // one strong player with one or two hopeless partners, who tend to come last
            v[s as usize] = Style::Strong;
            v[mates(s)[0] as usize] = Style::Weak;
            v[mates(s)[1] as usize] = [Style::Weak, Style::Strong][rng.below(2) as usize];
        }
        3 | 4 => {
            for p in 0..6 {
                v[p as usize] = if side(p) == side(s) { Style::Strong } else { Style::Weak };
            }
        }
        _ => v.iter_mut().for_each(|x| *x = [Style::Random, Style::Strong, Style::Weak][rng.below(3) as usize]),
    }
    v
}

struct Duel<'a> {
    g: GameOfSix,
    m: Model,
    books: &'a [Book],
    rng: Rng,
    id: u64,
    heap: Option<u8>, // who was given a special hand
    changes: bool,
    st: Stats,
}

macro_rules! same {
    ($d:expr, $what:expr, $engine:expr, $model:expr) => {{
        let (e, m) = (&$engine, &$model);
        if e != m {
            $d.fail(&format!("{}: engine {:?}, reference {:?}", $what, e, m));
        }
    }};
}

impl<'a> Duel<'a> {
    fn fail(&self, what: &str) -> ! {
        let g = &self.g;
        let hands: Vec<String> = self.m.hands.iter().map(|h| show(&list(h))).collect();
        panic!(
            "match {} round {}: {}\n rules {:?}\n level {} levels {:?} banker {:?} turn {} order {:?}\n top {:?}\n hands {:#?}\n engine top {:?} result {:?}",
            self.id, g.round_no, what, g.rules, self.m.level, self.m.levels, self.m.banker, self.m.turn, self.m.order,
            self.m.top.as_ref().map(|t| (t.0, show(&t.1), t.2)), hands, g.last_move, g.last_result
        );
    }

    fn compare(&mut self) {
        let (g, m) = (&self.g, &self.m);
        let stage = match g.phase {
            Phase::Return => Stage::Returning,
            Phase::Play => Stage::Playing,
            Phase::RoundOver => Stage::RoundDone,
            Phase::MatchOver => Stage::MatchDone,
        };
        same!(self, "phase", stage, m.stage);
        same!(self, "round number", g.round_no, m.round_no);
        same!(self, "hands", g.hands, m.hands);
        same!(self, "cards played", g.played, m.played);
        let last = g.history.last().map(|(p, v)| {
            (*p, (v.kind != Kind::Pass).then(|| (Play { kind: v.kind, key: v.key, n: v.cards.len() as u8 }, v.cards.clone())))
        });
        same!(self, "length of the history", g.history.len(), m.history.len());
        same!(self, "last of the history", last.as_ref(), m.history.last());
        same!(self, "levels", g.team_level, m.levels);
        same!(self, "fails", g.a_fail, m.fails);
        same!(self, "banker", g.banker, m.banker.map_or(-1, |b| b as i8));
        same!(self, "level", g.level, m.level);
        same!(self, "winner", g.winner, m.winner.map_or(-1, |b| b as i8));
        same!(self, "finished", g.finished, m.out);
        same!(self, "anti-tribute", g.anti_tribute, m.anti);
        let split = |ret: bool| {
            let mut v: Vec<_> = g.tribute.iter().filter(|r| r.is_return == ret).map(|r| (r.from, r.to, r.card)).collect();
            if !ret {
                v.sort();
            }
            v
        };
        let mut gives = m.gives.clone();
        gives.sort();
        same!(self, "gives", split(false), gives);
        same!(self, "returns", split(true), m.returns);
        for p in 0..6u8 {
            let n = size(&m.hands[p as usize]);
            let seen = if m.rules.report == 27 || n <= m.rules.report { Some(n) } else { None };
            same!(self, format!("reported seat {p}"), g.reported(p), seen);
        }
        if matches!(stage, Stage::Returning | Stage::Playing) {
            same!(self, "turn", g.current, m.turn);
            let top = g.last_move.as_ref().map(|v| (v.kind, v.key, v.cards.clone(), g.last_player));
            same!(self, "top", top, m.top.as_ref().map(|t| (t.0.kind, t.0.key, t.1.clone(), t.2)));
        } else {
            let Some(r) = &g.last_result else { self.fail("no result") };
            same!(self, "order", Some(r.order), m.order);
            same!(self, "winning team", r.win_team, side(m.out[0]));
            same!(self, "gain", r.gain, m.gain);
            same!(self, "match over", r.match_over, m.stage == Stage::MatchDone);
            same!(self, "passed A", r.passed, m.passed_a);
            same!(self, "levels after", r.levels_after, m.levels);
            same!(self, "reset", r.a_reset, m.was_reset);
        }
        let hidden = (0..6).any(|p| m.rules.report != 27 && size(&m.hands[p]) > m.rules.report);
        if hidden {
            self.m.log.push(Ev::CountHidden);
        }
        for e in std::mem::take(&mut self.m.log) {
            for s in self.m.slots {
                self.st.events[e as usize][s] += 1;
            }
        }
    }

    /// After the engine has dealt: undo its gives, and let the model do them again.
    fn deal(&mut self) {
        let mut hands = self.g.hands;
        same!(self, "returns before anyone returned", self.g.tribute.iter().any(|t| t.is_return), false);
        for t in &self.g.tribute {
            hands[t.to as usize][t.card as usize] -= 1;
            hands[t.from as usize][t.card as usize] += 1;
        }
        same!(self, "cards dealt", hands.map(|h| size(&h)), [27; 6]);
        same!(self, "three decks", (0..54).all(|t| hands.iter().map(|h| h[t]).sum::<u8>() == COPIES), true);
        let d = &mut self.st.dealt[self.m.rules.bunched as usize];
        d[0] += 6;
        d[1] += hands.iter().map(fours).sum::<u64>();
        d[2] += hands.iter().filter(|h| h[52] + h[53] == 6).count() as u64;
        self.m.deal(hands, self.g.current);
        self.compare();
    }

    /// Seat `a` gives `t` to seat `b` and gets `c`.
    fn swap(&mut self, a: usize, t: u8, b: usize, c: u8) {
        for h in [&mut self.m.hands, &mut self.g.hands] {
            h[a][t as usize] -= 1;
            h[b][t as usize] += 1;
            h[b][c as usize] -= 1;
            h[a][c as usize] += 1;
        }
    }

    /// What chance hardly ever deals: nine to fifteen cards for one bomb, all jokers, all wild cards.
    fn gather(&mut self) {
        let me = self.rng.below(6) as usize;
        let w = wild(self.m.level);
        let mut want: Vec<u8> = match self.rng.below(5) {
            0 => vec![52, 53],
            1 => vec![w],
            _ => {
                let r = self.rng.below(13) as u8;
                let mut v: Vec<u8> = (0..4).map(|s| r * 4 + s).filter(|&t| t != w).collect();
                v.push(w);
                v
            }
        };
        want = want.iter().flat_map(|&t| [t; COPIES as usize]).collect();
        if want.len() > 6 {
            self.rng.shuffle(&mut want);
            want.truncate(9 + self.rng.below(7) as usize);
        }
        for &t in &want {
            let goal = want.iter().filter(|&&x| x == t).count() as u8;
            while self.m.hands[me][t as usize] < goal {
                let from = (0..6).find(|&p| p != me && self.m.hands[p][t as usize] > 0).unwrap();
                let mut spare: Vec<u8> = list(&self.m.hands[me]).into_iter().filter(|c| !want.contains(c)).collect();
                self.rng.shuffle(&mut spare);
                self.swap(me, spare[0], from, t);
            }
        }
        self.heap = Some(me as u8);
    }

    /// Something out of such a hand that is rarely seen.
    fn show_off(&mut self, hand: &Hand, offered: &[Move]) -> Option<Move> {
        let w = wild(self.m.level);
        if hand[w as usize] == 3 && self.rng.below(2) == 0 {
            let pairs: Vec<u8> = (0..54).filter(|&t| hand[t as usize] > 1 && rank(t) != self.m.level).collect();
            let mut cards = vec![w; 3];
            let mut kind = Kind::Triple;
            if !pairs.is_empty() && self.rng.below(2) == 0 {
                cards.extend([pairs[self.rng.below(pairs.len() as u64) as usize]; 2]);
                cards.sort();
                kind = Kind::FullHouse;
            }
            if self.m.allowed(Play { kind, key: LEVEL_KEY, n: cards.len() as u8 }) {
                return Some(Move::new(kind, LEVEL_KEY, cards));
            }
        }
        let rare = |v: &&Move| v.kind == Kind::JokerBomb || (v.kind == Kind::Bomb && v.cards.len() > 8);
        let v: Vec<&Move> = offered.iter().filter(rare).collect();
        v.get(self.rng.below(v.len().max(1) as u64) as usize).map(|v| (*v).clone())
    }

    /// Now and then, leave the player who must return a card with nothing to return.
    fn starve(&mut self) {
        let me = self.m.turn as usize;
        let w = wild(self.m.level);
        let keep = |t: u8| {
            t == w || rank(t) > TEN || (rank(t) == self.m.level && !self.m.rules.return_level)
        };
        let mut swaps: Vec<(u8, usize)> =
            (0..6).filter(|&p| p != me).flat_map(|p| list(&self.m.hands[p]).into_iter().filter(|&t| rank(t) > TEN).map(move |t| (t, p))).collect();
        self.rng.shuffle(&mut swaps);
        let low: Vec<u8> = list(&self.m.hands[me]).into_iter().filter(|&t| !keep(t)).collect();
        for t in low {
            let (c, p) = swaps.pop().unwrap();
            self.swap(me, t, p, c);
        }
        self.m.log.push(Ev::NothingReturnable);
    }

    fn refuse(&mut self, mv: Move, why: &str) {
        self.st.refused += 1;
        if self.g.apply(&mv).is_ok() {
            self.fail(&format!("engine accepted {} ({:?} {} [{}])", why, mv.kind, mv.key, show(&mv.cards)));
        }
    }

    fn step_return(&mut self) {
        let hand = self.m.hands[self.m.turn as usize];
        let mine = self.m.may_return(&hand);
        let offered = self.g.legal_moves();
        let mut theirs: Vec<u8> = offered.iter().filter(|v| v.kind == Kind::Tribute).flat_map(|v| v.cards.clone()).collect();
        theirs.sort();
        same!(self, "return options", theirs, mine);
        same!(self, "only single cards offered", offered.iter().all(|v| v.kind == Kind::Tribute && v.cards.len() == 1), true);
        let lvl = self.m.level;
        if lvl <= TEN && !self.m.rules.return_level && (0..4).any(|s| s != 1 && hand[(lvl * 4 + s) as usize] > 0) {
            self.m.log.push(Ev::LevelReturnBarred);
        }
        for t in 0..54u8 {
            if !mine.contains(&t) {
                self.refuse(Move::new(Kind::Tribute, 0, vec![t]), "a card that may not be returned");
            }
        }
        self.refuse(Move::pass(), "a pass instead of a return");
        self.refuse(Move::new(Kind::Single, strength(rank(mine[0]), lvl), vec![mine[0]]), "a play before the return");
        let i = self.rng.below(offered.len() as u64) as usize;
        // level cards are few among the options, so prefer them sometimes
        let special = offered.iter().position(|v| rank(v.cards[0]) == lvl);
        let mv = offered[if self.rng.below(3) == 0 { special.unwrap_or(i) } else { i }].clone();
        if let Err(e) = self.g.apply(&mv) {
            self.fail(&format!("engine refused its own return: {e}"));
        }
        self.m.give_back(mv.cards[0]);
    }

    /// Both directions: everything the engine lists is legal, everything reachable is listed.
    fn check_list(&mut self, hand: &Hand, offered: &[Move]) {
        let book = &self.books[self.m.level as usize];
        let w = wild(self.m.level);
        let passes = offered.iter().filter(|v| v.kind == Kind::Pass).count();
        same!(self, "passes offered", passes, self.m.top.is_some() as usize);
        let mut seen: BTreeSet<(Play, u8)> = BTreeSet::new();
        const WILD_PAIR: u8 = 99;
        for v in offered.iter().filter(|v| v.kind != Kind::Pass) {
            let p = Play { kind: v.kind, key: v.key, n: v.cards.len() as u8 };
            if !(holds(hand, &v.cards) && book.is(p, &v.cards) && self.m.allowed(p)) {
                self.fail(&format!("engine lists illegal {:?} [{}]", p, show(&v.cards)));
            }
            // for full houses also note the pair; a pair of two wild cards has any rank
            let pair = if v.kind == Kind::FullHouse {
                let other = |c: &&u8| **c != w && strength(rank(**c), self.m.level) != v.key;
                v.cards.iter().find(other).map_or(WILD_PAIR, |&c| rank(c))
            } else {
                0
            };
            seen.insert((p, pair));
        }
        self.st.listed += offered.len() as u64;
        let mut by_rank = [0u8; 15];
        (0..54u8).filter(|&t| t != w).for_each(|t| by_rank[rank(t) as usize] += hand[t as usize]);
        let mut found = 0;
        for p in &book.pats {
            if !self.m.allowed(p.play) || !book.reachable(p, hand, &by_rank) {
                continue;
            }
            found += 1;
            let ok = if p.play.kind == Kind::FullHouse {
                let r = p.need[1].0;
                // a pair with a natural card of its rank has to be listed as such
                let free = by_rank[r as usize] == 0 || r == self.m.level;
                seen.contains(&(p.play, r)) || (free && seen.contains(&(p.play, WILD_PAIR)))
            } else {
                seen.contains(&(p.play, 0))
            };
            if !ok {
                self.fail(&format!("engine does not list {:?} {:?}", p.play, p.need));
            }
        }
        self.st.reachable += found;
    }

    /// A random set of cards from the hand must be read alike; returns it if it can be played.
    fn check_sample(&mut self, hand: &Hand) -> Option<(Play, Vec<u8>)> {
        let book = &self.books[self.m.level as usize];
        let cards = match self.rng.below(4) {
            0 => {
                let mut all = list(hand);
                self.rng.shuffle(&mut all);
                all.truncate(1 + self.rng.below(8) as usize);
                all.sort();
                all
            }
            _ => (0..20).find_map(|_| {
                let i = self.rng.below(book.pats.len() as u64) as usize;
                book.pick(&book.pats[i], hand, &mut self.rng)
            })?,
        };
        let n = cards.len() as u8;
        let all = book.readings(&cards);
        let mine: BTreeSet<_> = all.iter().copied().filter(|&(kind, key)| self.m.allowed(Play { kind, key, n })).collect();
        let theirs = self.g.legal_interpretations(&cards);
        same!(self, format!("readings of [{}]", show(&cards)), theirs.iter().map(|v| (v.kind, v.key)).collect::<BTreeSet<_>>(), mine);
        same!(self, "cards of a reading", theirs.iter().all(|v| v.cards == cards), true);
        self.st.sampled += 1;
        for &(kind, key) in all.difference(&mine) {
            self.refuse(Move::new(kind, key, cards.clone()), "a play that does not beat the last one");
        }
        if self.rng.below(4) == 0 {
            // a claim that does not fit the cards
            let i = self.rng.below(book.pats.len() as u64) as usize;
            let p = book.pats[i].play;
            if !mine.contains(&(p.kind, p.key)) {
                self.refuse(Move::new(p.kind, p.key, cards.clone()), "a wrong reading");
            }
            // cards the player does not have
            let i = self.rng.below(book.pats.len() as u64) as usize;
            if let Some(c) = book.pick(&book.pats[i], &[COPIES; 54], &mut self.rng) {
                let q = book.pats[i].play;
                if !holds(hand, &c) {
                    same!(self, format!("readings of cards not held [{}]", show(&c)), self.g.legal_interpretations(&c).len(), 0);
                    self.refuse(Move::new(q.kind, q.key, c), "cards not in the hand");
                }
            }
            if self.m.top.is_none() {
                self.refuse(Move::pass(), "a pass by the leader");
            }
            self.refuse(Move::new(Kind::Tribute, 0, vec![cards[0]]), "a return during play");
        }
        let v: Vec<_> = mine.into_iter().collect();
        let (kind, key) = *v.get(self.rng.below(v.len().max(1) as u64) as usize)?;
        Some((Play { kind, key, n }, cards))
    }

    fn step_play(&mut self, style: Style) {
        let me = self.m.turn;
        let hand = self.m.hands[me as usize];
        let offered = self.g.legal_moves();
        self.check_list(&hand, &offered);
        let sample = self.check_sample(&hand);
        let leading = self.m.top.is_none();
        let bomb = |v: &Move| matches!(v.kind, Kind::Bomb | Kind::StraightFlush | Kind::JokerBomb);
        let weight = |v: &Move| (bomb(v), v.key, v.cards.len());
        let from_partner = self.m.top.as_ref().map_or(false, |t| side(t.2) == side(me));
        let plays = offered.iter().filter(|v| v.kind != Kind::Pass);
        let pick = match style {
            Style::Random => Some(&offered[self.rng.below(offered.len() as u64) as usize]),
            Style::Strong if leading => plays.min_by_key(|v| (bomb(v), std::cmp::Reverse(v.cards.len()), v.key)),
            Style::Strong if from_partner => None,
            Style::Strong => plays.min_by_key(|v| weight(v)),
            Style::Weak if leading => plays.filter(|v| v.kind == Kind::Single).min_by_key(|v| v.key),
            Style::Weak => None,
        };
        let mut mv = pick.cloned().unwrap_or_else(Move::pass);
        // also play card sets the engine accepts but may not list
        if let (Style::Random, Some((p, c))) = (style, sample) {
            if mv.kind != Kind::Pass && self.rng.below(3) == 0 {
                mv = Move::new(p.kind, p.key, c);
            }
        }
        if self.heap == Some(me) && self.rng.below(3) == 0 {
            mv = self.show_off(&hand, &offered).unwrap_or(mv);
        }
        if let Err(e) = self.g.apply(&mv) {
            self.fail(&format!("engine refused {:?} {} [{}]: {e}", mv.kind, mv.key, show(&mv.cards)));
        }
        if mv.kind == Kind::Pass {
            self.m.play(None);
        } else {
            let p = Play { kind: mv.kind, key: mv.key, n: mv.cards.len() as u8 };
            let w = wild(self.m.level);
            let wilds = mv.cards.iter().filter(|&&c| c == w).count() as u8;
            *self.st.kinds.entry((p.kind, p.n, wilds)).or_default() += 1;
            let other_level_card = mv.cards.iter().any(|&c| c != w && rank(c) == self.m.level);
            if wilds == 3 && p.key == LEVEL_KEY && !other_level_card {
                match p.kind {
                    Kind::Triple => self.st.three_wilds[0] += 1,
                    Kind::FullHouse => self.st.three_wilds[1] += 1,
                    _ => {}
                }
            }
            self.m.play(Some((p, mv.cards)));
        }
    }

    /// Failures as if the banker had played its A before; they take many rounds to come by.
    fn preset_fails(&mut self) {
        let b = self.m.banker.unwrap() as usize;
        if self.m.rules.a_fail_limit == 3 && self.m.levels[b] == ACE {
            let n = self.rng.below(3).max(self.rng.below(3)) as u8;
            self.g.a_fail[b] = n;
            self.m.fails[b] = n;
        }
    }

    /// What the engine is told: it knows one number of rounds, whoever chose it.
    fn tell(&mut self, mut rules: Rules, ends_after: Option<u32>) -> bool {
        rules.rounds = ends_after.map_or(rules.rounds, |n| n as u8);
        self.g.change(rules)
    }
    fn change_in_play(&mut self) {
        // 14.1: nothing else changes while a round is played
        let mut other = combo(self.rng.below(COMBOS)).0;
        other.rounds = self.g.rules.rounds;
        let before = self.g.save();
        if other != self.g.rules {
            same!(self, "rules changed in a round", self.g.change(other), false);
            same!(self, "the game after that", self.g.save(), before);
            self.st.changed[1] += 1;
        }
        if self.rng.below(12) == 0 {
            self.end_or_not();
        }
    }
    fn end_or_not(&mut self) {
        if self.m.end_early() {
            self.st.changed[2] += 1;
        } else if self.m.take_back() {
            self.st.changed[3] += 1;
        } else {
            return;
        }
        same!(self, "the end is changed", self.tell(self.m.rules.clone(), self.m.ends_after), true);
    }
    fn change_between(&mut self) {
        if self.rng.below(3) == 0 {
            self.end_or_not();
        }
        let rules = combo(self.rng.below(COMBOS)).0;
        if self.rng.below(3) > 0 || (self.m.ends_after.is_some() && rules.rounds != self.m.rules.rounds) {
            return;
        }
        // other people are another match
        same!(self, "other people", self.g.change(Rules { people: 4, ..rules.clone() }), false);
        let may = self.m.change(&rules);
        same!(self, "the rules are changed", self.tell(rules, self.m.ends_after), may);
        self.st.changed[!may as usize] += 1;
        same!(self, "misses after a change", self.g.a_fail, self.m.fails);
    }

    fn run(&mut self) {
        let mut who = styles(&mut self.rng);
        for _ in 0..30 {
            let before = self.m.levels;
            self.deal();
            let starve = self.m.stage == Stage::Returning && self.rng.below(50) == 0;
            if starve {
                self.starve();
            }
            self.heap = None;
            if !starve && self.rng.below(6) == 0 {
                self.gather();
            }
            while matches!(self.m.stage, Stage::Returning | Stage::Playing) {
                self.st.steps += 1;
                if self.changes && self.rng.below(60) == 0 {
                    self.change_in_play();
                }
                if self.m.stage == Stage::Returning {
                    self.step_return();
                } else {
                    self.step_play(who[self.m.turn as usize]);
                }
                self.compare();
            }
            same!(self, "levels before", self.g.last_result.as_ref().unwrap().levels_before, before);
            self.st.rounds += 1;
            self.st.combos[(self.id % COMBOS) as usize] += 1;
            if self.m.stage == Stage::MatchDone {
                self.st.changed[4] += (self.m.ends_after.is_some() && !self.m.passed_a) as u64;
                break;
            }
            if self.changes {
                self.change_between();
            }
            // now and then put the teams back near the top, but leave the tie before an extra round
            let limit = self.m.limit();
            if limit > 0 && self.m.round_no == limit {
                if self.rng.below(4) > 0 {
                    self.preset_fails();
                }
            } else if self.rng.below(12) == 0 {
                let lv = [0, 1].map(|_| 9 + self.rng.below(4) as u8);
                self.g.team_level = lv;
                self.m.levels = lv;
                self.preset_fails();
            }
            if self.rng.below(3) == 0 {
                who = styles(&mut self.rng);
            }
            let no = self.g.round_no;
            self.g.next_round();
            same!(self, "round number", self.g.round_no, no + 1);
        }
        self.st.matches += 1;
    }
}

fn one_match(id: u64, books: &[Book], changes: bool) -> Stats {
    let mut rng = Rng::new(id ^ 0x5eed_0000_0000);
    let (rules, slots) = combo(id % COMBOS);
    let mut g = GameOfSix::new(rng.below(u64::MAX), rules.clone());
    let (mut levels, mut banker) = ([0u8; 2], None);
    if rng.below(5) > 0 {
        let low = [0, 0, 8, 10, 12][rng.below(5) as usize];
        levels = [0, 1].map(|_| low + rng.below(13 - low as u64) as u8);
        banker = Some(rng.below(2) as u8);
        g = GameOfSix::starting_at(rng.below(u64::MAX), rules.clone(), levels, banker.unwrap());
    }
    let m = Model {
        rules,
        levels,
        fails: [0; 2],
        banker,
        level: 0,
        stage: Stage::Playing,
        hands: [[0; 54]; SEATS],
        played: [[0; 54]; SEATS],
        history: vec![],
        turn: 0,
        top: None,
        passed: vec![],
        sat_out: [false; SEATS],
        out: vec![],
        order: None,
        gain: 0,
        was_reset: false,
        winner: None,
        round_no: 0,
        ends_after: None,
        passed_a: false,
        gives: vec![],
        returns: vec![],
        anti: false,
        slots,
        log: vec![],
    };
    let mut d = Duel { g, m, books, rng, id, heap: None, changes, st: Stats::new() };
    d.run();
    d.st
}

fn amount(var: &str, default: u64) -> u64 {
    std::env::var(var).ok().and_then(|s| s.parse().ok()).unwrap_or(default)
}

fn threads() -> usize {
    std::thread::available_parallelism().map_or(4, |n| n.get())
}

#[test]
fn whole_rounds() {
    rounds(amount("ROUNDS", if cfg!(debug_assertions) { 1_000 } else { 60_000 }), false);
}
/// The same while the host changes the rules, and ends matches early or thinks better of it.
#[test]
fn whole_rounds_with_changes() {
    rounds(amount("ROUNDS", if cfg!(debug_assertions) { 1_000 } else { 60_000 }) / 2, true);
}
fn rounds(goal: u64, changes: bool) {
    let t0 = Instant::now();
    let books: Vec<Book> = (0..13).map(Book::new).collect();
    let (next, done) = (AtomicU64::new(0), AtomicU64::new(0));
    let total = Mutex::new(Stats::new());
    std::thread::scope(|s| {
        for _ in 0..threads() {
            s.spawn(|| {
                let mut mine = Stats::new();
                while done.load(Ordering::Relaxed) < goal {
                    let st = one_match(next.fetch_add(1, Ordering::Relaxed), &books, changes);
                    done.fetch_add(st.rounds, Ordering::Relaxed);
                    mine.add(&st);
                }
                total.lock().unwrap().add(&mine);
            });
        }
    });
    let st = total.into_inner().unwrap();
    println!(
        "{} rounds, {} matches, {} steps in {:.1?}; {} listed moves checked, {} reachable plays looked up, {} sampled sets, {} illegal plays refused",
        st.rounds, st.matches, st.steps, t0.elapsed(), st.listed, st.reachable, st.sampled, st.refused
    );
    println!("{} rules changed, {} changes refused, {} ends announced, {} taken back, {} matches ended early", st.changed[0], st.changed[1], st.changed[2], st.changed[3], st.changed[4]);
    if changes {
        // the table of events is about rules that stay
        assert!(goal < 10_000 || st.changed.iter().all(|&n| n > 0));
        return;
    }
    for ((kind, n, w), c) in &st.kinds {
        println!("  played {kind:?} of {n}{}: {c}", ["", " with one wild", " with two", " with three"][*w as usize]);
    }
    println!("  three wild cards as three level cards: {} alone, {} in a full house", st.three_wilds[0], st.three_wilds[1]);
    for from in (0..N_SLOTS).step_by(12) {
        let part = from..N_SLOTS.min(from + 12);
        println!("{:>22} {}", "", SLOTS[part.clone()].iter().map(|s| format!("{s:>14}")).collect::<String>());
        for &e in EVENTS {
            let row: String = st.events[e as usize][part.clone()].iter().map(|n| format!("{n:>14}")).collect();
            println!("{:>22} {row}", format!("{e:?}"));
        }
    }
    println!("rounds of each of the {COMBOS} combinations: {} to {}", st.combos.iter().min().unwrap(), st.combos.iter().max().unwrap());
    let mean = st.dealt.map(|d| d[1] as f64 / d[0] as f64);
    for (i, name) in ["shuffled", "bunched"].iter().enumerate() {
        let d = st.dealt[i];
        println!("{name}: {} hands, {:.3} ranks of four or more in a hand, all jokers in {}", d[0], mean[i], d[2]);
    }
    if goal >= 50_000 {
        assert!(st.combos.iter().all(|&n| n > 0), "a combination of options was never played");
        for n in 4..=LONGEST as u8 {
            for wilds in n.saturating_sub(12)..=3 {
                assert!(st.kinds.contains_key(&(Kind::Bomb, n, wilds)), "no bomb of {n} with {wilds} wild cards");
            }
        }
        assert!(st.kinds.contains_key(&(Kind::JokerBomb, 6, 0)), "no six jokers");
        assert!(st.three_wilds.iter().all(|&n| n > 0), "never three wild cards as level cards");
        for &e in EVENTS {
            for (i, s) in SLOTS.iter().enumerate() {
                let n = st.events[e as usize][i];
                assert_eq!(n == 0, impossible(e, i), "{e:?} happened {n} times with {s}");
            }
        }
    }
}

// ---------------------------------------------------------------- arbitrary sets of cards

/// One to sixteen cards out of three decks, mostly combinations and near misses.
fn some_cards(book: &Book, rng: &mut Rng) -> Vec<u8> {
    let w = wild(book.level);
    let mut deck: Hand = [COPIES; 54];
    let mut cards = Vec::new();
    if rng.below(10) == 0 {
        // a few neighbouring ranks
        let base = rng.below(13);
        let width = 1 + rng.below(5);
        for _ in 0..1 + rng.below(16) {
            let t = match rng.below(12) {
                0 => w,
                1 => 52 + rng.below(2) as u8,
                _ => ((base + rng.below(width)) % 13 * 4 + rng.below(4)) as u8,
            };
            if deck[t as usize] > 0 {
                deck[t as usize] -= 1;
                cards.push(t);
            }
        }
        if cards.is_empty() {
            cards.push(w);
        }
    } else {
        // kinds first, so that the many full houses do not crowd out the rest
        let kind = rng.below(12);
        let of_kind: Vec<&Pattern> = book.pats.iter().filter(|p| p.play.kind as u64 == kind).collect();
        while cards.is_empty() {
            let p = match of_kind.len() {
                0 => &book.pats[rng.below(book.pats.len() as u64) as usize],
                n => of_kind[rng.below(n as u64) as usize],
            };
            cards = book.pick(p, &deck, rng).unwrap_or_default();
        }
        cards.iter().for_each(|&c| deck[c as usize] -= 1);
        for _ in 0..[0, 0, 0, 1, 1, 2][rng.below(6) as usize] {
            let t = match rng.below(4) {
                0 => w,
                1 => rng.below(54) as u8,
                _ => {
                    // a neighbour of a card that is there
                    let c = cards[rng.below(cards.len() as u64) as usize] as i32;
                    (c + rng.below(11) as i32 - 5).rem_euclid(54) as u8
                }
            };
            if deck[t as usize] == 0 {
                continue;
            }
            deck[t as usize] -= 1;
            match rng.below(6) {
                0 if cards.len() <= LONGEST => cards.push(t),
                1 if cards.len() > 1 => drop(cards.pop()),
                _ => {
                    let i = rng.below(cards.len() as u64) as usize;
                    cards[i] = t;
                }
            }
        }
    }
    cards.sort();
    cards
}

#[test]
fn any_cards() {
    let goal = amount("SETS", if cfg!(debug_assertions) { 20_000 } else { 5_000_000 });
    let t0 = Instant::now();
    let books: Vec<Book> = (0..13).map(Book::new).collect();
    let n_threads = threads() as u64;
    // sets, valid, with one wild, two, three, with several readings, plays tried, accepted, checked by `brute`
    let total = Mutex::new([0u64; 9]);
    std::thread::scope(|s| {
        for k in 0..n_threads {
            let (books, total) = (&books, &total);
            s.spawn(move || {
                let mut rng = Rng::new(0xca4d_5000 + k);
                let mut game = GameOfSix::new(k, Rules { people: 6, ..Rules::default() });
                let mut c = [0u64; 9];
                for i in 0..goal.div_ceil(n_threads) {
                    let level = rng.below(13) as u8;
                    let book = &books[level as usize];
                    let cards = some_cards(book, &mut rng);
                    let wilds = cards.iter().filter(|&&x| x == wild(level)).count();
                    let want = book.readings(&cards);
                    let ctx = || format!("[{}] at level {}", show(&cards), level);
                    // three wild cards stand for 24,804 sets of cards, so only some of those
                    if wilds < 3 || i % 32 == 0 {
                        assert_eq!(brute(&cards, level), want, "the two reference readings differ: {}", ctx());
                        c[8] += 1;
                    }
                    let got = classify_for(&cards, level, 3);
                    let set: BTreeSet<_> = got.iter().map(|v| (v.kind, v.key)).collect();
                    assert_eq!(set, want, "engine (left) and reference (right) differ: {}", ctx());
                    assert!(got.len() == set.len() && got.iter().all(|v| v.cards == cards), "{}: {:?}", ctx(), got);
                    c[0] += 1;
                    c[1] += !want.is_empty() as u64;
                    if wilds > 0 {
                        c[1 + wilds] += 1;
                    }
                    c[5] += (want.len() > 1) as u64;
                    if i % 4 == 0 {
                        try_plays(&mut game, book, &cards, &want, &mut rng, &mut c);
                    }
                }
                let mut t = total.lock().unwrap();
                t.iter_mut().zip(c).for_each(|(a, b)| *a += b);
            });
        }
    });
    let t = total.into_inner().unwrap();
    println!(
        "{} sets in {:.1?}: {} valid, {} with one wild, {} with two, {} with three, {} with several readings; {} plays tried, {} accepted; {} sets read by trying every card",
        t[0], t0.elapsed(), t[1], t[2], t[3], t[4], t[5], t[6], t[7], t[8]
    );
}

/// Puts the cards into a hand and claims right and wrong readings against a random last play.
fn try_plays(game: &mut GameOfSix, book: &Book, cards: &[u8], want: &BTreeSet<(Kind, u8)>, rng: &mut Rng, c: &mut [u64; 9]) {
    let me = game.current as usize;
    let mut hand: Hand = [0; 54];
    cards.iter().for_each(|&t| hand[t as usize] += 1);
    let extra = (0..54).find(|&t| hand[t] < COPIES).unwrap();
    hand[extra] += 1;
    game.level = book.level;
    game.hands[me] = hand;
    // often a last play of the same kind, so that keys matter
    let kind = want.iter().next().map(|x| x.0);
    let p = loop {
        let p = &book.pats[rng.below(book.pats.len() as u64) as usize];
        if kind.map_or(true, |k| k == p.play.kind) || rng.below(20) == 0 {
            break p;
        }
    };
    let top = if rng.below(4) == 0 { None } else { book.pick(p, &[COPIES; 54], rng).filter(|x| book.is(p.play, x)) };
    game.last_move = top.as_ref().map(|x| Move::new(p.play.kind, p.play.key, x.clone()));
    game.last_player = (me as u8 + 5) % 6;
    let n = cards.len() as u8;
    let mut claims: Vec<(Kind, u8)> = want.iter().copied().collect();
    for _ in 0..3 {
        let q = book.pats[rng.below(book.pats.len() as u64) as usize].play;
        claims.push((q.kind, q.key));
        claims.extend(want.iter().next().map(|x| (x.0, rng.below(16) as u8)));
    }
    for (kind, key) in claims {
        let legal = want.contains(&(kind, key)) && (top.is_none() || beats(Play { kind, key, n }, p.play));
        let mut g = game.clone();
        let ok = g.apply(&Move::new(kind, key, cards.to_vec())).is_ok();
        assert_eq!(
            ok, legal,
            "apply {:?} {} [{}] at level {} on {:?} {:?}", kind, key, show(cards), book.level, p.play, top.as_ref().map(|x| show(x))
        );
        if !ok {
            assert_eq!(g.hands, game.hands, "a refused play changed the hands");
        }
        c[6] += 1;
        c[7] += ok as u64;
    }
}

/// Section 5 and 13: every play against every other, with cards for each.
#[test]
fn who_beats_whom() {
    let mut rng = Rng::new(0xbea7);
    let mut game = GameOfSix::new(1, Rules { people: 6, ..Rules::default() });
    let me = game.current as usize;
    let (mut pairs, mut won) = (0, 0);
    for level in [0, 7, 12] {
        let book = Book::new(level);
        let mut all: Vec<(Play, Vec<u8>)> = Vec::new();
        for (&play, pats) in &book.by_play {
            let p = &book.pats[pats[0]];
            let cards = (0..200).find_map(|_| book.pick(p, &[COPIES; 54], &mut rng).filter(|c| book.is(play, c)));
            match cards {
                Some(c) => all.push((play, c)),
                // there are only twelve level cards, the wild ones among them
                None => assert!(play.kind == Kind::Bomb && play.key == LEVEL_KEY && play.n > 12, "no cards for {play:?}"),
            }
        }
        game.level = level;
        for (a, cards) in &all {
            let mut hand: Hand = [0; 54];
            cards.iter().for_each(|&t| hand[t as usize] += 1);
            let extra = (0..54).find(|&t| hand[t] < COPIES).unwrap();
            hand[extra] += 1;
            game.hands[me] = hand;
            for (b, last) in &all {
                game.last_move = Some(Move::new(b.kind, b.key, last.clone()));
                game.last_player = (me as u8 + 5) % 6;
                let ok = game.clone().apply(&Move::new(a.kind, a.key, cards.clone())).is_ok();
                assert_eq!(ok, beats(*a, *b), "{a:?} [{}] on {b:?} [{}] at level {level}", show(cards), show(last));
                pairs += 1;
                won += ok as u64;
            }
        }
    }
    println!("{pairs} pairs of plays, {won} times the first beats the second");
}

/// 13: the table of places against the points.
#[test]
fn table_of_places() {
    let table = [
        (2, 3, 3), (2, 4, 3), (3, 4, 2), (2, 5, 2), (2, 6, 1), (3, 5, 1), (4, 5, 1), (3, 6, 0), (4, 6, 0), (5, 6, 0),
    ];
    for (a, b, levels) in table {
        let (mut own, mut other) = ([0u8, 2, 4].into_iter(), [1u8, 3, 5].into_iter());
        let order = [1, 2, 3, 4, 5, 6].map(|i| if [1, a, b].contains(&i) { own.next() } else { other.next() }.unwrap());
        assert_eq!(gain(&order), levels, "partners in places {a} and {b}");
    }
}

/// Ranks, jokers aside, of which the hand has four cards or more.
fn fours(h: &Hand) -> u64 {
    (0..13).filter(|r| h[r * 4..r * 4 + 4].iter().sum::<u8>() >= 4).count() as u64
}

/// 1.6 and 13, the cards that are not shuffled.
fn bunched_deal(rng: &mut Rng) -> [Hand; SEATS] {
    let mut piles: Vec<Vec<u8>> = (0..13u8).map(|r| (0..12).map(|i| r * 4 + i / 3).collect()).collect();
    piles.push(vec![52, 52, 52, 53, 53, 53]);
    rng.shuffle(&mut piles);
    let mut deck = piles.concat();
    for _ in 0..45 {
        let c = deck.remove(rng.below(162) as usize);
        deck.insert(rng.below(162) as usize, c);
    }
    deck.rotate_left(rng.below(162) as usize);
    let mut hands = [[0; 54]; SEATS];
    let mut cards = deck.into_iter();
    for n in [5, 5, 5, 5, 5, 2] {
        for h in &mut hands {
            cards.by_ref().take(n).for_each(|c| h[c as usize] += 1);
        }
    }
    hands
}

/// 1.6 and 13: how the cards of a rank spread over the seats, in the engine's deals and in those above.
#[test]
fn bunched_deals() {
    const DEALS: u64 = 40_000;
    let mut rng = Rng::new(0xb0b5);
    let rules = Rules { people: 6, bunched: true, ..Rules::default() };
    // share of each spread, from the seat with the most cards on, and ranks of four or more by seat
    let mut spread: BTreeMap<(bool, [u8; SEATS]), [f64; 2]> = BTreeMap::new();
    let mut by_seat = [[0.0; SEATS]; 2];
    for seed in 0..DEALS {
        for (i, hands) in [GameOfSix::new(seed, rules.clone()).hands, bunched_deal(&mut rng)].iter().enumerate() {
            for r in 0..14 {
                let mut n = hands.map(|h| h[r * 4..54.min(r * 4 + 4)].iter().sum::<u8>());
                let most = (0..6).max_by_key(|&s| (n[s], std::cmp::Reverse(s))).unwrap();
                n.rotate_left(most);
                spread.entry((r == 13, n)).or_default()[i] += 1.0 / (DEALS * if r == 13 { 1 } else { 13 }) as f64;
            }
            (0..6).for_each(|s| by_seat[i][s] += fours(&hands[s]) as f64 / DEALS as f64);
        }
    }
    let worst = |jokers| {
        let of = spread.iter().filter(|(k, _)| k.0 == jokers).map(|(k, v)| ((v[0] - v[1]).abs(), k.1, *v));
        of.max_by(|a, b| a.0.total_cmp(&b.0)).unwrap()
    };
    println!("{DEALS} bunched deals: ranks of four or more by seat {by_seat:.3?}; largest differences {:.4?} {:.4?}", worst(false), worst(true));
    assert!(worst(false).0 < 0.005, "{:?}", worst(false));
    assert!(worst(true).0 < 0.02, "{:?}", worst(true));
    assert!((0..6).all(|s| (by_seat[0][s] - by_seat[1][s]).abs() < 0.05), "{by_seat:?}");
}

/// 7: chance decides who opens the first round.
#[test]
fn first_opener() {
    for (bunched, tribute) in [(false, true), (true, true), (false, false), (true, false)] {
        let rules = Rules { people: 6, bunched, tribute, ..Rules::default() };
        let mut n = [0; SEATS];
        (0..12000).for_each(|seed| n[GameOfSix::new(seed, rules.clone()).current as usize] += 1);
        assert!(n.iter().all(|&x| (1800..2200).contains(&x)), "bunched {bunched}, tribute {tribute}: {n:?}");
    }
}
