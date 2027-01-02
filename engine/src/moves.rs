// Derived from guandan-rl (https://github.com/wlx7/guandan-rl, commit f2fe08e), Copyright (c) 2026 wlx7,
// MIT License (licenses/guandan-rl.txt). Changed for this project.
//! Card combinations: classification (all interpretations of a card set, used for human
//! input) and legal-move generation (used by the AI).

use crate::cards::*;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
#[repr(u8)]
pub enum Kind {
    Pass = 0,
    Single = 1,
    Pair = 2,
    Triple = 3,
    FullHouse = 4,     // 三带二
    Straight = 5,      // 顺子 (5)
    Tube = 6,          // 三连对 (木板)
    Plate = 7,         // 二连三 (钢板)
    Bomb = 8,          // 4..10 同点炸弹, with three decks up to 15
    StraightFlush = 9, // 同花顺
    JokerBomb = 10,    // 四大天王, 六大天王
    Tribute = 11,      // 还贡 (phase action)
}

pub const NUM_KINDS: usize = 12;

impl Kind {
    pub fn from_u8(v: u8) -> Option<Kind> {
        use Kind::*;
        Some(match v {
            0 => Pass,
            1 => Single,
            2 => Pair,
            3 => Triple,
            4 => FullHouse,
            5 => Straight,
            6 => Tube,
            7 => Plate,
            8 => Bomb,
            9 => StraightFlush,
            10 => JokerBomb,
            11 => Tribute,
            _ => return None,
        })
    }
    pub fn name(self) -> &'static str {
        use Kind::*;
        match self {
            Pass => "不出",
            Single => "单张",
            Pair => "对子",
            Triple => "三同张",
            FullHouse => "三带二",
            Straight => "顺子",
            Tube => "三连对",
            Plate => "钢板",
            Bomb => "炸弹",
            StraightFlush => "同花顺",
            JokerBomb => "天王炸",
            Tribute => "还贡",
        }
    }
}

/// A concrete move. `key` orders moves of the same kind:
/// * Single/Pair/Triple/FullHouse/Bomb: `strength()` of the (triple) rank
/// * Straight/Tube/Plate/StraightFlush: start position (0 = A low)
#[derive(Clone, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct Move {
    pub kind: Kind,
    pub key: u8,
    pub cards: Vec<u8>,
}

impl Move {
    pub fn pass() -> Move {
        Move { kind: Kind::Pass, key: 0, cards: vec![] }
    }

    pub fn new(kind: Kind, key: u8, mut cards: Vec<u8>) -> Move {
        cards.sort_unstable();
        Move { kind, key, cards }
    }

    #[inline]
    pub fn is_pass(&self) -> bool {
        self.kind == Kind::Pass
    }

    #[inline]
    pub fn is_bomb(&self) -> bool {
        matches!(self.kind, Kind::Bomb | Kind::StraightFlush | Kind::JokerBomb)
    }

    /// Bomb class: 4张=0, 5张=1, 同花顺=2, 6张=3, ..., 10张=7, ..., 15张=12, 天王炸=13.
    pub fn bomb_class(&self) -> u8 {
        match self.kind {
            Kind::Bomb => {
                let n = self.cards.len() as u8;
                if n <= 5 {
                    n - 4
                } else {
                    n - 3
                }
            }
            Kind::StraightFlush => 2,
            Kind::JokerBomb => 13,
            _ => 0,
        }
    }

    #[inline]
    pub fn power(&self) -> u16 {
        self.bomb_class() as u16 * 32 + self.key as u16
    }

    /// Whether `self` may be played on top of `prev`.
    pub fn beats(&self, prev: &Move) -> bool {
        if self.is_pass() || self.kind == Kind::Tribute {
            return false;
        }
        if prev.is_pass() {
            return true;
        }
        if self.is_bomb() {
            if prev.is_bomb() {
                self.power() > prev.power()
            } else {
                true
            }
        } else {
            self.kind == prev.kind && self.key > prev.key && self.cards.len() == prev.cards.len()
        }
    }

    pub fn nwild(&self, level: u8) -> u8 {
        let w = wild_type(level);
        self.cards.iter().filter(|&&c| c == w).count() as u8
    }

    pub fn describe(&self, level: u8) -> String {
        match self.kind {
            Kind::Pass => "不出".into(),
            Kind::Straight | Kind::Tube | Kind::Plate | Kind::StraightFlush => {
                let len = match self.kind {
                    Kind::Tube => 3,
                    Kind::Plate => 2,
                    _ => 5,
                };
                let a = RANK_NAMES[seq_rank(self.key) as usize];
                let b = RANK_NAMES[seq_rank(self.key + len - 1) as usize];
                format!("{} {}-{}", self.kind.name(), a, b)
            }
            Kind::JokerBomb => "天王炸".into(),
            Kind::Tribute => format!("还贡 {}", card_name(self.cards[0])),
            Kind::Bomb => {
                let r = rank_from_strength(self.key, level);
                format!("{}张{}炸弹", self.cards.len(), RANK_NAMES[r as usize])
            }
            _ => {
                let r = rank_from_strength(self.key, level);
                format!("{} {}", self.kind.name(), RANK_NAMES[r as usize])
            }
        }
    }
}

pub fn rank_from_strength(key: u8, level: u8) -> u8 {
    if key >= 14 {
        key - 1
    } else if key == 13 {
        level
    } else {
        key
    }
}

/// Summary of a hand used by the generators.
#[derive(Clone, Debug)]
pub struct Info {
    pub level: u8,
    pub cnt: [u8; 13],      // natural counts per rank (wild cards excluded)
    pub sc: [[u8; 4]; 13],  // natural counts per rank and suit
    pub w: u8,              // number of wild cards
    pub sj: u8,
    pub bj: u8,
    pub sfm: [[bool; 4]; 13], // card belongs to a possible straight flush
}

impl Info {
    pub fn new(hand: &Hand, level: u8) -> Info {
        let wt = wild_type(level);
        let mut cnt = [0u8; 13];
        let mut sc = [[0u8; 4]; 13];
        let mut w = 0u8;
        for t in 0..52u8 {
            let c = hand[t as usize];
            if c == 0 {
                continue;
            }
            if t == wt {
                w += c;
            } else {
                let r = rank_of(t) as usize;
                sc[r][suit_of(t) as usize] += c;
                cnt[r] += c;
            }
        }
        let mut info = Info { level, cnt, sc, w, sj: hand[52], bj: hand[53], sfm: [[false; 4]; 13] };
        for s in 0..4 {
            for p in 0..=9u8 {
                let mut missing = 0;
                for i in 0..5 {
                    if info.sc[seq_rank(p + i) as usize][s] == 0 {
                        missing += 1;
                    }
                }
                if missing <= info.w {
                    for i in 0..5 {
                        let r = seq_rank(p + i) as usize;
                        if info.sc[r][s] > 0 {
                            info.sfm[r][s] = true;
                        }
                    }
                }
            }
        }
        info
    }
}

/// Picks concrete cards of a rank, preferring suits that do not belong to a potential
/// straight flush (keeps straight flushes intact).
struct Picker<'a> {
    info: &'a Info,
    used: [[u8; 4]; 13],
}

impl<'a> Picker<'a> {
    fn new(info: &'a Info) -> Self {
        Picker { info, used: [[0; 4]; 13] }
    }
    fn take(&mut self, r: u8, k: u8, out: &mut Vec<u8>) {
        let ru = r as usize;
        for _ in 0..k {
            let mut best: Option<(i32, usize)> = None;
            for s in 0..4 {
                let avail = self.info.sc[ru][s] as i32 - self.used[ru][s] as i32;
                if avail <= 0 {
                    continue;
                }
                let score = (self.info.sfm[ru][s] as i32) * 10 - avail;
                if best.map_or(true, |(b, _)| score < b) {
                    best = Some((score, s));
                }
            }
            let s = best.expect("picker: no card available").1;
            self.used[ru][s] += 1;
            out.push(ctype(r, s as u8));
        }
    }
}

fn wilds(level: u8, k: u8, out: &mut Vec<u8>) {
    for _ in 0..k {
        out.push(wild_type(level));
    }
}

fn same_rank_move(info: &Info, r: u8, n: u8, kind: Kind) -> Option<Move> {
    let c = info.cnt[r as usize];
    let nat = c.min(n);
    let need = n - nat;
    if need > info.w || (nat == 0 && r != info.level) {
        return None;
    }
    let mut cards = Vec::with_capacity(n as usize);
    Picker::new(info).take(r, nat, &mut cards);
    wilds(info.level, need, &mut cards);
    Some(Move::new(kind, strength(r, info.level), cards))
}

pub fn gen_singles(info: &Info, out: &mut Vec<Move>) {
    for r in 0..13u8 {
        if let Some(m) = same_rank_move(info, r, 1, Kind::Single) {
            out.push(m);
        }
    }
    if info.sj > 0 {
        out.push(Move::new(Kind::Single, 14, vec![SJ]));
    }
    if info.bj > 0 {
        out.push(Move::new(Kind::Single, 15, vec![BJ]));
    }
}

pub fn gen_pairs(info: &Info, out: &mut Vec<Move>) {
    for r in 0..13u8 {
        if let Some(m) = same_rank_move(info, r, 2, Kind::Pair) {
            out.push(m);
        }
    }
    if info.sj >= 2 {
        out.push(Move::new(Kind::Pair, 14, vec![SJ, SJ]));
    }
    if info.bj >= 2 {
        out.push(Move::new(Kind::Pair, 15, vec![BJ, BJ]));
    }
}

pub fn gen_triples(info: &Info, out: &mut Vec<Move>) {
    for r in 0..13u8 {
        if let Some(m) = same_rank_move(info, r, 3, Kind::Triple) {
            out.push(m);
        }
    }
}

pub fn gen_bombs(info: &Info, out: &mut Vec<Move>) {
    gen_bombs_for(info, 2, out);
}

fn gen_bombs_for(info: &Info, decks: u8, out: &mut Vec<Move>) {
    for r in 0..13u8 {
        let c = info.cnt[r as usize];
        if c == 0 {
            continue;
        }
        let total = c + info.w;
        for size in 4..=total {
            let nat = c.min(size);
            let need = size - nat;
            let mut cards = Vec::with_capacity(size as usize);
            Picker::new(info).take(r, nat, &mut cards);
            wilds(info.level, need, &mut cards);
            out.push(Move::new(Kind::Bomb, strength(r, info.level), cards));
        }
    }
    gen_straight_flushes(info, out);
    if info.sj == decks && info.bj == decks {
        out.push(Move::new(Kind::JokerBomb, 0, [SJ, BJ].into_iter().flat_map(|j| vec![j; decks as usize]).collect()));
    }
}

pub fn gen_straight_flushes(info: &Info, out: &mut Vec<Move>) {
    for s in 0..4u8 {
        for p in 0..=9u8 {
            let mut need = 0;
            for i in 0..5 {
                if info.sc[seq_rank(p + i) as usize][s as usize] == 0 {
                    need += 1;
                }
            }
            if need > info.w {
                continue;
            }
            let mut cards = Vec::with_capacity(5);
            for i in 0..5 {
                let r = seq_rank(p + i);
                if info.sc[r as usize][s as usize] > 0 {
                    cards.push(ctype(r, s));
                }
            }
            wilds(info.level, need, &mut cards);
            out.push(Move::new(Kind::StraightFlush, p, cards));
        }
    }
}

pub fn gen_full_houses(info: &Info, out: &mut Vec<Move>) {
    // triple options: (rank, natural used, wilds)
    let mut triples = [(0u8, 0u8, 0u8); 13];
    let mut nt = 0usize;
    for r in 0..13u8 {
        let c = info.cnt[r as usize];
        // three wild cards are three level cards
        if c == 0 && r != info.level {
            continue;
        }
        let nat = c.min(3);
        let need = 3 - nat;
        if need <= info.w {
            triples[nt] = (r, nat, need);
            nt += 1;
        }
    }
    if nt == 0 {
        return;
    }
    // pair options: (rank or 13/14 for jokers or 255 for wild pair, natural used, wilds)
    let mut pairs = [(0u8, 0u8, 0u8); 16];
    let mut np = 0usize;
    for r in 0..13u8 {
        let c = info.cnt[r as usize];
        if c >= 2 {
            pairs[np] = (r, 2, 0);
            np += 1;
        } else if c == 1 && info.w >= 1 {
            pairs[np] = (r, 1, 1);
            np += 1;
        }
    }
    if info.w >= 2 {
        pairs[np] = (255, 0, 2);
        np += 1;
    }
    if info.sj >= 2 {
        pairs[np] = (13, 2, 0);
        np += 1;
    }
    if info.bj >= 2 {
        pairs[np] = (14, 2, 0);
        np += 1;
    }
    for &(tr, tn, tw) in &triples[..nt] {
        for &(pr, pn, pw) in &pairs[..np] {
            if pr == tr || tw + pw > info.w {
                continue;
            }
            let mut cards = Vec::with_capacity(5);
            let mut pk = Picker::new(info);
            pk.take(tr, tn, &mut cards);
            match pr {
                13 => cards.extend_from_slice(&[SJ, SJ]),
                14 => cards.extend_from_slice(&[BJ, BJ]),
                255 => {}
                _ => pk.take(pr, pn, &mut cards),
            }
            wilds(info.level, tw + pw, &mut cards);
            out.push(Move::new(Kind::FullHouse, strength(tr, info.level), cards));
        }
    }
}

/// Five natural cards of one suit are a straight flush, never a plain straight. If the picked
/// cards (one per rank) are all one suit, swap one for another suit the hand holds, preferring
/// a card that does not belong to a potential straight flush. False when the hand has no other
/// suit for any of these ranks, i.e. there is no plain straight here.
pub(crate) fn mix_suits(sc: &[[u8; 4]; 13], sfm: &[[bool; 4]; 13], cards: &mut [u8]) -> bool {
    let s0 = suit_of(cards[0]);
    if cards.iter().any(|&t| suit_of(t) != s0) {
        return true;
    }
    let mut best: Option<(i32, usize, u8)> = None;
    for (i, &t) in cards.iter().enumerate() {
        let r = rank_of(t) as usize;
        for s in (0..4u8).filter(|&s| s != s0 && sc[r][s as usize] > 0) {
            let score = (sfm[r][s as usize] as i32) * 10 - sc[r][s as usize] as i32;
            if best.map_or(true, |(b, _, _)| score < b) {
                best = Some((score, i, s));
            }
        }
    }
    match best {
        Some((_, i, s)) => {
            cards[i] = ctype(rank_of(cards[i]), s);
            true
        }
        None => false,
    }
}

fn gen_sequences(info: &Info, kind: Kind, width: u8, mult: u8, out: &mut Vec<Move>) {
    let max_start = 14 - width; // positions 0..=13
    for p in 0..=max_start {
        let mut need = 0u8;
        for i in 0..width {
            let c = info.cnt[seq_rank(p + i) as usize];
            need += mult.saturating_sub(c);
        }
        if need > info.w {
            continue;
        }
        let mut cards = Vec::with_capacity((width * mult) as usize);
        let mut pk = Picker::new(info);
        for i in 0..width {
            let r = seq_rank(p + i);
            let nat = info.cnt[r as usize].min(mult);
            pk.take(r, nat, &mut cards);
        }
        if kind == Kind::Straight && need == 0 && !mix_suits(&info.sc, &info.sfm, &mut cards) {
            // Only a wild card in the place of a natural one keeps it from being a straight flush.
            if info.w == 0 {
                continue;
            }
            cards.remove(0);
            need = 1;
        }
        wilds(info.level, need, &mut cards);
        out.push(Move::new(kind, p, cards));
    }
}

pub fn gen_straights(info: &Info, out: &mut Vec<Move>) {
    gen_sequences(info, Kind::Straight, 5, 1, out);
}
pub fn gen_tubes(info: &Info, out: &mut Vec<Move>) {
    gen_sequences(info, Kind::Tube, 3, 2, out);
}
pub fn gen_plates(info: &Info, out: &mut Vec<Move>) {
    gen_sequences(info, Kind::Plate, 2, 3, out);
}

/// All legal moves for `hand`. `prev` is the move to beat (None when leading).
/// When following, `Pass` is included as the first move.
pub fn legal_moves(hand: &Hand, level: u8, prev: Option<&Move>) -> Vec<Move> {
    legal_moves_for(hand, level, prev, 2)
}

/// `decks`: 2 for four people, 3 for six.
pub fn legal_moves_for(hand: &Hand, level: u8, prev: Option<&Move>, decks: u8) -> Vec<Move> {
    let info = Info::new(hand, level);
    let mut out = Vec::with_capacity(if prev.is_some() { 64 } else { 192 });
    match prev {
        None => {
            gen_singles(&info, &mut out);
            gen_pairs(&info, &mut out);
            gen_triples(&info, &mut out);
            gen_full_houses(&info, &mut out);
            gen_straights(&info, &mut out);
            gen_tubes(&info, &mut out);
            gen_plates(&info, &mut out);
            gen_bombs_for(&info, decks, &mut out);
        }
        Some(pm) => {
            out.push(Move::pass());
            if !pm.is_bomb() {
                match pm.kind {
                    Kind::Single => gen_singles(&info, &mut out),
                    Kind::Pair => gen_pairs(&info, &mut out),
                    Kind::Triple => gen_triples(&info, &mut out),
                    Kind::FullHouse => gen_full_houses(&info, &mut out),
                    Kind::Straight => gen_straights(&info, &mut out),
                    Kind::Tube => gen_tubes(&info, &mut out),
                    Kind::Plate => gen_plates(&info, &mut out),
                    _ => {}
                }
            }
            gen_bombs_for(&info, decks, &mut out);
            out.retain(|m| m.is_pass() || m.beats(pm));
        }
    }
    // dedupe (identical card sets with identical meaning)
    let start = usize::from(!out.is_empty() && out[0].is_pass());
    if out.len() > start + 1 {
        out[start..].sort_unstable();
        let mut w = start + 1;
        for r in (start + 1)..out.len() {
            if out[r] != out[w - 1] {
                if r != w {
                    out.swap(w, r);
                }
                w += 1;
            }
        }
        out.truncate(w);
    }
    out
}

/// All interpretations of an exact multiset of cards (used to validate human input).
pub fn classify(cards: &[u8], level: u8) -> Vec<Move> {
    classify_for(cards, level, 2)
}

/// `decks`: 2 for four people, 3 for six.
pub fn classify_for(cards: &[u8], level: u8, decks: u8) -> Vec<Move> {
    let n = cards.len();
    let mut res: Vec<Move> = Vec::new();
    // all of a rank and the wild cards
    if n == 0 || n > 5 * decks as usize {
        return res;
    }
    let hand = hand_from_cards(cards);
    if hand.iter().any(|&c| c > decks) {
        return res;
    }
    let info = Info::new(&hand, level);
    let jokers = info.sj + info.bj;
    let ranks: Vec<u8> = (0..13u8).filter(|&r| info.cnt[r as usize] > 0).collect();
    let mk = |kind: Kind, key: u8| Move::new(kind, key, cards.to_vec());

    if n == 2 * decks as usize && info.sj == decks && info.bj == decks {
        res.push(mk(Kind::JokerBomb, 0));
    }
    if jokers == 0 && ranks.len() <= 1 {
        let r = ranks.first().copied().unwrap_or(level);
        let key = strength(r, level);
        match n {
            1 => res.push(mk(Kind::Single, key)),
            2 => res.push(mk(Kind::Pair, key)),
            3 => res.push(mk(Kind::Triple, key)),
            4.. => res.push(mk(Kind::Bomb, key)),
            _ => {}
        }
    }
    if jokers as usize == n && n <= 2 && (info.sj == 0 || info.bj == 0) {
        let key = if info.sj > 0 { 14 } else { 15 };
        res.push(mk(if n == 1 { Kind::Single } else { Kind::Pair }, key));
    }
    if n == 5 {
        // full house
        let mut keys: Vec<u8> = Vec::new();
        if !(info.sj > 0 && info.bj > 0) {
            for t in 0..13u8 {
                for pr in 0..15u8 {
                    if pr == t {
                        continue;
                    }
                    if ranks.iter().any(|&x| x != t && x != pr) {
                        continue;
                    }
                    if info.sj > 0 && !(pr == 13 && info.sj == 2) {
                        continue;
                    }
                    if info.bj > 0 && !(pr == 14 && info.bj == 2) {
                        continue;
                    }
                    let ct = info.cnt[t as usize];
                    let cp = if pr < 13 { info.cnt[pr as usize] } else if pr == 13 { info.sj } else { info.bj };
                    if pr >= 13 && cp != 2 {
                        continue;
                    }
                    if ct > 3 || cp > 2 || ct == 0 && t != level {
                        continue;
                    }
                    if (3 - ct) + (2 - cp) == info.w {
                        let k = strength(t, level);
                        if !keys.contains(&k) {
                            keys.push(k);
                        }
                    }
                }
            }
        }
        for k in keys {
            res.push(mk(Kind::FullHouse, k));
        }
        // straight / straight flush
        if jokers == 0 && ranks.iter().all(|&r| info.cnt[r as usize] == 1) {
            let suits: Vec<u8> = (0..4u8)
                .filter(|&s| ranks.iter().any(|&r| info.sc[r as usize][s as usize] > 0))
                .collect();
            for p in 0..=9u8 {
                let seq: Vec<u8> = (0..5).map(|i| seq_rank(p + i)).collect();
                if ranks.iter().all(|r| seq.contains(r)) {
                    // five natural cards of one suit are only a straight flush; with a wild
                    // card (which can stand for another suit) both readings are allowed
                    if suits.len() > 1 || info.w > 0 {
                        res.push(mk(Kind::Straight, p));
                    }
                    if suits.len() == 1 {
                        res.push(mk(Kind::StraightFlush, p));
                    }
                }
            }
        }
    }
    if n == 6 && jokers == 0 {
        for (kind, width, mult) in [(Kind::Tube, 3u8, 2u8), (Kind::Plate, 2, 3)] {
            for p in 0..=(14 - width) {
                let seq: Vec<u8> = (0..width).map(|i| seq_rank(p + i)).collect();
                if !ranks.iter().all(|r| seq.contains(r)) {
                    continue;
                }
                if seq.iter().any(|&r| info.cnt[r as usize] > mult) {
                    continue;
                }
                let need: u8 = seq.iter().map(|&r| mult - info.cnt[r as usize]).sum();
                if need == info.w {
                    res.push(mk(kind, p));
                }
            }
        }
    }
    res.sort();
    res.dedup();
    res
}

#[cfg(test)]
mod tests {
    use super::*;

    fn c(r: u8, s: u8) -> u8 {
        ctype(r, s)
    }

    #[test]
    fn classify_basic() {
        let level = 0; // playing 2
        // pair of 9s
        let m = classify(&[c(7, 0), c(7, 2)], level);
        assert_eq!(m.len(), 1);
        assert_eq!(m[0].kind, Kind::Pair);
        // straight 3-7 mixed suits
        let m = classify(&[c(1, 0), c(2, 2), c(3, 3), c(4, 0), c(5, 2)], level);
        assert!(m.iter().any(|x| x.kind == Kind::Straight && x.key == 2));
        assert!(!m.iter().any(|x| x.kind == Kind::StraightFlush));
        // A2345 straight (A low)
        let m = classify(&[c(12, 0), c(0, 2), c(1, 3), c(2, 0), c(3, 2)], 5);
        assert!(m.iter().any(|x| x.kind == Kind::Straight && x.key == 0));
        // 10JQKA
        let m = classify(&[c(8, 0), c(9, 2), c(10, 3), c(11, 0), c(12, 2)], 5);
        assert!(m.iter().any(|x| x.kind == Kind::Straight && x.key == 9));
        // JQKA2 invalid
        let m = classify(&[c(9, 0), c(10, 2), c(11, 3), c(12, 0), c(0, 2)], 5);
        assert!(m.is_empty());
    }

    #[test]
    fn classify_wild() {
        let level = 3; // playing 5, wild = 5 of hearts
        let w = wild_type(level);
        // 7 7 7 W W -> bomb(5) or full house (777 + WW)
        let m = classify(&[c(5, 0), c(5, 2), c(5, 3), w, w], level);
        assert!(m.iter().any(|x| x.kind == Kind::Bomb));
        assert!(m.iter().any(|x| x.kind == Kind::FullHouse));
        // 3 4 W 6 7 -> straight 3-7
        let m = classify(&[c(1, 0), c(2, 2), w, c(4, 0), c(5, 2)], level);
        assert!(m.iter().any(|x| x.kind == Kind::Straight && x.key == 2));
        // hearts 3 4 W 6 7 -> straight flush
        let m = classify(&[c(1, 1), c(2, 1), w, c(4, 1), c(5, 1)], level);
        assert!(m.iter().any(|x| x.kind == Kind::StraightFlush && x.key == 2));
        // W + joker not a pair
        let m = classify(&[w, SJ], level);
        assert!(m.is_empty());
        // 3 3 4 4 W W -> tube (two choices) and plate 333444
        let m = classify(&[c(1, 0), c(1, 2), c(2, 0), c(2, 3), w, w], level);
        assert!(m.iter().any(|x| x.kind == Kind::Tube));
        assert!(m.iter().any(|x| x.kind == Kind::Plate));
        // single wild = level single
        let m = classify(&[w], level);
        assert_eq!(m[0].key, 13);
    }

    #[test]
    fn one_suit_is_never_a_plain_straight() {
        let kinds = |cards: &[u8], level: u8| -> Vec<Kind> {
            classify(cards, level).iter().map(|m| m.kind).collect()
        };
        let straights = |cards: &[u8], level: u8| -> Vec<Move> {
            legal_moves(&hand_from_cards(cards), level, None).into_iter().filter(|m| m.kind == Kind::Straight).collect()
        };
        let sf: Vec<u8> = (2..7).map(|r| c(r, 3)).collect(); // 4-8 of diamonds
        assert_eq!(kinds(&sf, 0), vec![Kind::StraightFlush]);
        assert!(straights(&sf, 0).is_empty());
        let all = legal_moves(&hand_from_cards(&sf), 0, None);
        assert!(all.iter().any(|m| m.kind == Kind::StraightFlush && m.cards == sf));
        // a second suit for one rank gives back the plain straight, in mixed suits, even when
        // that card belongs to another straight flush itself
        let mut two = sf.clone();
        two.extend((5..10).map(|r| c(r, 0))); // 7-J of spades
        let st = straights(&two, 0);
        for key in [3, 4, 5, 6] {
            assert!(st.iter().any(|m| m.key == key), "no straight at {key}");
        }
        assert!(st.iter().all(|m| kinds(&m.cards, 0) == vec![Kind::Straight]));
        // following a straight: no plain one, only the straight flush
        let prev = Move::new(Kind::Straight, 2, vec![c(1, 0), c(2, 0), c(3, 1), c(4, 0), c(5, 2)]);
        let foll = legal_moves(&hand_from_cards(&sf), 0, Some(&prev));
        assert_eq!(foll.iter().map(|m| m.kind).collect::<Vec<_>>(), vec![Kind::Pass, Kind::StraightFlush]);
        // the wild card can stand for another suit: both readings stay
        let w = wild_type(3);
        for cards in [vec![c(1, 3), c(2, 3), w, c(4, 3), c(5, 3)], vec![c(1, 1), c(2, 1), w, c(4, 1), c(5, 1)]] {
            assert_eq!(kinds(&cards, 3), vec![Kind::Straight, Kind::StraightFlush]);
            assert!(!straights(&cards, 3).is_empty());
        }
    }

    #[test]
    fn bomb_order() {
        let level = 0;
        let b4 = Move::new(Kind::Bomb, 12, vec![48, 49, 50, 51]);
        let b5 = Move::new(Kind::Bomb, 1, vec![4, 5, 6, 7, 4]);
        let sf = Move::new(Kind::StraightFlush, 0, vec![]);
        let b6 = Move::new(Kind::Bomb, 1, vec![4, 5, 6, 7, 4, 5]);
        let jb = Move::new(Kind::JokerBomb, 0, vec![52, 52, 53, 53]);
        assert!(b5.beats(&b4));
        assert!(sf.beats(&b5));
        assert!(b6.beats(&sf));
        assert!(jb.beats(&b6));
        assert!(!b4.beats(&b5));
        let s = Move::new(Kind::Single, 13, vec![1]);
        assert!(b4.beats(&s));
        let _ = level;
    }

    #[test]
    fn three_decks() {
        let w = wild_type(3);
        let of = |cards: &[u8]| classify_for(cards, 3, 3).iter().map(|m| (m.kind, m.key)).collect::<Vec<_>>();
        // the joker bomb takes all six
        assert_eq!(of(&[SJ, SJ, SJ, BJ, BJ, BJ]), [(Kind::JokerBomb, 0)]);
        for cards in [&[SJ, SJ, BJ, BJ][..], &[SJ, SJ, SJ, BJ, BJ], &[BJ, BJ, BJ], &[SJ, SJ, SJ], &[SJ, BJ]] {
            assert!(of(cards).is_empty(), "{cards:?}");
        }
        assert_eq!(classify(&[SJ, SJ, BJ, BJ], 3).len(), 1);
        // three wild cards are three level cards
        assert_eq!(of(&[w, w, w]), [(Kind::Triple, 13)]);
        assert_eq!(of(&[c(7, 0), c(7, 0), w, w, w]), [(Kind::FullHouse, 7), (Kind::FullHouse, 13), (Kind::Bomb, 7)]);
        assert_eq!(of(&[BJ, BJ, w, w, w]), [(Kind::FullHouse, 13)]);
        let made = |cards: &[u8]| legal_moves_for(&hand_from_cards(cards), 3, None, 3);
        assert!(made(&[BJ, BJ, w, w, w]).iter().any(|m| (m.kind, m.key) == (Kind::FullHouse, 13)));
        // twelve nines and three wild cards
        let mut all: Vec<u8> = (0..12).map(|i| c(7, i % 4)).collect();
        all.extend([w, w, w]);
        assert_eq!(of(&all), [(Kind::Bomb, 7)]);
        let most = Move::new(Kind::Bomb, 7, all.clone());
        assert!(made(&all).contains(&most));
        let bomb = |n: usize, key: u8| Move::new(Kind::Bomb, key, vec![0; n]);
        for n in 4..15 {
            assert!(bomb(n + 1, 0).beats(&bomb(n, 13)) && !bomb(n, 13).beats(&bomb(n + 1, 0)));
        }
        let flush = Move::new(Kind::StraightFlush, 9, vec![0; 5]);
        assert!(flush.beats(&bomb(5, 13)) && bomb(6, 0).beats(&flush));
        let jokers = Move::new(Kind::JokerBomb, 0, vec![SJ; 6]);
        assert!(jokers.beats(&most) && !most.beats(&jokers));
    }

    /// Whatever a few cards of three decks can be played as, the generator finds in a hand of just these.
    #[test]
    fn classifier_matches_generator_with_three_decks() {
        let mut rng = Rng::new(8);
        let mut seen = [0; NUM_KINDS];
        for trial in 0..60_000 {
            let level = (trial % 13) as u8;
            // few ranks, so that there is something to find
            let low = rng.below(10) as u8;
            let mut deck: Vec<u8> = (low * 4..low * 4 + 16).flat_map(|t| [t, t, t]).chain([wild_type(level); 3]).chain([SJ, SJ, SJ, BJ, BJ, BJ]).collect();
            rng.shuffle(&mut deck);
            let n = [1, 2, 3, 4, 5, 5, 5, 6, 6, 7][rng.below(10) as usize];
            let hand = hand_from_cards(&deck[..n]);
            if hand.iter().any(|&n| n > 3) {
                continue;
            }
            let all: Vec<Move> = legal_moves_for(&hand, level, None, 3);
            for m in &all {
                assert!(classify_for(&m.cards, level, 3).iter().any(|x| x == m), "{m:?} at {level}");
            }
            for m in classify_for(&hand_to_vec(&hand), level, 3) {
                seen[m.kind as usize] += 1;
                assert!(all.iter().any(|x| (x.kind, x.key) == (m.kind, m.key) && (!m.is_bomb() || x.cards.len() == m.cards.len())), "{m:?} at {level}");
            }
        }
        assert!(seen[1..10].iter().all(|&n| n > 20), "{seen:?}");
    }

    #[test]
    fn generator_matches_classifier() {
        let mut rng = Rng::new(7);
        for trial in 0..300 {
            let mut deck: Vec<u8> = (0..54u8).flat_map(|t| [t, t]).collect();
            rng.shuffle(&mut deck);
            let level = (trial % 13) as u8;
            let hand = hand_from_cards(&deck[..27]);
            let moves = legal_moves(&hand, level, None);
            assert!(!moves.is_empty());
            for m in &moves {
                assert!(hand_contains(&hand, &m.cards), "move not in hand");
                let cl = classify(&m.cards, level);
                assert!(
                    cl.iter().any(|x| x.kind == m.kind && x.key == m.key),
                    "generated {:?} not recognised by classifier: {:?}",
                    m,
                    cl
                );
            }
            // following is complete relative to leading generation
            for prev in moves.iter().step_by(7) {
                let foll = legal_moves(&hand, level, Some(prev));
                for m in moves.iter().filter(|m| m.beats(prev)) {
                    assert!(
                        foll.iter().any(|f| f.kind == m.kind && f.key == m.key && f.cards.len() == m.cards.len()),
                        "missing follow move {:?} over {:?}", m, prev
                    );
                }
            }
            // following: every generated move beats prev
            let prev = &moves[(trial * 7) % moves.len()];
            let foll = legal_moves(&hand, level, Some(prev));
            assert!(foll[0].is_pass());
            for m in &foll[1..] {
                assert!(m.beats(prev));
            }
        }
    }
}
