// Derived from guandan-rl (https://github.com/wlx7/guandan-rl, commit f2fe08e), Copyright (c) 2026 wlx7,
// MIT License (licenses/guandan-rl.txt). Changed for this project.
//! Support for thinking ahead: sampling the hidden hands consistently with everything one
//! player has observed ("determinization"), and comparing moves over such samples.

use crate::cards::*;
use crate::features::*;
use crate::game::*;

impl Game {
    /// A copy of the game in which the hands of the other three players are re-dealt at
    /// random from the cards `me` has not seen, keeping each player's card count and the
    /// cards known to be in their hand (received through tribute / return and not played).
    pub fn determinize(&self, me: u8, rng: &mut Rng) -> Game {
        self.determinize_guided(me, None, rng)
    }

    /// Like `determinize`, but guided by what the network believes: 324 logits (`3 x 54 x 2`: `P(count >= 1)` and
    /// `P(count == 2)` for the seats `me + 1, me + 2, me + 3`), scaled by Sinkhorn-Knopp to match the hand sizes and the
    /// unseen cards, keeping the correlation of two equal cards and what tribute tells for certain. Cards of one rank
    /// are somewhat more likely to sit together, because bombs are kept.
    pub fn determinize_belief(&self, me: u8, logits: &[f32], rng: &mut Rng) -> Game {
        debug_assert_eq!(logits.len(), HIDDEN_DIM);
        self.determinize_guided(me, Some(logits), rng)
    }

    fn tribute_forbidden(&self, me: u8) -> [[bool; 54]; 3] {
        let mut forbidden = [[false; 54]; 3];
        let lv = self.level;
        let wt = wild_type(lv);
        let r_idx = |p: u8| -> Option<usize> {
            if p == me { None } else { Some((((p + 4 - me) & 3) - 1) as usize) }
        };
        let mut paid_bj = false;
        for t in &self.tribute {
            if t.is_return {
                continue;
            }
            if t.card == BJ {
                paid_bj = true;
            }
            if let Some(r) = r_idx(t.from) {
                let s_trib = strength(rank_of(t.card), lv);
                for c in 0..54u8 {
                    if c != wt && strength(rank_of(c), lv) > s_trib {
                        forbidden[r][c as usize] = true;
                    }
                }
            }
        }
        if !self.anti_tribute && paid_bj {
            for t in &self.tribute {
                if !t.is_return {
                    if let Some(r) = r_idx(t.from) {
                        forbidden[r][BJ as usize] = true;
                    }
                }
            }
        } else if self.anti_tribute {
            if let Some(ord) = self.prev_order {
                let double = team(ord[0]) == team(ord[1]);
                for &q in if double { &ord[..2] } else { &ord[..3] } {
                    if let Some(r) = r_idx(q) {
                        forbidden[r][BJ as usize] = true;
                    }
                }
            }
        }
        forbidden
    }

    fn determinize_guided(&self, me: u8, logits: Option<&[f32]>, rng: &mut Rng) -> Game {
        /// Every player keeps this share of their chance, so that a wrong belief rules nothing out.
        const FLOOR: f64 = 0.02;
        /// How much likelier each card of a rank makes the next one.
        const TOGETHER: f64 = 0.25;
        let mut g = self.clone();
        let mut pool = unseen(self, me);
        let q_of: [u8; 3] = [(me + 1) & 3, (me + 2) & 3, (me + 3) & 3];
        let mut new_hands = [[0u8; 54]; 4];
        let mut left = [0u32; 4];
        for &q in &q_of {
            left[q as usize] = hand_count(&self.hands[q as usize]);
        }
        // 1. Cards known to sit in a hand (received through tribute / return and not played)
        for t in &self.tribute {
            let q = t.to;
            if q == me {
                continue;
            }
            let c = t.card as usize;
            let known = (1u8).saturating_sub(self.played[q as usize][c].min(1));
            if known > 0 && pool[c] > 0 && left[q as usize] > 0 && new_hands[q as usize][c] < 2 {
                new_hands[q as usize][c] += 1;
                pool[c] -= 1;
                left[q as usize] -= 1;
            }
        }
        let total_left: u32 = q_of.iter().map(|&q| left[q as usize]).sum();
        if total_left == 0 {
            for &q in &q_of {
                g.hands[q as usize] = new_hands[q as usize];
            }
            g.rng = Rng::new(rng.next_u64());
            return g;
        }
        // without a belief all deals are equally likely
        let Some(logits) = logits else {
            let mut rest: Vec<u8> = Vec::with_capacity(81);
            for c in 0..54u8 {
                for _ in 0..pool[c as usize] {
                    rest.push(c);
                }
            }
            rng.shuffle(&mut rest);
            let mut k = 0;
            for &q in &q_of {
                for _ in 0..left[q as usize] {
                    if k < rest.len() {
                        new_hands[q as usize][rest[k] as usize] += 1;
                        k += 1;
                    }
                }
            }
            for &q in &q_of {
                g.hands[q as usize] = new_hands[q as usize];
            }
            g.rng = Rng::new(rng.next_u64());
            return g;
        };

        // 2. Hard tribute / anti-tribute deductions + belief probabilities (p1, p2)
        let forbidden = self.tribute_forbidden(me);
        let sig = |x: f32| 1.0 / (1.0 + (-x.clamp(-30.0, 30.0)).exp());
        let mut e = [[0f64; 54]; 3];
        let mut rho = [[0f64; 54]; 3];
        let mut q1_only = [[0f64; 54]; 3];
        let tot_f = total_left as f64;

        for r in 0..3 {
            let q = q_of[r] as usize;
            if left[q] == 0 {
                continue;
            }
            let cap_share = left[q] as f64 / tot_f;
            let eps = FLOOR * cap_share;
            let unif_rho = if total_left > 1 && left[q] > 1 {
                (left[q] - 1) as f64 / (total_left - 1) as f64
            } else {
                0.0
            };
            for t in 0..54 {
                let pc = pool[t];
                if pc == 0 || forbidden[r][t] || new_hands[q][t] >= 2 {
                    continue;
                }
                let base = (r * 54 + t) * 2;
                let p1 = sig(logits[base]) as f64;
                let p2 = (sig(logits[base + 1]) as f64).min(p1);
                if new_hands[q][t] == 1 {
                    let rem_p = if p1 > 1e-4 { (p2 / p1).min(1.0) } else { 0.0 };
                    e[r][t] = rem_p + eps;
                    q1_only[r][t] = rem_p + eps;
                    rho[r][t] = 0.0;
                } else if pc == 1 {
                    e[r][t] = p1 + eps;
                    q1_only[r][t] = p1 + eps;
                    rho[r][t] = 0.0;
                } else {
                    let w_net = p1 + p2;
                    e[r][t] = w_net + 2.0 * eps;
                    let net_rho = if w_net > 1e-5 { (2.0 * p2 / w_net).min(1.0) } else { unif_rho };
                    rho[r][t] = (w_net * net_rho + 2.0 * eps * unif_rho) / (w_net + 2.0 * eps);
                    q1_only[r][t] = (p1 - p2).max(0.0) + eps * (1.0 - unif_rho);
                }
            }
        }

        // Fallback if all active seats were marked forbidden for some card t
        for t in 0..54 {
            if pool[t] > 0 && (e[0][t] + e[1][t] + e[2][t]) <= 1e-12 {
                for r in 0..3 {
                    let q = q_of[r] as usize;
                    if left[q] > 0 && new_hands[q][t] < 2 {
                        e[r][t] = (left[q] as f64 / tot_f) * pool[t] as f64;
                        q1_only[r][t] = e[r][t];
                        rho[r][t] = if total_left > 1 && left[q] > 1 {
                            (left[q] - 1) as f64 / (total_left - 1) as f64
                        } else {
                            0.0
                        };
                    }
                }
            }
        }

        // 3. Sinkhorn-Knopp IPF (6 iterations): match column sums = pool[t] and row sums = left[q]
        for _ in 0..6 {
            for t in 0..54 {
                if pool[t] == 0 {
                    continue;
                }
                let cs = e[0][t] + e[1][t] + e[2][t];
                if cs > 1e-12 {
                    let scale = pool[t] as f64 / cs;
                    for r in 0..3 {
                        let q = q_of[r] as usize;
                        let cap = (pool[t] as u32).min(left[q]).min((2 - new_hands[q][t]) as u32) as f64;
                        e[r][t] = (e[r][t] * scale).min(cap);
                    }
                }
            }
            for r in 0..3 {
                let q = q_of[r] as usize;
                if left[q] == 0 {
                    continue;
                }
                let rs: f64 = e[r].iter().sum();
                if rs > 1e-12 {
                    let scale = left[q] as f64 / rs;
                    for t in 0..54 {
                        if pool[t] > 0 {
                            e[r][t] *= scale;
                        }
                    }
                }
            }
        }
        for t in 0..54 {
            if pool[t] > 0 {
                let cs = e[0][t] + e[1][t] + e[2][t];
                if cs > 1e-12 {
                    let scale = pool[t] as f64 / cs;
                    for r in 0..3 {
                        e[r][t] *= scale;
                    }
                }
            }
        }

        // 4. Order unseen card types by highest concentration first (with small random tie-break)
        let wt = wild_type(self.level) as usize;
        let mut rk_exp = [[0f64; 13]; 3];
        for t in (0..52).filter(|&t| t != wt) {
            for r in 0..3 {
                rk_exp[r][t >> 2] += e[r][t];
            }
        }
        let mut rem_e = [0f64; 3];
        for r in 0..3 {
            rem_e[r] = e[r].iter().sum();
        }
        let mut order: [(f64, u8); 54] = [(0.0, 0); 54];
        let mut n_ord = 0usize;
        for t in 0..54u8 {
            let tu = t as usize;
            let pc = pool[tu];
            if pc == 0 {
                continue;
            }
            let pcf = pc as f64;
            let mut mx = (e[0][tu] / pcf).max(e[1][tu] / pcf).max(e[2][tu] / pcf);
            if tu < 52 && tu != wt {
                let rk = tu >> 2;
                let unseen_rk: u8 = (0..4)
                    .map(|s| {
                        let c = 4 * rk + s;
                        if c == wt { 0 } else { pool[c] }
                    })
                    .sum();
                if unseen_rk >= 4 {
                    let r_mx = rk_exp[0][rk].max(rk_exp[1][rk]).max(rk_exp[2][rk]);
                    mx = mx.max(r_mx / (unseen_rk as f64).max(4.0));
                }
            }
            order[n_ord] = (mx + rng.uniform() * 0.02, t);
            n_ord += 1;
        }
        order[..n_ord].sort_unstable_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));

        let pick_r = |w: &[f64; 3], left: &[u32; 4], t: usize, new_hands: &[[u8; 54]; 4], rng: &mut Rng| -> usize {
            let sum = w[0] + w[1] + w[2];
            if sum > 0.0 {
                let mut x = rng.uniform() * sum;
                let mut last_ok = 0;
                for r in 0..3 {
                    if w[r] > 0.0 {
                        last_ok = r;
                        if x < w[r] {
                            return r;
                        }
                        x -= w[r];
                    }
                }
                return last_ok;
            }
            let mut avail = [0usize; 3];
            let mut na = 0;
            for r in 0..3 {
                let q = q_of[r] as usize;
                if left[q] > 0 && new_hands[q][t] < 2 {
                    avail[na] = r;
                    na += 1;
                }
            }
            if na == 0 {
                for r in 0..3 {
                    if left[q_of[r] as usize] > 0 {
                        return r;
                    }
                }
                0
            } else {
                avail[rng.below(na as u64) as usize]
            }
        };

        // 5. Sample owners with capacity-ratio tracking and exact 2-copy Bayes correlation
        for &(_, t_u8) in &order[..n_ord] {
            let t = t_u8 as usize;
            let pc = pool[t];
            let mut cap_adj = [0f64; 3];
            let mut boost = [1.0f64; 3];
            let is_nat_rk = t < 52 && t != wt;
            let rk = t >> 2;
            for r in 0..3 {
                let q = q_of[r] as usize;
                if left[q] > 0 && new_hands[q][t] < 2 {
                    cap_adj[r] = left[q] as f64 / rem_e[r].max(0.05);
                    if is_nat_rk && rk_exp[r][rk] >= 1.6 {
                        let got_rk: u8 = (0..4)
                            .map(|s| {
                                let c = 4 * rk + s;
                                if c == wt { 0 } else { new_hands[q][c] }
                            })
                            .sum();
                        if got_rk >= 2 {
                            boost[r] = 1.0 + TOGETHER * ((got_rk - 1) as f64);
                        }
                    }
                }
            }
            if pc == 1 {
                let w = [
                    e[0][t] * cap_adj[0] * boost[0],
                    e[1][t] * cap_adj[1] * boost[1],
                    e[2][t] * cap_adj[2] * boost[2],
                ];
                let r1 = pick_r(&w, &left, t, &new_hands, rng);
                let q1 = q_of[r1] as usize;
                new_hands[q1][t] += 1;
                left[q1] = left[q1].saturating_sub(1);
            } else {
                let w1 = [
                    0.5 * e[0][t] * cap_adj[0] * boost[0],
                    0.5 * e[1][t] * cap_adj[1] * boost[1],
                    0.5 * e[2][t] * cap_adj[2] * boost[2],
                ];
                let r1 = pick_r(&w1, &left, t, &new_hands, rng);
                let q1 = q_of[r1] as usize;
                new_hands[q1][t] += 1;
                left[q1] = left[q1].saturating_sub(1);

                let mut w2 = [0f64; 3];
                let mut p_same = 0.0;
                if left[q1] > 0 && new_hands[q1][t] < 2 {
                    let rem_after = (rem_e[r1] - 0.5 * e[r1][t]).max(0.05);
                    let mut b2 = 1.0f64;
                    if is_nat_rk && rk_exp[r1][rk] >= 1.6 {
                        let got_rk: u8 = (0..4)
                            .map(|s| {
                                let c = 4 * rk + s;
                                if c == wt { 0 } else { new_hands[q1][c] }
                            })
                            .sum();
                        if got_rk >= 2 {
                            b2 = 1.0 + 0.5 * TOGETHER * ((got_rk - 1) as f64);
                        }
                    }
                    p_same = (rho[r1][t] * (left[q1] as f64 / rem_after) * b2).min(0.98);
                }
                let mut other_sum = 0.0;
                let mut other_cnt = 0usize;
                for r in 0..3 {
                    let q = q_of[r] as usize;
                    if r != r1 && left[q] > 0 && new_hands[q][t] < 2 {
                        let rem_after = (rem_e[r] - 0.5 * e[r][t]).max(0.05);
                        w2[r] = q1_only[r][t].max(1e-6) * (left[q] as f64 / rem_after);
                        other_sum += w2[r];
                        other_cnt += 1;
                    }
                }
                if other_cnt == 0 {
                    w2[r1] = 1.0;
                } else {
                    w2[r1] = p_same;
                    let scale = (1.0 - p_same) / other_sum.max(1e-12);
                    for r in 0..3 {
                        if r != r1 {
                            w2[r] *= scale;
                        }
                    }
                }
                let r2 = pick_r(&w2, &left, t, &new_hands, rng);
                let q2 = q_of[r2] as usize;
                new_hands[q2][t] += 1;
                left[q2] = left[q2].saturating_sub(1);
            }
            for r in 0..3 {
                rem_e[r] = (rem_e[r] - e[r][t]).max(0.0);
            }
        }

        for &q in &q_of {
            g.hands[q as usize] = new_hands[q as usize];
        }
        g.rng = Rng::new(rng.next_u64());
        g
    }
}

impl Game {
    /// The position at the start of this round's play phase, rebuilt from the current hands
    /// plus every card played since (all of them are in `history`).
    pub fn play_start(&self) -> Option<Game> {
        let first = self.history.first()?.0;
        let mut g = self.clone();
        for p in 0..4 {
            for t in 0..54 {
                g.hands[p][t] += self.played[p][t];
            }
        }
        g.played = [[0; 54]; 4];
        g.history.clear();
        g.finished.clear();
        g.last_move = None;
        g.passes = 0;
        g.current = first;
        g.last_player = first;
        g.trick_id = 0;
        g.bombs = [0; 4];
        g.jiefeng = false;
        g.phase = Phase::Play;
        g.winner = -1;
        g.last_result = None;
        Some(g)
    }
}

/// How a close decision is thought over in sampled worlds.
#[derive(Clone, Copy, Debug)]
pub struct Search {
    /// Only if the second best move is at most so much worse for the network, in levels.
    pub gap: f32,
    /// Which moves are tried: so many, and none that the network thinks worse than the best by more than this.
    pub moves: usize,
    pub worst: f32,
    /// At most so many worlds, duplicates counted.
    pub worlds: usize,
    /// How much the opinion of the network counts next to what happened in the worlds.
    pub prior: f64,
    /// By how many standard errors another move must be better to be played.
    pub margin: f64,
    /// Solve exactly from so many cards on.
    pub leaf_cards: u32,
    /// Judge the position after so many plays instead of playing to the end. 0: play on.
    pub plies: u32,
    /// How many of the last plays of the others are asked whether they fit a sampled world.
    pub recall: usize,
}

impl Search {
    /// The moves worth a comparison, the best first. `None` if there is nothing to compare.
    pub fn candidates(&self, q: &[f32]) -> Option<Vec<usize>> {
        let mut order: Vec<usize> = (0..q.len()).collect();
        order.sort_by(|&a, &b| q[b].total_cmp(&q[a]));
        let top = q[*order.first()?];
        if order.len() < 2 || top - q[order[1]] > self.gap {
            return None;
        }
        order.truncate(self.moves);
        order.retain(|&i| top - q[i] <= self.worst);
        (order.len() > 1).then_some(order)
    }

    /// Tries the candidates, of which the first is the one to beat, in one world after the other until the time is over.
    /// `values` gives what the moves come to in a world, in levels, or `None` if that cannot be found out. The answer is
    /// another move only if it is better by more than chance.
    pub fn compare(&self, worlds: &[(Game, u32)], cands: &[usize], q: &[f32], deadline: f64, mut values: impl FnMut(&Game, &[usize]) -> Option<Vec<f32>>) -> Option<usize> {
        // against the first candidate: weights, and sums of differences and of their squares
        let (mut n, mut n2) = (0f64, 0f64);
        let mut sums = vec![(0f64, 0f64); cands.len()];
        for (world, times) in worlds {
            if crate::clock::now_ms() > deadline {
                break;
            }
            let Some(results) = values(world, cands) else { continue };
            let w = *times as f64;
            n += w;
            n2 += w * w;
            for (s, v) in sums.iter_mut().zip(&results) {
                let d = (v - results[0]) as f64;
                *s = (s.0 + w * d, s.1 + w * d * d);
            }
        }
        if n < 4.0 {
            return None;
        }
        let mean = |k: usize| sums[k].0 / n;
        // a little spread is assumed from the start, so that a few equal results are not taken for certainty
        let error = |k: usize| ((sums[k].1 - sums[k].0 * sums[k].0 / n + 0.25).max(0.0) / n * n2).sqrt() / n;
        let score = |k: usize| (1.0 - self.prior) * mean(k) + self.prior * (q[cands[k]] - q[cands[0]]) as f64;
        let best = (1..cands.len()).max_by(|&a, &b| score(a).total_cmp(&score(b)))?;
        (score(best) > 1e-9 && mean(best) > 1e-9 && mean(best) > self.margin * error(best)).then(|| cands[best])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn determinize_keeps_counts_and_own_hand() {
        let mut rng = Rng::new(5);
        for seed in 0..30u64 {
            let mut g = Game::new(seed, Rules::default());
            // play a few random moves
            for _ in 0..(seed as usize % 40) {
                if g.phase != Phase::Play && g.phase != Phase::Return {
                    break;
                }
                let mv = g.legal_moves();
                let m = mv[rng.below(mv.len() as u64) as usize].clone();
                g.apply(&m).unwrap();
            }
            if g.phase != Phase::Play {
                continue;
            }
            let me = g.current;
            let d = g.determinize(me, &mut rng);
            assert_eq!(d.hands[me as usize], g.hands[me as usize]);
            for p in 0..4 {
                assert_eq!(hand_count(&d.hands[p]), hand_count(&g.hands[p]));
            }
            let total: u32 = (0..4).map(|p| hand_count(&d.hands[p]) + hand_count(&d.played[p])).sum();
            assert_eq!(total, 108);
            for t in 0..54 {
                let n: u8 = (0..4).map(|p| d.hands[p][t] + d.played[p][t]).sum();
                assert_eq!(n, 2);
            }
        }
    }

    #[test]
    fn replay_reproduces_the_round() {
        let mut rng = Rng::new(9);
        for seed in 0..30u64 {
            let mut g = Game::new(seed, Rules::default());
            for _ in 0..(10 + seed as usize * 3) {
                if g.phase != Phase::Play {
                    break;
                }
                let mv = g.legal_moves();
                let m = mv[rng.below(mv.len() as u64) as usize].clone();
                g.apply(&m).unwrap();
            }
            if g.phase != Phase::Play {
                continue;
            }
            let mut r = g.play_start().unwrap();
            for (_, m) in g.history.clone() {
                r.apply(&m).unwrap();
            }
            assert_eq!(r.hands, g.hands);
            assert_eq!(r.played, g.played);
            assert_eq!(r.current, g.current);
            assert_eq!(r.finished, g.finished);
            let me = g.current;
            // a sampled world replays the same history
            let w = g.determinize(me, &mut rng);
            let mut rw = w.play_start().unwrap();
            for (_, m) in w.history.clone() {
                rw.apply(&m).unwrap();
            }
            assert_eq!(rw.hands, w.hands);
        }
    }

    #[test]
    fn belief_determinize_keeps_counts_and_follows_beliefs() {
        let mut rng = Rng::new(17);
        let g = Game::new(4, Rules::default());
        let me = g.current;
        // belief: the others hold exactly what they really hold
        let mut logits = vec![-20f32; HIDDEN_DIM];
        for r in 0..3usize {
            let q = (me as usize + r + 1) % 4;
            for t in 0..54 {
                for k in 0..g.hands[q][t] as usize {
                    logits[(r * 54 + t) * 2 + k] = 20.0;
                }
            }
        }
        let mut hits = 0u32;
        let mut total = 0u32;
        for _ in 0..20 {
            let d = g.determinize_belief(me, &logits, &mut rng);
            assert_eq!(d.hands[me as usize], g.hands[me as usize]);
            for p in 0..4 {
                assert_eq!(hand_count(&d.hands[p]), hand_count(&g.hands[p]));
            }
            for t in 0..54 {
                let n: u8 = (0..4).map(|p| d.hands[p][t]).sum();
                let m: u8 = (0..4).map(|p| g.hands[p][t]).sum();
                assert_eq!(n, m);
            }
            for p in 0..4 {
                if p as u8 == me {
                    continue;
                }
                for t in 0..54 {
                    hits += d.hands[p][t].min(g.hands[p][t]) as u32;
                }
                total += hand_count(&g.hands[p]);
            }
        }
        // with a perfect belief almost every card lands with its real owner
        assert!(hits as f32 / total as f32 > 0.9, "{} / {}", hits, total);
    }

    #[test]
    fn belief_determinize_preserves_pairs_and_tribute_deductions() {
        let mut rng = Rng::new(99);
        // Play until round 2 so tribute / anti-tribute occurs
        for seed in 1..40u64 {
            let mut g = Game::new(seed, Rules::default());
            while g.phase != Phase::RoundOver {
                let mv = g.legal_moves();
                g.apply(&mv[rng.below(mv.len() as u64) as usize]).unwrap();
            }
            g.next_round();
            while g.phase == Phase::Return {
                let mv = g.legal_moves();
                g.apply(&mv[0]).unwrap();
            }
            if g.tribute.is_empty() {
                continue;
            }
            let me = g.current;
            let logits = vec![0.0f32; HIDDEN_DIM]; // neutral logits (p1 = 0.5, p2 = 0.5 -> clamped to p1)
            for _ in 0..15 {
                let d = g.determinize_belief(me, &logits, &mut rng);
                for p in 0..4 {
                    assert_eq!(hand_count(&d.hands[p]), hand_count(&g.hands[p]));
                }
                // Check tribute payer upper-bound deduction
                for tr in &g.tribute {
                    if !tr.is_return && tr.from != me {
                        let s_trib = strength(rank_of(tr.card), g.level);
                        let wt = wild_type(g.level);
                        for c in 0..54u8 {
                            if c != wt && strength(rank_of(c), g.level) > s_trib {
                                // Only allowed if received in return (return cards are <= 10, except level card <= 10)
                                let got_ret = g.tribute.iter().any(|x| x.is_return && x.to == tr.from && x.card == c);
                                if !got_ret {
                                    assert_eq!(d.hands[tr.from as usize][c as usize], 0, "violated tribute upper bound");
                                }
                            }
                        }
                        if tr.card == BJ && !g.anti_tribute {
                            assert_eq!(d.hands[tr.from as usize][BJ as usize], 0, "payer held 2nd BJ without anti-tribute");
                        }
                    }
                }
            }
            return;
        }
        panic!("no tribute round tested");
    }
}
