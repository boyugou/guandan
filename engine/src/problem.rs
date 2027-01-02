//! Endgames to be solved with all hands open: a position in a few bytes, what every move comes to, and the answers of
//! the other three, who make no mistakes.

use crate::cards::*;
use crate::endgame::Solver;
use crate::game::*;
use crate::moves::{classify, Kind, Move};

/// How far one position may be searched.
pub const NODES: u64 = 400_000;

/// The level, who is to move, and the four hands with their lengths before them; then, unless somebody leads, who played
/// last, how many have passed since, and the move: kind, key, cards.
pub fn write(g: &Game) -> Vec<u8> {
    let mut b = vec![g.level, g.current];
    for h in &g.hands {
        let cards = hand_to_vec(h);
        b.push(cards.len() as u8);
        b.extend(cards);
    }
    if let Some(m) = &g.last_move {
        b.extend([g.last_player, g.passes, m.kind as u8, m.key]);
        b.extend(&m.cards);
    }
    b
}

/// The position as a game in which all other cards have been played. `None` if it cannot be.
pub fn read(b: &[u8]) -> Option<Game> {
    fn take<'a>(b: &mut &'a [u8], n: usize) -> Option<&'a [u8]> {
        let (a, rest) = (b.get(..n)?, b.get(n..)?);
        *b = rest;
        Some(a)
    }
    let b = &mut { b };
    let &[level, current] = take(b, 2)? else { return None };
    if level > 12 || current > 3 {
        return None;
    }
    let mut g = Game::new(0, Rules { report: 27, ..Rules::default() });
    (g.level, g.team_level, g.current, g.last_player) = (level, [level; 2], current, current);
    let mut free = [2u8; 54];
    let mut claim = |cards: &[u8]| cards.iter().all(|&c| free.get_mut(c as usize).is_some_and(|n| *n > 0 && { *n -= 1; true }));
    for p in 0..4 {
        let n = take(b, 1)?[0] as usize;
        let cards = take(b, n)?;
        if !(1..=27).contains(&n) || !claim(cards) {
            return None;
        }
        g.hands[p] = hand_from_cards(cards);
    }
    g.played = [[0; 54]; 4];
    if !b.is_empty() {
        let &[last, passes, kind, key] = take(b, 4)? else { return None };
        let m = Move::new(Kind::from_u8(kind)?, key, b.to_vec());
        if last > 3 || last == current || (last + passes + 1) & 3 != current || !claim(&m.cards) || !classify(&m.cards, level).contains(&m) {
            return None;
        }
        g.played[last as usize] = hand_from_cards(&m.cards);
        (g.last_player, g.passes, g.leads) = (last, passes, vec![0]);
        g.history = vec![(last, m.clone())];
        g.history.extend((1..=passes).map(|k| ((last + k) & 3, Move::pass())));
        g.last_move = Some(m);
    }
    // whoever has too few played the rest
    for c in 0..54 {
        for _ in 0..free[c] {
            let p = (0..4).find(|&p| hand_count(&g.hands[p]) + hand_count(&g.played[p]) < 27)?;
            g.played[p][c] += 1;
        }
    }
    g.dealt = g.hands;
    Some(g)
}

/// What each legal move comes to if nobody makes a mistake afterwards, in levels for the team of the one to move.
/// `None` if that takes too long.
pub fn values(g: &Game) -> Option<Vec<(Move, i8)>> {
    worth(g, &mut Solver::new(NODES))
}
fn worth(g: &Game, solver: &mut Solver) -> Option<Vec<(Move, i8)>> {
    let root = solver.enter(g, NODES);
    g.legal_moves().into_iter().map(|m| solver.after(&root, &m).map(|v| (m, v as i8))).collect()
}

/// A best move, and among those one after which the other team can go wrong most easily.
pub fn reply(g: &Game) -> Option<Move> {
    let mut solver = Solver::new(NODES);
    let all = worth(g, &mut solver)?;
    let top = all.iter().map(|x| x.1).max()?;
    let mut hardest: Option<(f32, Move)> = None;
    for (m, _) in all.into_iter().filter(|x| x.1 == top) {
        let mut next = g.clone();
        next.apply(&m).ok()?;
        while next.phase == Phase::Play && next.legal_moves().len() == 1 {
            let only = next.legal_moves().swap_remove(0);
            next.apply(&only).ok()?;
        }
        // the share of their moves that are right
        let easy = if next.phase != Phase::Play || team(next.current) == team(g.current) {
            1.0
        } else {
            let theirs = worth(&next, &mut solver)?;
            let best = theirs.iter().map(|x| x.1).max()?;
            theirs.iter().filter(|x| x.1 == best).count() as f32 / theirs.len() as f32
        };
        if hardest.as_ref().is_none_or(|h| easy < h.0) {
            hardest = Some((easy, m));
        }
    }
    hardest.map(|h| h.1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_position_survives_its_bytes() {
        let mut rng = Rng::new(8);
        let mut n = 0;
        for seed in 0..40 {
            let mut g = Game::new(seed, Rules::default());
            while g.phase == Phase::Play && g.finished.is_empty() {
                let b = write(&g);
                let h = read(&b).expect("a position");
                assert_eq!((h.hands, h.current, h.level, h.legal_moves()), (g.hands, g.current, g.level, g.legal_moves()));
                assert_eq!(write(&h), b);
                assert!(Game::load(&h.save()).is_some());
                assert!(read(&b[..b.len() - 1]).is_none_or(|x| x.last_move != g.last_move));
                n += 1;
                let moves = g.legal_moves();
                g.apply(&moves[rng.below(moves.len() as u64) as usize]).unwrap();
            }
            // rubbish is refused, or is a position
            let mut b = write(&Game::new(seed, Rules::default()));
            for _ in 0..200 {
                let at = rng.below(b.len() as u64) as usize;
                b[at] = rng.below(60) as u8;
                let _ = read(&b);
            }
        }
        assert!(n > 500);
    }

    /// Whoever answers with the best moves gets what the position is worth.
    #[test]
    fn perfect_play_keeps_the_value() {
        let mut rng = Rng::new(5);
        let mut n = 0;
        for seed in 0..60 {
            let mut g = Game::new(seed, Rules::default());
            while g.phase == Phase::Play && (g.hands.iter().map(hand_count).sum::<u32>() > 14) {
                let moves = g.legal_moves();
                g.apply(&moves[rng.below(moves.len() as u64) as usize]).unwrap();
            }
            if g.phase != Phase::Play {
                continue;
            }
            let (me, worth) = (team(g.current), values(&g).unwrap().iter().map(|x| x.1).max().unwrap());
            while g.phase == Phase::Play {
                let m = reply(&g).unwrap();
                g.apply(&m).unwrap();
            }
            assert_eq!(g.round_reward(me) as i8, worth, "seed {seed}");
            n += 1;
        }
        assert!(n > 20, "{n}");
    }
}
