//! The players. All four see what a person in their seat sees and nothing else: before anything is thought, the hands
//! of the others are dealt anew from the cards this seat has not seen (`blind`).

use crate::bot::rule_choose;
use crate::cards::*;
use crate::casual::{casual_choose, Habits};
use crate::clock::now_ms;
use crate::endgame::endgame_choose;
use crate::fastnet::FastNet;
use crate::game::{team, Game, Phase};
use crate::moves::{Kind, Move};
use crate::search::Search;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Level {
    /// How easily something else than the best move is played: a move that looks worse by this much, in levels won or
    /// lost, is taken e times more rarely. 0: always the best.
    pub loose: f32,
    /// Plays likely deals to the end before a close decision.
    pub search: bool,
    /// What is remembered of the cards that were played. `None`: all of it.
    pub memory: Option<Memory>,
    /// Plays like somebody who plays now and then, without the network.
    pub habits: Option<Habits>,
}

/// People remember what was just played, and the high cards.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Memory {
    /// So many of the last plays, with the passes: four to a turn of the table.
    pub plays: usize,
    /// Of what was before, cards of this strength and above: 11 is the ace, 12 the level, 13 a joker.
    pub high: u8,
}

const ALL: Level = Level { loose: 0.0, search: false, memory: None, habits: None };

/// 入门, 新手, 常客, 熟手, 老手, 高手, 大师. docs/ai.md has the scores between them.
pub const LEVELS: [Level; 7] = [
    Level { habits: Some(Habits { miss: 0.8, hasty: 0.6, watch: 0.1, vague: 14.0, greedy: 0.3 }), ..ALL },
    Level { habits: Some(Habits { miss: 0.4, hasty: 0.3, watch: 0.5, vague: 5.0, greedy: 0.1 }), ..ALL },
    Level { loose: 0.17, memory: Some(Memory { plays: 8, high: 12 }), ..ALL },
    Level { memory: Some(Memory { plays: 8, high: 12 }), ..ALL },
    Level { memory: Some(Memory { plays: 32, high: 11 }), ..ALL },
    ALL,
    Level { search: true, ..ALL },
];

/// While more than 56 cards are left, a dozen plays on and then the judgement of a second head that sees all hands.
pub const EARLY: Search = Search { gap: 0.08, moves: 3, worst: 0.45, worlds: 32, prior: 0.35, margin: 0.85, leaf_cards: 20, plies: 12, recall: 6 };
/// From 56 cards on, played on until the rest can be solved.
pub const MIDDLE: Search = Search { gap: 0.10, moves: 4, worst: 0.45, worlds: 40, prior: 0.35, margin: 0.75, leaf_cards: 20, plies: 0, recall: 6 };
/// The card to give back.
pub const RETURN: Search = Search { gap: 0.20, worlds: 32, ..MIDDLE };
/// From 28 cards on, solved.
pub const END: Search = Search { gap: 1.2, moves: 12, worst: 1.2, worlds: 48, prior: 0.25, margin: 0.0, leaf_cards: 0, plies: 0, recall: 6 };
/// How far one world may be searched at the end.
pub const END_NODES: u64 = 250_000;

#[derive(Clone, Copy, Debug)]
pub struct Effort {
    /// Milliseconds for one decision. Only a level that searches needs them.
    pub budget: f64,
}

/// The game as the one to move knows it. The other hands are as likely as any other, and never the real ones.
pub fn blind(g: &Game, rng: &mut Rng) -> Game {
    let mut seen = g.determinize(g.current, rng);
    seen.rng = Rng::new(rng.next_u64());
    seen.dealt = [[0; 54]; 4];
    seen
}

/// Cards that are forgotten are believed to be still in somebody's hand.
fn forget(g: &mut Game, memory: Memory) {
    let gone = g.history.len().saturating_sub(memory.plays);
    for (p, m) in g.history.drain(..gone) {
        for c in m.cards {
            if m.kind != Kind::Tribute && strength(rank_of(c), g.level) < memory.high {
                g.played[p as usize][c as usize] -= 1;
            }
        }
    }
    g.leads.clear();
}

fn best(q: &[f32]) -> usize {
    (0..q.len()).max_by(|&a, &b| q[a].total_cmp(&q[b])).unwrap_or(0)
}

/// What nobody does who knows the rules, however weak: to take the trick from the partner with a bomb or for no gain,
/// to spoil a bomb for an ordinary play, to spend a wild card on a small one, to bomb a few small cards, or to pass
/// when the last cards would go. If the network wants it all the same, it has a reason.
fn silly(g: &Game, m: &Move) -> bool {
    if g.phase != Phase::Play {
        return false;
    }
    let hand = &g.hands[g.current as usize];
    let left = hand_count(hand);
    if m.cards.len() as u32 == left {
        return false;
    }
    if m.is_pass() {
        return g.legal_moves().iter().any(|m| m.cards.len() as u32 == left);
    }
    let partners = !g.is_leading() && team(g.last_player) == team(g.current);
    if m.is_bomb() {
        // somebody about to win may be bombed at any time
        let danger = (0..4).any(|p| team(p) != team(g.current) && g.reported(p).is_some_and(|n| n > 0));
        return partners || g.is_leading() || (!danger && g.last_move.as_ref().is_some_and(|l| !l.is_bomb() && l.cards.len() < 5 && l.key < 11));
    }
    let wild = wild_type(g.level);
    let spoils = m.cards.iter().filter(|&&c| c != wild && c < SJ).any(|&c| {
        let same: u8 = (0..4).map(|s| ctype(rank_of(c), s)).filter(|&t| t != wild).map(|t| hand[t as usize]).sum();
        same >= 4
    });
    let wilds = m.cards.iter().filter(|&&c| c == wild).count();
    spoils || (wilds > 0 && m.cards.len() < 5) || (partners && m.key >= 11)
}

/// The index of the chosen move in `g.legal_moves()`.
pub fn choose(net: Option<&FastNet>, real: &Game, level: Level, effort: Effort, seed: u64) -> usize {
    let deadline = now_ms() + effort.budget;
    let mut rng = Rng::new(seed);
    let g = &blind(real, &mut rng);
    let moves = g.legal_moves();
    let n = moves.len();
    if n < 2 {
        return 0;
    }
    if let Some(habits) = &level.habits {
        return casual_choose(g, &moves, habits, &mut rng);
    }
    let Some(net) = net else { return rule_choose(g, &moves) };
    let mut known = g.clone();
    if let Some(memory) = level.memory {
        forget(&mut known, memory);
    }
    let (moves, q, belief) = net.evaluate_moves(&known, moves, level.search);
    // the network counts in three levels
    let q: Vec<f32> = q.iter().map(|v| v * 3.0).collect();
    let top = best(&q);
    if level.loose > 0.0 {
        let natural: Vec<usize> = (0..n).filter(|&i| i == top || (q[top] - q[i] < 4.0 * level.loose && !silly(g, &moves[i]))).collect();
        let weights: Vec<f64> = natural.iter().map(|&i| (((q[i] - q[top]) / level.loose) as f64).exp()).collect();
        let mut at = rng.uniform() * weights.iter().sum::<f64>();
        for (&i, w) in natural.iter().zip(&weights) {
            at -= w;
            if at <= 0.0 {
                return i;
            }
        }
        return top;
    }
    if !level.search {
        return top;
    }
    search(net, g, &moves, &q, &belief.unwrap_or_default(), deadline, &mut rng).unwrap_or(top)
}

/// Thinks over a close decision. `None`: stay with what the network likes best.
pub fn search(net: &FastNet, g: &Game, moves: &[Move], q: &[f32], belief: &[f32], deadline: f64, rng: &mut Rng) -> Option<usize> {
    let left: u32 = g.hands.iter().map(hand_count).sum();
    let cfg = match g.phase {
        Phase::Return => RETURN,
        _ if left > 56 => EARLY,
        _ if left > 28 => MIDDLE,
        _ => {
            let cands = END.candidates(q)?;
            return endgame_choose(&net.worlds(g, belief, END.worlds, END.recall, rng), moves, &cands, q, &END, END_NODES, deadline);
        }
    };
    net.rollout_choose(g, moves, q, belief, &cfg, deadline, rng)
}

/// Good moves for somebody who asks, the best first.
pub fn advise(net: Option<&FastNet>, real: &Game, seed: u64) -> Vec<Move> {
    let g = &blind(real, &mut Rng::new(seed));
    let Some(net) = net else {
        let moves = g.legal_moves();
        let first = rule_choose(g, &moves);
        let mut order: Vec<usize> = (0..moves.len()).collect();
        order.sort_by_key(|&i| (i != first, moves[i].is_pass(), moves[i].is_bomb(), moves[i].key));
        return order.into_iter().map(|i| moves[i].clone()).collect();
    };
    let (moves, q, _) = net.evaluate_game(g, false);
    let mut order: Vec<usize> = (0..moves.len()).collect();
    order.sort_by(|&a, &b| q[b].total_cmp(&q[a]));
    order.into_iter().map(|i| moves[i].clone()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::game::Rules;

    fn net() -> FastNet {
        crate::net::load(std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/../src/nets/brain.bin")).unwrap()).unwrap()
    }

    /// The same game for whoever is to move, with other cards in the hands this seat cannot see.
    fn swapped(g: &Game, rng: &mut Rng) -> Game {
        let mut other = g.determinize(g.current, rng);
        other.rng = Rng::new(rng.next_u64());
        other.dealt = [[1; 54]; 4];
        other
    }

    /// Nobody looks into the hands of others: whatever is in them, the move is the same.
    #[test]
    fn players_are_blind() {
        let net = net();
        let mut rng = Rng::new(3);
        let (mut asked, mut really_other) = (0, 0);
        for seed in 0..4 {
            let mut g = Game::new(seed, Rules::default());
            // the second round begins with tribute
            for round in 0..2 {
                while matches!(g.phase, Phase::Return | Phase::Play) {
                    let other = swapped(&g, &mut rng);
                    really_other += (other.hands != g.hands) as u32;
                    asked += 1;
                    let dice = rng.next_u64();
                    for (i, level) in LEVELS.into_iter().enumerate() {
                        if level.search && (round == 0 || rng.below(36) > 0) {
                            continue;
                        }
                        let think = |g: &Game| choose(Some(&net), g, level, Effort { budget: f64::INFINITY }, dice);
                        assert_eq!(think(&g), think(&other), "level {}, seed {seed}", i + 1);
                    }
                    assert_eq!(choose(None, &g, LEVELS[5], Effort { budget: 0.0 }, dice), choose(None, &other, LEVELS[5], Effort { budget: 0.0 }, dice));
                    assert_eq!(advise(Some(&net), &g, dice), advise(Some(&net), &other, dice));
                    let moves = g.legal_moves();
                    g.apply(&moves[choose(Some(&net), &g, LEVELS[2], Effort { budget: 0.0 }, dice)]).unwrap();
                }
                g.next_round();
            }
        }
        // at the very end there may be only one way the cards can lie
        assert!(asked > 300 && really_other * 5 > asked * 4, "{really_other} of {asked}");
    }

    /// What was played long ago is out again for somebody who forgets, and nothing else changes.
    #[test]
    fn only_old_low_cards_are_forgotten() {
        for seed in 0..40 {
            let mut g = Game::new(seed, Rules::default());
            let mut rng = Rng::new(seed);
            while g.phase == Phase::Play {
                let mut f = g.clone();
                forget(&mut f, Memory { plays: 8, high: 12 });
                assert_eq!((f.hands, f.legal_moves()), (g.hands, g.legal_moves()));
                assert!(f.history.len() == g.history.len().min(8) && g.history.ends_with(&f.history));
                for p in 0..4 {
                    for c in 0..54u8 {
                        let lately: u8 = f.history.iter().filter(|h| h.0 == p).map(|h| h.1.cards.iter().filter(|&&x| x == c).count() as u8).sum();
                        let all = g.played[p as usize][c as usize];
                        assert_eq!(f.played[p as usize][c as usize], if strength(rank_of(c), g.level) < 12 { lately } else { all });
                    }
                }
                let moves = g.legal_moves();
                g.apply(&moves[rng.below(moves.len() as u64) as usize]).unwrap();
            }
        }
    }

    /// What is given back is chosen like every other move, from what the rules allow.
    #[test]
    fn cards_are_returned_by_the_rules() {
        let net = net();
        let mut seen = 0;
        for seed in 0..60u64 {
            let mut g = Game::new(seed, Rules::default());
            g.set_levels([(seed % 9) as u8; 2], 0);
            g.prev_order = Some([0, 2, 1, 3]);
            g.start_round();
            while g.phase == Phase::Return {
                let low = g.hands[g.current as usize].iter().enumerate().any(|(c, &n)| n > 0 && rank_of(c as u8) <= 8 && rank_of(c as u8) != g.level);
                let level = LEVELS[seed as usize % 6];
                let m = g.legal_moves().swap_remove(choose(Some(&net), &g, level, Effort { budget: 0.0 }, seed));
                let rank = rank_of(m.cards[0]);
                assert!(!low || (rank <= 8 && rank != g.level), "gave back {m:?} at level {}", g.level);
                seen += 1;
                g.apply(&m).unwrap();
            }
        }
        assert!(seen > 40, "only {seen}");
    }

    /// Somebody weak is not foolish: bombs are not thrown at the partner, unless the strongest player would.
    #[test]
    fn the_weak_do_not_bomb_their_partner() {
        let net = net();
        for seed in 0..30 {
            let mut g = Game::new(seed, Rules::default());
            while g.phase == Phase::Play {
                let moves = g.legal_moves();
                let i = choose(Some(&net), &g, LEVELS[seed as usize % 5], Effort { budget: 0.0 }, seed);
                let partners = !g.is_leading() && team(g.last_player) == team(g.current);
                if partners && moves[i].is_bomb() && moves[i].cards.len() as u32 != hand_count(&g.hands[g.current as usize]) {
                    assert_eq!(i, choose(Some(&net), &g, LEVELS[5], Effort { budget: 0.0 }, seed));
                }
                g.apply(&moves[i]).unwrap();
            }
        }
    }
}
