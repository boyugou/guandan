//! Looking back at a move: what the network would have played, and how much the difference came to. It is judged by
//! what the one who moved could know then, never by the real hands of the others.

use crate::agent::{blind, MIDDLE};
use crate::cards::*;
use crate::clock::now_ms;
use crate::fastnet::FastNet;
use crate::game::Game;
use crate::moves::Move;
use crate::search::Search;

/// Always played on until the rest can be solved.
const BACK: Search = Search { worlds: 24, plies: 0, ..MIDDLE };

pub struct Judgement {
    pub best: Move,
    /// How much better the network thinks of it at a glance, in levels. 0 where the same was played.
    pub gap: f32,
    /// Of `best` against the played move over likely deals: weights, their squares, the differences in levels weighted
    /// with them, and the squares of those. What several calls say can be added up.
    pub sums: [f64; 4],
}

/// Whether two moves differ in nothing but suits.
pub fn alike(a: &Move, b: &Move, level: u8) -> bool {
    let ranks = |m: &Move| {
        let mut r: Vec<u8> = m.cards.iter().map(|&c| if c == wild_type(level) { 99 } else { rank_of(c) }).collect();
        r.sort_unstable();
        r
    };
    a.kind == b.kind && a.key == b.key && ranks(a) == ranks(b)
}

/// `played` has to be legal in `real`. Nothing is tried out while the network sees no more than `enough` between the two,
/// or without a budget in milliseconds.
pub fn judge(net: &FastNet, real: &Game, played: &Move, enough: f32, budget: f64, seed: u64) -> Judgement {
    let deadline = now_ms() + budget;
    let mut rng = Rng::new(seed);
    let g = &blind(real, &mut rng);
    let mut moves = g.legal_moves();
    let mine = moves.iter().position(|m| m == played).unwrap_or_else(|| {
        moves.push(played.clone());
        moves.len() - 1
    });
    let (moves, q, belief) = net.evaluate_moves(g, moves, budget > 0.0);
    let top = (0..q.len()).max_by(|&a, &b| q[a].total_cmp(&q[b])).unwrap_or(mine);
    let mut out = Judgement { best: moves[top].clone(), gap: 0.0, sums: [0.0; 4] };
    if top == mine || alike(&moves[top], played, g.level) {
        return out;
    }
    out.gap = (q[top] - q[mine]) * 3.0;
    if out.gap <= enough || budget <= 0.0 {
        return out;
    }
    net.try_worlds(g, &moves, &[mine, top], &belief.unwrap_or_default(), &BACK, &mut rng, |times, v| {
        let (w, d) = (times as f64, (v[1] - v[0]) as f64);
        for (s, x) in out.sums.iter_mut().zip([w, w * w, w * d, w * d * d]) {
            *s += x;
        }
        now_ms() < deadline
    });
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::game::{Phase, Rules};

    /// The real hands of the others make no difference to what is said about a move, and what the network would have
    /// played itself is not blamed.
    #[test]
    fn it_judges_by_what_could_be_known() {
        let net = crate::net::load(&std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/../src/nets/brain.bin")).unwrap()).unwrap();
        let mut rng = Rng::new(4);
        let (mut blamed, mut asked) = (0, 0);
        for seed in 0..3 {
            let mut g = Game::new(seed, Rules::default());
            while g.phase == Phase::Play {
                let moves = g.legal_moves();
                let m = &moves[rng.below(moves.len() as u64) as usize];
                let mut other = g.determinize(g.current, &mut rng);
                other.rng = Rng::new(7);
                other.dealt = [[1; 54]; 4];
                let n = rng.next_u64();
                let budget = if n % 80 == 0 { f64::INFINITY } else { 0.0 };
                let (a, b) = (judge(&net, &g, m, 0.1, budget, n), judge(&net, &other, m, 0.1, budget, n));
                assert_eq!((&a.best, a.gap, a.sums), (&b.best, b.gap, b.sums));
                assert!(moves.contains(&a.best) && a.gap >= 0.0);
                let c = judge(&net, &g, &a.best, 0.1, budget, n);
                assert_eq!((c.gap, c.sums), (0.0, [0.0; 4]));
                asked += 1;
                blamed += (a.gap > 0.1) as u32;
                g.apply(&if seed == 1 { a.best } else { m.clone() }).unwrap();
            }
        }
        assert!(blamed > 20 && asked > 200, "{blamed} of {asked}");
    }
}
