// Derived from guandan-rl (https://github.com/wlx7/guandan-rl, commit f2fe08e), Copyright (c) 2026 wlx7,
// MIT License (licenses/guandan-rl.txt). Changed for this project.
//! Full Guandan match state machine: dealing, tribute / return / anti-tribute,
//! trick play with 接风, finishing order, level upgrades and passing A.

use crate::cards::*;
use crate::moves::*;

/// What tables differ in. docs/rules.md says what each option means and where it comes from.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Rules {
    /// 4 with two decks, or 6 with three.
    pub people: u8,
    /// Failing to pass A this many times (as the banker at A) sends the team back. 0 = play A for ever.
    pub a_fail_limit: u8,
    /// The rank the team goes back to: 0 (the 2) or 11 (the K).
    pub a_fail_to: u8,
    /// Only failures in rounds directly after one another add up.
    pub a_fail_consecutive: bool,
    /// A hand of at most so many cards is announced to everybody. 27 = always.
    pub report: u8,
    /// Levels for taking the first and the second place: 3 or 4. Only for four people.
    pub double_gain: u8,
    /// Whether a level card of ten or lower may be given back.
    pub return_level: bool,
    /// Tribute (进贡/还贡/抗贡) from the 2nd round on. Without it whoever was first leads the next round.
    pub tribute: bool,
    /// A is passed only by taking the first and the second place. Only for four people.
    pub a_double: bool,
    /// The match ends after so many rounds and the higher level wins. 0 = it goes on until somebody passes A.
    /// 4 or 8 at the start; the host may end a match after any round.
    pub rounds: u8,
    /// The cards are hardly mixed, so that there are more bombs.
    pub bunched: bool,
}

impl Default for Rules {
    fn default() -> Self {
        Rules { people: 4, a_fail_limit: 3, a_fail_to: 0, a_fail_consecutive: false, report: 6, double_gain: 3, return_level: false, tribute: true, a_double: false, rounds: 0, bunched: false }
    }
}

impl Rules {
    pub const BYTES: usize = 10;

    /// Ten bytes: what happens after failing at A (0 back to 2, 1 nothing, 2 back to K), consecutive, report,
    /// gain for a double win, level cards may be returned, tribute, A only by a double win,
    /// rounds of a match, bunched cards, people. Older games have the first six or nine only. Shared with src/engine/engine.ts.
    pub fn from_bytes(b: &[u8]) -> Option<Rules> {
        let mut all = Rules::default().to_bytes();
        if ![6, 9, Self::BYTES].contains(&b.len()) {
            return None;
        }
        all[..b.len()].copy_from_slice(b);
        let b = all;
        if b[0] > 2 || b[1] > 1 || ![6, 10, 27].contains(&b[2]) || ![3, 4].contains(&b[3]) || b[4] > 1 || b[5] > 1 || b[6] > 1 || b[8] > 1 || ![4, 6].contains(&b[9]) {
            return None;
        }
        Some(Rules {
            people: b[9],
            a_fail_limit: if b[0] == 1 { 0 } else { 3 },
            a_fail_to: if b[0] == 2 { 11 } else { 0 },
            a_fail_consecutive: b[1] == 1,
            report: b[2],
            double_gain: b[3],
            return_level: b[4] == 1,
            tribute: b[5] == 1,
            a_double: b[6] == 1,
            rounds: b[7],
            bunched: b[8] == 1,
        })
    }

    pub fn to_bytes(&self) -> [u8; Self::BYTES] {
        let a = if self.a_fail_limit == 0 { 1 } else if self.a_fail_to == 11 { 2 } else { 0 };
        [a, self.a_fail_consecutive as u8, self.report, self.double_gain, self.return_level as u8, self.tribute as u8, self.a_double as u8, self.rounds, self.bunched as u8, self.people]
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Phase {
    Return = 0,
    Play = 1,
    RoundOver = 2,
    MatchOver = 3,
}

#[derive(Clone, Debug)]
pub struct TributeRec {
    pub from: u8,
    pub to: u8,
    pub card: u8,
    pub is_return: bool,
}

#[derive(Clone, Debug)]
pub struct RoundResult<const N: usize = 4> {
    pub order: [u8; N],
    pub win_team: u8,
    pub gain: u8,
    pub match_over: bool,
    /// The match is over because A was passed, and not because all rounds were played.
    pub passed: bool,
    pub levels_before: [u8; 2],
    pub levels_after: [u8; 2],
    pub a_reset: bool,
}

/// A match of `N` people: four with two decks or six with three. Everybody gets 27 cards, and the teams sit alternately.
/// The players that think know only the one of four.
#[derive(Clone, Debug)]
pub struct Table<const N: usize> {
    pub rng: Rng,
    pub rules: Rules,
    pub team_level: [u8; 2],
    pub a_fail: [u8; 2],
    pub banker: i8,
    pub level: u8,
    pub round_no: u32,
    pub hands: [Hand; N],
    pub dealt: [Hand; N],
    pub played: [Hand; N],
    pub current: u8,
    pub phase: Phase,
    pub last_move: Option<Move>,
    pub last_player: u8,
    pub passes: u8,
    pub finished: Vec<u8>,
    pub history: Vec<(u8, Move)>,
    /// Where in `history` somebody led: one entry for each trick.
    pub leads: Vec<u16>,
    pub tribute: Vec<TributeRec>,
    pub anti_tribute: bool,
    pub pending_returns: Vec<(u8, u8)>,
    pub lead_after_tribute: u8,
    pub prev_order: Option<[u8; N]>,
    pub last_result: Option<RoundResult<N>>,
    pub winner: i8,
    pub jiefeng: bool,
    pub trick_id: u32,
    /// Bombs played this round: [4-5 cards, 6+ cards, straight flush, joker bomb]
    pub bombs: [u8; 4],
}

pub type Game = Table<4>;
pub type GameOfSix = Table<6>;

/// Optional score / multiplier system: round score = base (1/2/3 like the level gain)
/// x 2^(number of doubling bombs), capped.
#[derive(Clone, Copy, Debug)]
pub struct ScoreRules {
    pub doubles: [bool; 4],
    pub cap: u32,
}

impl ScoreRules {
    pub fn multiplier(&self, bombs: &[u8; 4]) -> u32 {
        let mut e: u32 = 0;
        for k in 0..4 {
            if self.doubles[k] {
                e += bombs[k] as u32;
            }
        }
        (1u32 << e.min(20)).min(self.cap.max(1))
    }
}

pub fn bomb_category(m: &Move) -> Option<usize> {
    match m.kind {
        Kind::Bomb => Some(if m.cards.len() >= 6 { 1 } else { 0 }),
        Kind::StraightFlush => Some(2),
        Kind::JokerBomb => Some(3),
        _ => None,
    }
}

#[inline]
pub fn partner(p: u8) -> u8 {
    (p + 2) & 3
}
#[inline]
pub fn team(p: u8) -> u8 {
    p & 1
}

/// The points of the first to the last of six. The team of the first one goes up by how much more it has.
const POINTS: [i32; 6] = [5, 4, 3, 3, 1, 0];

impl<const N: usize> Table<N> {
    pub const DECKS: u8 = N as u8 / 2;
    const CARDS: usize = N * 27;

    pub fn new(seed: u64, rules: Rules) -> Self {
        let mut g = Table {
            rng: Rng::new(seed),
            rules: Rules { people: N as u8, ..rules },
            team_level: [0, 0],
            a_fail: [0, 0],
            banker: -1,
            level: 0,
            round_no: 0,
            hands: [[0; 54]; N],
            dealt: [[0; 54]; N],
            played: [[0; 54]; N],
            current: 0,
            phase: Phase::Play,
            last_move: None,
            last_player: 0,
            passes: 0,
            finished: vec![],
            history: vec![],
            leads: vec![],
            tribute: vec![],
            anti_tribute: false,
            pending_returns: vec![],
            lead_after_tribute: 0,
            prev_order: None,
            last_result: None,
            winner: -1,
            jiefeng: false,
            trick_id: 0,
            bombs: [0; 4],
        };
        g.start_round();
        g
    }

    /// A match that goes on from elsewhere: both levels, and the team whose level is played. Otherwise a first round as any.
    pub fn starting_at(seed: u64, rules: Rules, levels: [u8; 2], banker: u8) -> Self {
        let mut g = Self::new(seed, rules);
        g.set_levels(levels, banker as i8);
        g.round_no = 0;
        g.start_round();
        g
    }

    /// Other rules from the next round on. While a round is played only its being the last one may change, and when an extra
    /// round is due not even that. False if it may not be: then nothing has happened.
    pub fn change(&mut self, rules: Rules) -> bool {
        let (old, new) = (self.rules.rounds as u32, rules.rounds as u32);
        let (between, over) = (self.phase == Phase::RoundOver, self.phase == Phase::MatchOver);
        let extra_due = between && old > 0 && self.round_no >= old;
        let length = new == old || over || (!extra_due && (new == 0 || new >= self.round_no + between as u32));
        let rest = between || over || Rules { rounds: self.rules.rounds, ..rules.clone() } == self.rules;
        if rules.people != self.rules.people || !length || !rest {
            return false;
        }
        self.rules = rules;
        if self.rules.a_fail_limit == 0 {
            self.a_fail = [0; 2];
        }
        true
    }

    /// Start a fresh match keeping the rng stream.
    pub fn new_match(&mut self) {
        self.team_level = [0, 0];
        self.a_fail = [0, 0];
        self.banker = -1;
        self.round_no = 0;
        self.prev_order = None;
        self.last_result = None;
        self.winner = -1;
        self.start_round();
    }

    /// Set levels explicitly (used to diversify training and for custom games).
    pub fn set_levels(&mut self, team_level: [u8; 2], banker: i8) {
        self.team_level = team_level;
        self.banker = banker;
    }

    fn deal_mixed(&mut self) -> [Hand; N] {
        let mut deck: Vec<u8> = (0..54u8).flat_map(|t| vec![t; Self::DECKS as usize]).collect();
        self.rng.shuffle(&mut deck);
        let mut hands = [[0; 54]; N];
        for (i, &c) in deck.iter().enumerate() {
            hands[i / 27][c as usize] += 1;
        }
        hands
    }

    /// The cards lie as they were gathered, rank by rank. A few are put elsewhere, the deck is cut, and everybody
    /// takes five at a time.
    fn deal_bunched(&mut self) -> [Hand; N] {
        let moved = 15 * Self::DECKS;
        let mut ranks: Vec<u8> = (0..14).collect();
        self.rng.shuffle(&mut ranks);
        // the last pile holds the jokers
        let mut deck: Vec<u8> = ranks.iter().flat_map(|&r| (r * 4..(r * 4 + 4).min(54)).flat_map(|t| vec![t; Self::DECKS as usize])).collect();
        for _ in 0..moved {
            let c = deck.remove(self.rng.below(Self::CARDS as u64) as usize);
            deck.insert(self.rng.below(Self::CARDS as u64) as usize, c);
        }
        deck.rotate_left(self.rng.below(Self::CARDS as u64) as usize);
        let mut hands = [[0; 54]; N];
        for (i, &c) in deck.iter().enumerate() {
            let seat = if i < N * 25 { i / 5 % N } else { (i - N * 25) / 2 };
            hands[seat][c as usize] += 1;
        }
        hands
    }

    pub fn start_round(&mut self) {
        self.round_no += 1;
        self.level = if self.banker < 0 { self.team_level[0] } else { self.team_level[self.banker as usize] };
        self.hands = if self.rules.bunched { self.deal_bunched() } else { self.deal_mixed() };
        self.played = [[0; 54]; N];
        self.last_move = None;
        self.passes = 0;
        self.finished.clear();
        self.history.clear();
        self.leads.clear();
        self.tribute.clear();
        self.anti_tribute = false;
        self.pending_returns.clear();
        self.jiefeng = false;
        self.trick_id = 0;
        self.bombs = [0; 4];
        self.phase = Phase::Play;

        match (self.prev_order, self.rules.tribute) {
            (Some(order), true) => self.do_tribute(order),
            (Some(order), false) => self.current = order[0],
            (None, _) => self.current = self.rng.below(N as u64) as u8,
        }
        self.dealt = self.hands;
    }

    fn max_tribute_card(&self, p: u8) -> u8 {
        let wt = wild_type(self.level);
        let h = &self.hands[p as usize];
        let mut best: Option<(u8, u8)> = None; // (strength, type)
        for t in 0..54u8 {
            if h[t as usize] == 0 || t == wt {
                continue;
            }
            let s = strength(rank_of(t), self.level);
            if best.map_or(true, |(bs, _)| s > bs) {
                best = Some((s, t));
            }
        }
        best.map(|b| b.1).unwrap_or(wt)
    }

    /// Whether one team took all the first places, which ends the round.
    fn swept(order: &[u8]) -> bool {
        order.len() >= N / 2 && order[..N / 2].iter().all(|&p| team(p) == team(order[0]))
    }

    fn do_tribute(&mut self, order: [u8; N]) {
        let first = order[0];
        let mut payers = if Self::swept(&order) { order[N / 2..].to_vec() } else { vec![order[N - 1]] };
        let bj: u8 = payers.iter().map(|&p| self.hands[p as usize][BJ as usize]).sum();
        if bj >= Self::DECKS {
            self.anti_tribute = true;
            self.current = first;
            self.phase = Phase::Play;
            return;
        }
        // The highest card goes to the first one, the next to the second. Of equal ones that comes first whose owner
        // sits closer behind the first one.
        payers.sort_by_key(|&p| {
            let s = strength(rank_of(self.max_tribute_card(p)), self.level);
            (std::cmp::Reverse(s), (p + N as u8 - first) % N as u8)
        });
        let gives: Vec<(u8, u8, u8)> = payers.iter().zip(order).map(|(&p, r)| (p, r, self.max_tribute_card(p))).collect();
        let leader = payers[0];
        for &(p, r, c) in &gives {
            self.hands[p as usize][c as usize] -= 1;
            self.hands[r as usize][c as usize] += 1;
            self.tribute.push(TributeRec { from: p, to: r, card: c, is_return: false });
            self.pending_returns.push((r, p));
        }
        self.lead_after_tribute = leader;
        self.phase = Phase::Return;
        self.current = self.pending_returns[0].0;
    }

    pub fn return_options(&self) -> Vec<Move> {
        let p = self.current;
        let h = &self.hands[p as usize];
        let wt = wild_type(self.level);
        let mut v: Vec<Move> = (0..52u8)
            .filter(|&t| h[t as usize] > 0 && rank_of(t) <= 8 && t != wt && (self.rules.return_level || rank_of(t) != self.level))
            .map(|t| Move::new(Kind::Tribute, rank_of(t), vec![t]))
            .collect();
        if v.is_empty() {
            // pathological hand without any card <= 10: allow the smallest card
            let mut best: Option<(u8, u8)> = None;
            for t in 0..54u8 {
                if h[t as usize] == 0 || t == wt {
                    continue;
                }
                let s = strength(rank_of(t), self.level);
                if best.map_or(true, |(bs, _)| s < bs) {
                    best = Some((s, t));
                }
            }
            if let Some((_, t)) = best {
                v.push(Move::new(Kind::Tribute, rank_of(t), vec![t]));
            }
        }
        v
    }

    #[inline]
    pub fn is_leading(&self) -> bool {
        self.last_move.is_none()
    }

    pub fn legal_moves(&self) -> Vec<Move> {
        match self.phase {
            Phase::Return => self.return_options(),
            Phase::Play => legal_moves_for(&self.hands[self.current as usize], self.level, self.last_move.as_ref(), Self::DECKS),
            _ => vec![],
        }
    }

    pub fn is_finished(&self, p: u8) -> bool {
        self.finished.contains(&p)
    }

    fn next_active(&self, p: u8) -> u8 {
        let mut q = p;
        for _ in 0..N {
            q = (q + 1) % N as u8;
            if !self.is_finished(q) {
                return q;
            }
        }
        (q + 1) % N as u8
    }

    /// Interpretations of a card set that are legal right now for the current player.
    pub fn legal_interpretations(&self, cards: &[u8]) -> Vec<Move> {
        if self.phase != Phase::Play {
            return vec![];
        }
        if !hand_contains(&self.hands[self.current as usize], cards) {
            return vec![];
        }
        classify_for(cards, self.level, Self::DECKS)
            .into_iter()
            .filter(|m| match &self.last_move {
                None => true,
                Some(pm) => m.beats(pm),
            })
            .collect()
    }

    /// Apply a move for the current player. Validates legality.
    pub fn apply(&mut self, mv: &Move) -> Result<(), String> {
        match self.phase {
            Phase::Return => self.apply_return(mv),
            Phase::Play => self.apply_play(mv),
            _ => Err("round is over".into()),
        }
    }

    fn apply_return(&mut self, mv: &Move) -> Result<(), String> {
        if mv.kind != Kind::Tribute || mv.cards.len() != 1 {
            return Err("expected a return-tribute card".into());
        }
        let opts = self.return_options();
        if !opts.iter().any(|o| o.cards == mv.cards) {
            return Err("illegal return card (must be 10 or lower)".into());
        }
        match self.pending_returns.first() {
            Some(&(r0, _)) if r0 == self.current => {}
            _ => return Err("not your turn".into()),
        }
        let (r, p) = self.pending_returns.remove(0);
        let c = mv.cards[0];
        self.hands[r as usize][c as usize] -= 1;
        self.hands[p as usize][c as usize] += 1;
        self.tribute.push(TributeRec { from: r, to: p, card: c, is_return: true });
        if let Some(&(nr, _)) = self.pending_returns.first() {
            self.current = nr;
        } else {
            self.phase = Phase::Play;
            self.current = self.lead_after_tribute;
            self.dealt = self.hands;
        }
        Ok(())
    }

    fn apply_play(&mut self, mv: &Move) -> Result<(), String> {
        let p = self.current;
        self.jiefeng = false;
        if mv.is_pass() {
            if self.is_leading() {
                return Err("leader cannot pass".into());
            }
            self.history.push((p, mv.clone()));
            self.passes += 1;
            self.advance(p);
            return Ok(());
        }
        if mv.kind == Kind::Tribute {
            return Err("not in tribute phase".into());
        }
        if !hand_contains(&self.hands[p as usize], &mv.cards) {
            return Err("cards not in hand".into());
        }
        let cl = classify_for(&mv.cards, self.level, Self::DECKS);
        if !cl.iter().any(|m| m.kind == mv.kind && m.key == mv.key) {
            return Err("invalid combination".into());
        }
        if let Some(pm) = &self.last_move {
            if !mv.beats(pm) {
                return Err("does not beat the previous play".into());
            }
        }
        if self.last_move.is_none() {
            self.leads.push(self.history.len() as u16);
        }
        for &c in &mv.cards {
            self.hands[p as usize][c as usize] -= 1;
            self.played[p as usize][c as usize] += 1;
        }
        self.history.push((p, mv.clone()));
        if let Some(k) = bomb_category(mv) {
            self.bombs[k] = self.bombs[k].saturating_add(1);
        }
        self.last_move = Some(mv.clone());
        self.last_player = p;
        self.passes = 0;
        if hand_count(&self.hands[p as usize]) == 0 {
            self.finished.push(p);
            if self.finished.len() == N - 1 || Self::swept(&self.finished) {
                self.finish_round();
                return Ok(());
            }
        }
        self.advance(p);
        Ok(())
    }

    fn advance(&mut self, p: u8) {
        if self.last_move.is_some() {
            let active = N - self.finished.len();
            let lp_active = !self.is_finished(self.last_player);
            let needed = active - lp_active as usize;
            if self.passes as usize >= needed {
                let leader = if lp_active {
                    self.last_player
                } else {
                    // the next one of the same team who still has cards
                    let mate = (1..N as u8 / 2).map(|k| (self.last_player + 2 * k) % N as u8).find(|&p| !self.is_finished(p));
                    self.jiefeng = mate.is_some();
                    mate.unwrap_or_else(|| self.next_active(self.last_player))
                };
                self.last_move = None;
                self.passes = 0;
                self.current = leader;
                self.trick_id += 1;
                return;
            }
        }
        self.current = self.next_active(p);
    }

    /// What the end of this round would bring, for each team if one of it goes out first. Of four the partner is second,
    /// third or last; of six there is one order for each number of levels from 3 to 0, and in the last two one of them is
    /// last. Nothing but the levels, the failures, the banker and the number of the round counts for it.
    pub fn ahead(&self) -> [Vec<Self>; 2] {
        let places: &[&[usize]] = if N == 4 { &[&[0, 1], &[0, 2], &[0, 3]] } else { &[&[0, 1, 2], &[0, 2, 3], &[0, 1, 5], &[0, 2, 5]] };
        [0u8, 1].map(|t| {
            places.iter().map(|places| {
                let (mut ours, mut theirs) = ((t..N as u8).step_by(2), (1 - t..N as u8).step_by(2));
                let mut g = self.clone();
                g.finished = (0..N).map(|k| if places.contains(&k) { ours.next() } else { theirs.next() }.unwrap()).collect();
                g.finish_round();
                g
            }).collect()
        })
    }

    fn finish_round(&mut self) {
        let mut order = [0u8; N];
        let mut k = 0;
        for &f in &self.finished {
            order[k] = f;
            k += 1;
        }
        for s in 0..N as u8 {
            if !self.finished.contains(&s) {
                order[k] = s;
                k += 1;
            }
        }
        let first = order[0];
        let w = team(first);
        // whether this is enough to pass A, and how many levels it is worth
        let (enough, gain) = if N == 4 {
            match order.iter().position(|&x| x == partner(first)) {
                Some(1) => (true, self.rules.double_gain),
                Some(2) => (!self.rules.a_double, 2),
                _ => (false, 1),
            }
        } else {
            let ahead: i32 = order.iter().zip(POINTS).map(|(&p, n)| if team(p) == w { n } else { -n }).sum();
            let gain = match ahead {
                7.. => 3,
                4..=6 => 2,
                1..=3 => 1,
                _ => 0,
            };
            (team(order[N - 1]) != w, gain)
        };
        let before = self.team_level;
        let mut winner = None;
        let mut passed = false;
        let mut a_reset = false;
        let banker_at_a = self.banker >= 0 && self.level == ACE && self.team_level[self.banker as usize] == ACE;
        if banker_at_a && self.banker as u8 == w && enough {
            passed = true;
            winner = Some(w);
        } else {
            let mut skip_gain = false;
            if self.rules.a_fail_consecutive {
                for t in 0..2 {
                    if !(banker_at_a && self.banker == t) {
                        self.a_fail[t as usize] = 0;
                    }
                }
            }
            if banker_at_a && self.rules.a_fail_limit > 0 {
                let b = self.banker as usize;
                self.a_fail[b] += 1;
                if self.a_fail[b] >= self.rules.a_fail_limit {
                    self.team_level[b] = self.rules.a_fail_to;
                    self.a_fail[b] = 0;
                    a_reset = true;
                    if b as u8 == w {
                        skip_gain = true;
                    }
                }
            }
            if !skip_gain {
                self.team_level[w as usize] = (self.team_level[w as usize] + gain).min(ACE);
            }
            self.banker = w as i8;
            if self.rules.rounds > 0 && self.round_no >= self.rules.rounds as u32 {
                let [a, b] = self.team_level;
                winner = match a.cmp(&b) {
                    // one more round has been played, and whoever was first in it has won
                    _ if self.round_no > self.rules.rounds as u32 => Some(w),
                    std::cmp::Ordering::Greater => Some(0),
                    std::cmp::Ordering::Less => Some(1),
                    std::cmp::Ordering::Equal => None,
                };
            }
        }
        self.last_result = Some(RoundResult {
            order,
            win_team: w,
            gain,
            match_over: winner.is_some(),
            passed,
            levels_before: before,
            levels_after: self.team_level,
            a_reset,
        });
        self.prev_order = Some(order);
        self.last_move = None;
        if let Some(t) = winner {
            self.winner = t as i8;
            self.phase = Phase::MatchOver;
        } else {
            self.phase = Phase::RoundOver;
        }
    }

    /// Continue after a finished round (or start a new match after the match ended).
    pub fn next_round(&mut self) {
        match self.phase {
            Phase::RoundOver => self.start_round(),
            Phase::MatchOver => self.new_match(),
            _ => {}
        }
    }

    /// Score of a finished round for `team` under a multiplier system.
    pub fn round_score(&self, t: u8, rules: &ScoreRules) -> f32 {
        match &self.last_result {
            None => 0.0,
            Some(r) => {
                let v = r.gain as f32 * rules.multiplier(&self.bombs) as f32;
                if r.win_team == t { v } else { -v }
            }
        }
    }

    /// Reward of a finished round for `team` (positive for the winning team).
    pub fn round_reward(&self, t: u8) -> f32 {
        match &self.last_result {
            None => 0.0,
            Some(r) => {
                // what the players learned to play for knows three steps, whatever this table pays
                let v = if r.passed { 3.0 } else { r.gain.min(3) as f32 };
                if r.win_team == t { v } else { -v }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn random_matches_complete() {
        let mut rng = Rng::new(3);
        for seed in 0..40u64 {
            let mut g = Game::new(seed, Rules::default());
            let mut rounds = 0;
            let mut steps = 0;
            while g.phase != Phase::MatchOver && rounds < 60 {
                match g.phase {
                    Phase::RoundOver => {
                        rounds += 1;
                        g.next_round();
                        continue;
                    }
                    _ => {}
                }
                let moves = g.legal_moves();
                assert!(!moves.is_empty(), "no legal moves");
                let total: u32 = (0..4).map(|p| hand_count(&g.hands[p]) + hand_count(&g.played[p])).sum();
                assert_eq!(total, 108);
                let m = &moves[rng.below(moves.len() as u64) as usize];
                g.apply(m).unwrap();
                steps += 1;
                assert!(steps < 100000);
            }
        }
    }

    fn setup_endgame(banker: i8, levels: [u8; 2], level: u8) -> Game {
        let mut g = Game::new(9, Rules::default());
        g.phase = Phase::Play;
        g.hands = [[0; 54]; 4];
        g.team_level = levels;
        g.banker = banker;
        g.level = level;
        g.finished.clear();
        g.last_move = None;
        g.current = 0;
        g.hands[0][ctype(3, 0) as usize] = 1; // one card each for the 0/2 team
        g.hands[2][ctype(4, 0) as usize] = 1;
        g.hands[1][ctype(1, 0) as usize] = 2;
        g.hands[3][ctype(1, 2) as usize] = 2;
        g
    }

    fn double_win(g: &mut Game) {
        // seat 0 goes out, everybody passes, partner (2) gets the lead via 接风 and goes out too
        g.apply(&Move::new(Kind::Single, strength(3, g.level), vec![ctype(3, 0)])).unwrap();
        for _ in 0..3 {
            g.apply(&Move::pass()).unwrap();
        }
        assert_eq!(g.current, 2);
        g.apply(&Move::new(Kind::Single, strength(4, g.level), vec![ctype(4, 0)])).unwrap();
    }

    #[test]
    fn without_tribute_the_first_one_leads() {
        let mut g = setup_endgame(0, [5, 7], 5);
        g.rules.tribute = false;
        double_win(&mut g);
        g.next_round();
        assert_eq!((g.phase, g.current, g.tribute.len()), (Phase::Play, 0, 0));
    }

    #[test]
    fn a_short_match_goes_to_the_higher_level() {
        let played = |levels, round_no| {
            let mut g = setup_endgame(0, levels, levels[0]);
            g.rules.rounds = 4;
            g.round_no = round_no;
            double_win(&mut g);
            (g.winner, g.last_result.unwrap().passed)
        };
        assert_eq!(played([5, 7], 3), (-1, false));
        assert_eq!(played([5, 7], 4), (0, false));
        assert_eq!(played([2, 7], 4), (1, false));
        // equal: one more, which the winners of the round take whatever the levels
        assert_eq!(played([4, 7], 4), (-1, false));
        assert_eq!(played([0, 7], 5), (0, false));
        assert_eq!(played([ACE, 7], 2), (0, true));
    }

    #[test]
    fn the_host_changes_the_rules_between_two_rounds_and_the_end_at_any_time() {
        let mut g = setup_endgame(0, [5, 7], 5);
        g.round_no = 6;
        g.a_fail = [2, 1];
        let with = |rounds| Rules { rounds, ..Rules::default() };
        // in a round nothing but its being the last one
        assert!(!g.change(Rules { tribute: false, ..Rules::default() }));
        assert!(!g.change(with(5)) && !g.change(Rules { people: 6, ..Rules::default() }));
        assert!(g.change(with(6)) && g.change(with(0)) && g.change(with(6)));
        let mut h = g.clone();
        double_win(&mut g);
        assert_eq!((g.phase, g.winner, g.round_no), (Phase::MatchOver, 0, 6));
        // equal: one more round, and whoever wins that takes the match; nothing can be said about the length any more
        h.team_level = [4, 7];
        double_win(&mut h);
        assert_eq!((h.phase, h.winner, h.team_level), (Phase::RoundOver, -1, [7, 7]));
        assert!(!h.change(with(0)) && !h.change(with(8)));
        assert!(h.change(Rules { tribute: false, a_fail_limit: 0, ..with(6) }));
        assert_eq!(h.a_fail, [0, 0]);
        h.next_round();
        assert_eq!((h.phase, h.current, h.tribute.len()), (Phase::Play, 0, 0));
    }

    #[test]
    fn a_match_begins_at_given_levels_like_any_other() {
        for seed in 0..20 {
            let g = Game::starting_at(seed, Rules::default(), [8, ACE], 1);
            assert_eq!((g.round_no, g.team_level, g.a_fail, g.banker, g.level), (1, [8, ACE], [0, 0], 1, ACE));
            assert_eq!((g.phase, g.tribute.len(), g.hands.iter().map(hand_count).sum::<u32>()), (Phase::Play, 0, 108));
        }
    }

    #[test]
    fn bunched_cards_make_more_bombs() {
        let bombs = |bunched: bool| {
            let mut n = 0;
            for seed in 0..4000 {
                let g = Game::new(seed, Rules { bunched, ..Rules::default() });
                for h in &g.hands {
                    assert_eq!(hand_count(h), 27);
                    n += (0..13).filter(|r| h[r * 4..r * 4 + 4].iter().sum::<u8>() >= 4).count();
                }
                assert!((0..54).all(|t| g.hands.iter().map(|h| h[t]).sum::<u8>() == 2));
            }
            n as f64 / 16000.0
        };
        let (mixed, bunched) = (bombs(false), bombs(true));
        println!("bombs in a hand: {mixed:.2} mixed, {bunched:.2} bunched");
        assert!((1.2..1.6).contains(&mixed) && (2.5..2.9).contains(&bunched));
    }

    #[test]
    fn double_win_upgrades_three_levels() {
        let mut g = setup_endgame(0, [5, 7], 5);
        double_win(&mut g);
        assert_eq!(g.phase, Phase::RoundOver);
        let r = g.last_result.clone().unwrap();
        assert_eq!((r.win_team, r.gain), (0, 3));
        assert_eq!(g.team_level, [8, 7]);
        assert_eq!(g.banker, 0);
    }

    #[test]
    fn passing_a_wins_the_match() {
        let mut g = setup_endgame(0, [ACE, 9], ACE);
        double_win(&mut g);
        assert_eq!(g.phase, Phase::MatchOver);
        assert_eq!(g.winner, 0);
    }

    #[test]
    fn not_banker_at_a_does_not_win_match() {
        // team 0 is at A but the round is played at team 1's level
        let mut g = setup_endgame(1, [ACE, 9], 9);
        double_win(&mut g);
        assert_eq!(g.phase, Phase::RoundOver);
        assert_eq!(g.banker, 0);
        assert_eq!(g.team_level, [ACE, 9]);
    }

    #[test]
    fn three_failed_a_attempts_reset_to_two() {
        for fails_before in 0..3u8 {
            // team 1 is the banker at A; team 0 wins the round -> failure for team 1
            let mut g = setup_endgame(1, [3, ACE], ACE);
            g.a_fail = [0, fails_before];
            double_win(&mut g);
            if fails_before < 2 {
                assert_eq!(g.a_fail[1], fails_before + 1);
                assert_eq!(g.team_level[1], ACE);
            } else {
                assert_eq!(g.a_fail[1], 0);
                assert_eq!(g.team_level[1], 0, "back to 2 after the third failure");
            }
        }
    }

    fn six(hands: [&[u8]; 6], level: u8) -> GameOfSix {
        let mut g = GameOfSix::new(1, Rules::default());
        g.hands = hands.map(hand_from_cards);
        (g.level, g.current) = (level, 0);
        g
    }
    fn plays(g: &mut GameOfSix, kind: Kind, key: u8, cards: &[u8]) {
        g.apply(&Move::new(kind, key, cards.to_vec())).unwrap();
    }
    fn passes(g: &mut GameOfSix, n: usize) {
        for _ in 0..n {
            g.apply(&Move::pass()).unwrap();
        }
    }
    /// A round in which people go out in this order, as far as it goes on, and what came of it.
    fn ends(order: [u8; 6], banker: i8, levels: [u8; 2]) -> GameOfSix {
        let mut g = six([&[]; 6], if banker < 0 { 0 } else { levels[banker as usize] });
        (g.team_level, g.banker) = (levels, banker);
        for (i, &p) in order.iter().enumerate() {
            g.hands[p as usize][ctype(7, 0) as usize] = 1;
            if i == 5 {
                g.hands[p as usize][ctype(7, 2) as usize] = 1;
            }
        }
        for p in order {
            if g.phase != Phase::Play {
                break;
            }
            // whoever is next, without regard to whose turn it would be
            (g.current, g.last_move, g.passes) = (p, None, 0);
            let key = strength(7, g.level);
            plays(&mut g, Kind::Single, key, &[ctype(7, 0)]);
        }
        g
    }

    #[test]
    fn six_people_go_up_by_points() {
        for (order, gain) in [
            ([0, 2, 4, 1, 3, 5], 3),
            ([0, 2, 1, 4, 3, 5], 3),
            ([0, 2, 1, 3, 4, 5], 2),
            ([0, 2, 1, 3, 5, 4], 1),
            ([0, 1, 2, 4, 3, 5], 2),
            ([0, 1, 2, 3, 4, 5], 1),
            ([0, 1, 3, 2, 4, 5], 1),
            ([0, 1, 2, 3, 5, 4], 0),
            ([0, 1, 3, 2, 5, 4], 0),
            ([0, 1, 3, 5, 2, 4], 0),
        ] {
            let g = ends(order, 1, [3, 5]);
            let r = g.last_result.clone().unwrap();
            assert_eq!((r.order, r.win_team, r.gain, g.team_level, g.banker), (order, 0, gain, [3 + gain, 5], 0));
            // at the ace: passed unless one of them is the last
            let g = ends(order, 0, [ACE, 5]);
            let last = order[5] % 2 == 0;
            assert_eq!((g.phase, g.winner, g.a_fail), if last { (Phase::RoundOver, -1, [1, 0]) } else { (Phase::MatchOver, 0, [0, 0]) });
        }
        // what it would bring is told before, and one of them is the last in the two that pass no ace
        for (levels, fails) in [([3u8, 5], [0, 0]), ([ACE, 5], [2, 0])] {
            let mut g = ends([0, 2, 4, 1, 3, 5], 0, levels);
            (g.team_level, g.a_fail, g.banker, g.level, g.winner) = (levels, fails, 0, levels[0], -1);
            let all = g.ahead();
            let gains = |t: usize| all[t].iter().map(|g| g.last_result.as_ref().unwrap().gain).collect::<Vec<_>>();
            assert_eq!((gains(0), gains(1)), (vec![3, 2, 1, 0], vec![3, 2, 1, 0]));
            assert!(all.iter().flatten().all(|g| g.last_result.as_ref().unwrap().order.iter().map(|&p| 1 << p).sum::<u32>() == 63));
            assert_eq!(all[0].iter().map(|g| g.winner == 0).collect::<Vec<_>>(), if levels[0] == ACE { vec![true, true, false, false] } else { vec![false; 4] });
        }
        // two of one team are left: who of them is the last one matters for the tribute
        assert_eq!(ends([1, 3, 0, 5, 4, 2], -1, [0, 0]).last_result.unwrap().order, [1, 3, 0, 5, 4, 2]);
        // three of one team are first: it is over
        assert_eq!(ends([1, 3, 5, 4, 2, 0], -1, [0, 0]).last_result.unwrap().order, [1, 3, 5, 0, 2, 4]);
    }

    #[test]
    fn the_next_of_the_team_leads_for_one_of_six_who_is_out() {
        let low: &[u8] = &[0, 0];
        let out = [ctype(5, 0)];
        // the nearest partner; the other one if that one is out; an opponent if all are out
        let mut g = six([&out, low, low, low, low, low], 9);
        plays(&mut g, Kind::Single, 5, &out);
        passes(&mut g, 5);
        assert_eq!((g.current, g.jiefeng, g.is_leading()), (2, true, true));
        let mut g = six([&out, low, &[], low, low, low], 9);
        g.finished = vec![2];
        plays(&mut g, Kind::Single, 5, &out);
        passes(&mut g, 4);
        assert_eq!((g.current, g.jiefeng), (4, true));
        let mut g = six([&out, &[], &[], low, &[], low], 9);
        g.finished = vec![2, 1, 4];
        plays(&mut g, Kind::Single, 5, &out);
        passes(&mut g, 2);
        assert_eq!((g.current, g.jiefeng, g.is_leading()), (3, false, true));
    }

    #[test]
    fn tribute_of_six() {
        let c = ctype;
        let spare = [c(0, 0), c(1, 0)];
        let hand = |high: &[u8]| [&spare[..], high].concat();
        let paid = |order: [u8; 6], high: [&[u8]; 6]| {
            let hands = high.map(hand);
            let mut g = six(std::array::from_fn(|i| &hands[i][..]), 9);
            g.do_tribute(order);
            g
        };
        let gives = |g: &GameOfSix| g.tribute.iter().map(|t| (t.from, t.to, t.card)).collect::<Vec<_>>();
        // all three behind: the highest to the first one
        let (k, a) = (c(11, 0), c(12, 3));
        let mut g = paid([2, 0, 4, 1, 3, 5], [&[], &[k], &[], &[SJ], &[], &[a]]);
        assert_eq!(gives(&g), [(3, 2, SJ), (5, 0, a), (1, 4, k)]);
        for to in [2, 0, 4] {
            assert_eq!((g.phase, g.current), (Phase::Return, to));
            plays(&mut g, Kind::Tribute, 0, &[c(0, 0)]);
        }
        assert_eq!((g.phase, g.current, g.tribute.len()), (Phase::Play, 3, 6));
        assert_eq!(g.tribute[4..].iter().map(|t| (t.from, t.to)).collect::<Vec<_>>(), [(0, 5), (4, 1)]);
        // equal ones: in order of play behind the first one
        let g = paid([2, 0, 4, 1, 3, 5], [&[], &[k], &[], &[c(11, 2)], &[], &[a]]);
        assert_eq!(gives(&g), [(5, 2, a), (3, 0, c(11, 2)), (1, 4, k)]);
        // only the last one pays otherwise, also within the team, and never a wild card
        let g = paid([2, 0, 1, 4, 3, 5], [&[], &[], &[], &[a], &[], &[wild_type(9), k]]);
        assert_eq!((gives(&g), g.lead_after_tribute), (vec![(5, 2, k)], 5));
        assert_eq!(gives(&paid([2, 1, 3, 5, 0, 4], [&[], &[], &[], &[], &[a], &[]])), [(4, 2, a)]);
        // three big jokers: one of them alone, or all together
        let g = paid([2, 0, 1, 4, 3, 5], [&[], &[], &[], &[], &[], &[BJ, BJ, BJ]]);
        assert_eq!((g.anti_tribute, g.current, g.phase), (true, 2, Phase::Play));
        assert!(!paid([2, 0, 1, 4, 3, 5], [&[], &[], &[], &[BJ], &[], &[BJ, BJ]]).anti_tribute);
        assert!(paid([2, 0, 4, 1, 3, 5], [&[], &[BJ], &[], &[BJ], &[], &[BJ]]).anti_tribute);
        assert!(!paid([2, 0, 4, 1, 3, 5], [&[], &[BJ], &[BJ], &[], &[], &[BJ]]).anti_tribute);
    }

    #[test]
    fn the_largest_bomb_is_played_and_kept() {
        let (nines, w) = ([28u8, 29, 30, 31], wild_type(2));
        let most = [nines, nines, nines].concat().into_iter().chain([w; 3]).collect::<Vec<u8>>();
        let mut g = GameOfSix::new(4, Rules::default());
        (g.phase, g.level) = (Phase::Play, 2);
        // the others get what is left
        let mut rest: Vec<u8> = (0..54u8).filter(|&t| !most.contains(&t)).flat_map(|t| [t; 3]).collect();
        let first = rest.split_off(rest.len() - 12);
        g.hands = [[0; 54]; 6];
        g.hands[g.current as usize] = hand_from_cards(&[&most[..], &first].concat());
        for (i, cards) in rest.chunks(27).enumerate() {
            g.hands[(g.current as usize + 1 + i) % 6] = hand_from_cards(cards);
        }
        plays(&mut g, Kind::Bomb, 7, &most);
        assert!(g.last_move.as_ref().unwrap().cards.len() == 15);
        assert_eq!(GameOfSix::load(&g.save()).unwrap().save(), g.save());
    }

    /// Whole matches of six with random moves by every set of rules: nothing is lost, and all ends as it should.
    #[test]
    fn random_matches_of_six() {
        let mut dice = Rng::new(17);
        let (mut rounds, mut won, mut anti, mut relay, mut jokers) = (0, 0, 0, 0, 0);
        while rounds < 6000 {
            let b = |dice: &mut Rng, of: &[u8]| of[dice.below(of.len() as u64) as usize];
            let rules = [b(&mut dice, &[0, 1, 2]), b(&mut dice, &[0, 1]), b(&mut dice, &[6, 10, 27]), b(&mut dice, &[3, 4]), b(&mut dice, &[0, 1]), b(&mut dice, &[0, 1, 1]), b(&mut dice, &[0, 1]), b(&mut dice, &[0, 4, 8]), b(&mut dice, &[0, 1]), 6];
            let rules = Rules::from_bytes(&rules).unwrap();
            let mut g = GameOfSix::new(dice.next_u64(), rules.clone());
            if rounds % 3 == 0 {
                // near the end of a match
                g.team_level = [10 + dice.below(3) as u8, 10 + dice.below(3) as u8];
            }
            for _ in 0..40 {
                let (levels, banker) = (g.team_level, g.banker);
                assert!(g.hands.iter().all(|h| (27..=28).contains(&hand_count(h))) || g.phase == Phase::Return);
                let mut steps = 0;
                while matches!(g.phase, Phase::Return | Phase::Play) {
                    steps += 1;
                    assert!(steps < 5000);
                    for t in 0..54 {
                        assert_eq!((0..6).map(|p| g.hands[p][t] + g.played[p][t]).sum::<u8>(), 3);
                    }
                    assert!(!g.is_finished(g.current));
                    let moves = g.legal_moves();
                    let simplest = &moves[0];
                    match (g.phase, g.is_leading()) {
                        (Phase::Play, false) => assert!(simplest.is_pass()),
                        (Phase::Play, true) => assert!(simplest.kind == Kind::Single && hand_to_vec(&g.hands[g.current as usize]).iter().all(|&c| strength(rank_of(c), g.level) >= simplest.key)),
                        _ => assert!(simplest.kind == Kind::Tribute),
                    }
                    let m = &moves[dice.below(moves.len() as u64) as usize];
                    jokers += (m.kind == Kind::JokerBomb) as u32;
                    if steps % 50 == 0 {
                        let bytes = g.save();
                        assert_eq!(GameOfSix::load(&bytes).expect("a whole game").save(), bytes);
                        assert!(Game::load(&bytes).is_none());
                    }
                    g.apply(m).unwrap();
                    relay += g.jiefeng as u32;
                }
                anti += g.anti_tribute as u32;
                assert!(g.tribute.len() <= 6 && (rules.tribute || g.tribute.is_empty()));
                let r = g.last_result.clone().unwrap();
                let mut all = r.order;
                all.sort();
                assert_eq!(all, [0, 1, 2, 3, 4, 5]);
                assert!(r.order.starts_with(&g.finished));
                let swept = r.order[..3].iter().all(|p| p % 2 == r.order[0] % 2);
                assert_eq!(g.finished.len(), if swept { 3 } else { 5 });
                let w = r.order[0] % 2;
                assert_eq!((r.win_team, r.levels_before, r.levels_after), (w, levels, g.team_level));
                assert!(g.team_level[1 - w as usize] == levels[1 - w as usize] || r.a_reset);
                assert!(r.a_reset || r.passed || g.team_level[w as usize] == (levels[w as usize] + r.gain).min(ACE));
                assert_eq!(r.passed, banker == w as i8 && levels[w as usize] == ACE && r.order[5] % 2 != w);
                rounds += 1;
                if r.match_over {
                    won += 1;
                    break;
                }
                assert_eq!(g.banker, w as i8);
                g.next_round();
                assert_eq!(g.level, g.team_level[w as usize]);
                assert!(g.phase == Phase::Return || g.current == if rules.tribute && !g.anti_tribute { g.lead_after_tribute } else { r.order[0] });
            }
        }
        println!("{rounds} rounds, {won} matches, {anti} without tribute for the jokers, {relay} leads taken over, {jokers} joker bombs");
        assert!(won > 100 && anti > 0 && relay > 1000 && jokers > 0);
    }

    #[test]
    fn jiefeng() {
        // Construct: player 0 plays last card, everybody passes -> partner (2) leads.
        let mut g = Game::new(1, Rules::default());
        g.phase = Phase::Play;
        g.hands = [[0; 54]; 4];
        g.hands[0][ctype(5, 0) as usize] = 1;
        g.hands[1][ctype(1, 0) as usize] = 3;
        g.hands[2][ctype(2, 0) as usize] = 3;
        g.hands[3][ctype(3, 0) as usize] = 3;
        g.level = 0;
        g.current = 0;
        g.last_move = None;
        g.finished.clear();
        g.apply(&Move::new(Kind::Single, 5, vec![ctype(5, 0)])).unwrap();
        assert_eq!(g.finished, vec![0]);
        assert_eq!(g.current, 1);
        g.apply(&Move::pass()).unwrap();
        g.apply(&Move::pass()).unwrap();
        g.apply(&Move::pass()).unwrap();
        assert!(g.jiefeng);
        assert_eq!(g.current, 2);
        assert!(g.is_leading());
    }
}

impl<const N: usize> Table<N> {
    /// How many cards player `p` has left, as far as the others are told.
    pub fn reported(&self, p: u8) -> Option<u8> {
        let n = hand_count(&self.hands[p as usize]) as u8;
        // Before giving a card back one holds 28.
        (n <= self.rules.report || self.rules.report >= 27).then_some(n)
    }
}
