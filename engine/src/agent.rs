//! The players. All four see what a person in their seat sees and nothing else: before anything is thought, the hands
//! of the others are dealt anew from the cards this seat has not seen (`blind`).

use crate::bot::rule_choose;
use crate::cards::{hand_count, Rng};
use crate::clock::now_ms;
use crate::endgame::{endgame_choose_full, EndgameCfg};
use crate::fastnet::{FastNet, RolloutCfg};
use crate::game::{Game, Phase};
use crate::moves::Move;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Level {
    /// How much worse a move may look and still be played now and then, in levels won or lost. 0: always the best.
    pub loose: f32,
    /// How often the hand-written player decides instead of the network.
    pub plain: f32,
    /// Plays likely deals to the end before a close decision.
    pub search: bool,
}

/// 新手, 熟手, 高手, 大师. docs/ai.md has the scores between them.
pub const LEVELS: [Level; 4] = [
    Level { loose: 0.6, plain: 0.6, search: false },
    Level { loose: 0.25, plain: 0.0, search: false },
    Level { loose: 0.0, plain: 0.0, search: false },
    Level { loose: 0.0, plain: 0.0, search: true },
];

#[derive(Clone, Copy, Debug)]
pub struct Effort {
    pub threads: usize,
    /// Milliseconds for one decision.
    pub budget: f64,
}

/// The game as the one to move knows it. The other hands are as likely as any other, and never the real ones.
pub fn blind(g: &Game, rng: &mut Rng) -> Game {
    let mut seen = g.determinize(g.current, rng);
    seen.rng = Rng::new(rng.next_u64());
    seen
}

fn best(q: &[f32]) -> usize {
    (0..q.len()).max_by(|&a, &b| q[a].total_cmp(&q[b])).unwrap_or(0)
}

/// The index of the chosen move in `g.legal_moves()`.
pub fn choose(net: Option<&FastNet>, real: &Game, level: Level, effort: Effort, seed: u64) -> usize {
    let deadline = now_ms() + effort.budget;
    let mut rng = Rng::new(seed);
    let g = &blind(real, &mut rng);
    let n = g.legal_moves().len();
    if n < 2 {
        return 0;
    }
    let Some(net) = net else { return rule_choose(g, &g.legal_moves()) };
    if level.plain > 0.0 && rng.uniform() < level.plain as f64 {
        return rule_choose(g, &g.legal_moves());
    }
    let (moves, q, belief) = net.evaluate_game(g, level.search);
    // the network counts in three levels
    let q: Vec<f32> = q.iter().map(|v| v * 3.0).collect();
    let top = best(&q);
    if level.loose > 0.0 {
        let weights: Vec<f64> = q.iter().map(|v| (((v - q[top]) / (level.loose * 0.35)) as f64).exp()).collect();
        let mut at = rng.uniform() * weights.iter().sum::<f64>();
        for (i, w) in weights.iter().enumerate() {
            at -= w;
            if at <= 0.0 && q[top] - q[i] <= level.loose * 1.5 {
                return i;
            }
        }
        return top;
    }
    if !level.search {
        return top;
    }
    let left: u32 = g.hands.iter().map(hand_count).sum();
    let found = if g.phase == Phase::Play && left <= 28 {
        let cfg = EndgameCfg { cards: 28, worlds: 48, threads: effort.threads, deadline, ..EndgameCfg::default() };
        endgame_choose_full(g, top, &cfg, None, belief.as_deref(), Some(&q), 0.25, Some((net, 2, 6)), rng.next_u64())
    } else {
        let early = left > 56;
        let cfg = RolloutCfg {
            min_cards: 29,
            max_cards: 108,
            early_cards: 56,
            early_close_gap: 0.08,
            worlds: if early { 32 } else { 40 },
            top_k: if early { 3 } else { 4 },
            close_gap: 0.10,
            margin_se: if early { 0.85 } else { 0.75 },
            bomb_gamma: 0.25,
            solver_leaf_cards: 20,
            early_oracle_plies: 12,
            early_oracle_blend: 1.0,
            smc_oversample: 2,
            threads: effort.threads,
            deadline,
            ..RolloutCfg::default()
        };
        net.rollout_choose(g, top, &q, belief.as_deref(), &cfg, rng.next_u64())
    };
    debug_assert_eq!(moves.len(), q.len());
    found.unwrap_or(top)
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
