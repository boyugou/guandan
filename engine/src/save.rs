//! A game as bytes: for a match that goes on another day, and for the thread in which the players think.

use crate::cards::*;
use crate::game::*;
use crate::moves::*;

/// 2 had six bytes of rules, and a match was over only when A was passed.
const FOUR: u8 = 3;
/// Six people, who are in the rules. Games of four stay as they were, so that older versions read them too.
const SIX: u8 = 4;
/// The bytes of the rules in a game of four.
const RULES: usize = 9;

struct Out(Vec<u8>);
impl Out {
    fn all(&mut self, b: &[u8]) {
        self.0.extend_from_slice(b);
    }
    fn mv(&mut self, m: &Move) {
        self.all(&[m.kind as u8, m.key, m.cards.len() as u8]);
        self.all(&m.cards);
    }
    fn list(&mut self, b: &[u8]) {
        self.0.push(b.len() as u8);
        self.all(b);
    }
}

struct In<'a>(&'a [u8]);
impl<'a> In<'a> {
    fn take(&mut self, n: usize) -> Option<&'a [u8]> {
        let (a, b) = (self.0.get(..n)?, self.0.get(n..)?);
        self.0 = b;
        Some(a)
    }
    fn byte(&mut self) -> Option<u8> {
        Some(self.take(1)?[0])
    }
    /// A number below `n`.
    fn below(&mut self, n: u8) -> Option<u8> {
        self.byte().filter(|&b| b < n)
    }
    fn flag(&mut self) -> Option<bool> {
        Some(self.below(2)? == 1)
    }
    fn array<const N: usize>(&mut self) -> Option<[u8; N]> {
        self.take(N)?.try_into().ok()
    }
    fn ranks(&mut self) -> Option<[u8; 2]> {
        Some([self.below(13)?, self.below(13)?])
    }
    fn hand(&mut self, decks: u8) -> Option<Hand> {
        self.array::<54>().filter(|h| h.iter().all(|&c| c <= decks))
    }
    fn list(&mut self, below: u8) -> Option<Vec<u8>> {
        let n = self.byte()? as usize;
        Some(self.take(n)?.to_vec()).filter(|v| v.iter().all(|&x| x < below))
    }
    fn mv(&mut self) -> Option<Move> {
        let (kind, key) = (Kind::from_u8(self.byte()?)?, self.below(16)?);
        Some(Move { kind, key, cards: self.list(54)? })
    }
    fn hands<const N: usize>(&mut self) -> Option<[Hand; N]> {
        let mut all = [[0u8; 54]; N];
        for h in &mut all {
            *h = self.hand(N as u8 / 2)?;
        }
        Some(all)
    }
    fn order<const N: usize>(&mut self) -> Option<[u8; N]> {
        let o = self.array::<N>()?;
        (0..N as u8).all(|s| o.contains(&s)).then_some(o)
    }
}

impl<const N: usize> Table<N> {
    pub fn save(&self) -> Vec<u8> {
        let mut o = Out(Vec::with_capacity(2048));
        o.0.push(if N == 4 { FOUR } else { SIX });
        o.all(&self.rules.to_bytes()[..if N == 4 { RULES } else { Rules::BYTES }]);
        o.all(&self.team_level);
        o.all(&self.a_fail);
        o.all(&[(self.banker + 1) as u8, self.level]);
        o.all(&self.round_no.to_le_bytes());
        for h in self.hands.iter().chain(&self.dealt).chain(&self.played) {
            o.all(h);
        }
        o.all(&[self.current, self.phase as u8, self.last_player, self.passes, self.anti_tribute as u8, self.lead_after_tribute, (self.winner + 1) as u8, self.jiefeng as u8]);
        o.all(&self.trick_id.to_le_bytes());
        o.all(&self.bombs);
        o.list(&self.finished);
        o.0.push(self.last_move.is_some() as u8);
        if let Some(m) = &self.last_move {
            o.mv(m);
        }
        // people who pass a lot can make more than 255 moves
        o.all(&(self.history.len() as u16).to_le_bytes());
        for (p, m) in &self.history {
            o.0.push(*p);
            o.mv(m);
        }
        o.0.push(self.leads.len() as u8);
        for l in &self.leads {
            o.all(&l.to_le_bytes());
        }
        o.0.push(self.tribute.len() as u8);
        for t in &self.tribute {
            o.all(&[t.from, t.to, t.card, t.is_return as u8]);
        }
        o.0.push(self.pending_returns.len() as u8);
        for &(a, b) in &self.pending_returns {
            o.all(&[a, b]);
        }
        o.0.push(self.prev_order.is_some() as u8);
        o.all(&self.prev_order.unwrap_or([0; N]));
        o.0.push(self.last_result.is_some() as u8);
        if let Some(r) = &self.last_result {
            o.all(&r.order);
            o.all(&[r.win_team, r.gain, r.match_over as u8, r.a_reset as u8, r.passed as u8]);
            o.all(&r.levels_before);
            o.all(&r.levels_after);
        }
        for s in self.rng.s {
            o.all(&s.to_le_bytes());
        }
        o.0
    }

    /// None for anything that is not a whole game of so many people, of this version or the one before.
    pub fn load(bytes: &[u8]) -> Option<Self> {
        let mut i = In(bytes);
        let version = i.byte().filter(|&v| if N == 4 { v == 2 || v == FOUR } else { v == SIX })?;
        let size = match version {
            2 => 6,
            FOUR => RULES,
            _ => Rules::BYTES,
        };
        let rules = Rules::from_bytes(i.take(size)?).filter(|r| r.people as usize == N)?;
        let team_level = i.ranks()?;
        let a_fail = [i.byte()?, i.byte()?];
        let banker = i.below(3)? as i8 - 1;
        let level = i.below(13)?;
        let round_no = u32::from_le_bytes(i.array()?);
        let (hands, dealt, played) = (i.hands::<N>()?, i.hands::<N>()?, i.hands::<N>()?);
        let seats = N as u8;
        let current = i.below(seats)?;
        let phase = [Phase::Return, Phase::Play, Phase::RoundOver, Phase::MatchOver][i.below(4)? as usize];
        let (last_player, passes, anti_tribute, lead_after_tribute) = (i.below(seats)?, i.below(seats)?, i.flag()?, i.below(seats)?);
        let (winner, jiefeng) = (i.below(3)? as i8 - 1, i.flag()?);
        let trick_id = u32::from_le_bytes(i.array()?);
        let bombs = i.array()?;
        let finished = i.list(seats)?;
        let last_move = if i.flag()? { Some(i.mv()?) } else { None };
        let history = (0..u16::from_le_bytes(i.array()?)).map(|_| Some((i.below(seats)?, i.mv()?))).collect::<Option<Vec<_>>>()?;
        let leads = (0..i.byte()?).map(|_| i.array().map(u16::from_le_bytes)).collect::<Option<Vec<_>>>()?;
        let tribute = (0..i.byte()?)
            .map(|_| Some(TributeRec { from: i.below(seats)?, to: i.below(seats)?, card: i.below(54)?, is_return: i.flag()? }))
            .collect::<Option<Vec<_>>>()?;
        let pending_returns = (0..i.byte()?).map(|_| Some((i.below(seats)?, i.below(seats)?))).collect::<Option<Vec<_>>>()?;
        let had = i.flag()?;
        let prev_order = if had { Some(i.order()?) } else { i.array::<N>().map(|_| None)? };
        let last_result = if i.flag()? {
            let order = i.order()?;
            let (win_team, gain, match_over, a_reset) = (i.below(2)?, i.below(5)?, i.flag()?, i.flag()?);
            let passed = if version == 2 { match_over } else { i.flag()? };
            Some(RoundResult { order, win_team, gain, match_over, passed, a_reset, levels_before: i.ranks()?, levels_after: i.ranks()? })
        } else {
            None
        };
        let mut s = [0u64; 4];
        for x in &mut s {
            *x = u64::from_le_bytes(i.array()?);
        }
        let all: u32 = hands.iter().chain(&played).map(hand_count).sum();
        if !i.0.is_empty() || all != 27 * N as u32 || phase == Phase::Return && pending_returns.is_empty() || leads.iter().any(|&l| l as usize >= history.len()) {
            return None;
        }
        Some(Table {
            rng: Rng { s },
            rules,
            team_level,
            a_fail,
            banker,
            level,
            round_no,
            hands,
            dealt,
            played,
            current,
            phase,
            last_move,
            last_player,
            passes,
            finished,
            history,
            leads,
            tribute,
            anti_tribute,
            pending_returns,
            lead_after_tribute,
            prev_order,
            last_result,
            winner,
            jiefeng,
            trick_id,
            bombs,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_game_goes_on_as_if_it_had_not_been_put_away() {
        let mut dice = Rng::new(11);
        for seed in 0..30 {
            let mut g = Game::new(seed, Rules { a_fail_to: 11, a_fail_consecutive: true, rounds: (seed % 3 * 4) as u8, bunched: seed % 2 == 0, tribute: seed % 5 > 0, ..Rules::default() });
            for _ in 0..1500 {
                let bytes = g.save();
                let mut h = Game::load(&bytes).expect("a whole game");
                assert_eq!(h.save(), bytes);
                // one byte less or another beginning is no game
                assert!(Game::load(&bytes[..bytes.len() - 1]).is_none());
                if g.phase == Phase::RoundOver || g.phase == Phase::MatchOver {
                    g.next_round();
                    h.next_round();
                } else {
                    let m = g.legal_moves();
                    let m = &m[dice.below(m.len() as u64) as usize];
                    g.apply(m).unwrap();
                    h.apply(m).unwrap();
                }
                assert_eq!(g.save(), h.save());
            }
        }
    }

    #[test]
    fn a_game_of_the_version_before_goes_on() {
        let mut dice = Rng::new(13);
        let mut g = Game::new(5, Rules::default());
        for _ in 0..3000 {
            let now = g.save();
            let mut old = now.clone();
            if g.last_result.is_some() {
                // in front of the two pairs of levels and the state of the dice
                old.remove(now.len() - 32 - 4 - 1);
            }
            old.drain(7..10);
            old[0] = 2;
            assert_eq!(Game::load(&old).expect("an older game").save(), now);
            if matches!(g.phase, Phase::RoundOver | Phase::MatchOver) {
                g.next_round();
            } else {
                let m = g.legal_moves();
                g.apply(&m[dice.below(m.len() as u64) as usize]).unwrap();
            }
        }
    }

    #[test]
    fn rubbish_is_refused_without_a_fall() {
        let mut dice = Rng::new(12);
        let bytes = Game::new(1, Rules::default()).save();
        for _ in 0..20_000 {
            let mut b = bytes.clone();
            let at = dice.below(b.len() as u64) as usize;
            b[at] = dice.below(256) as u8;
            let _ = Game::load(&b);
        }
    }
}
