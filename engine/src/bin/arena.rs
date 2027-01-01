//! Two players against each other on the same deals, once in each pair of seats.
//!
//!   cargo run --release --bin arena -- <network> <a> <b> [deals] [budget ms] [seed]
//!
//! A player is 1 to 4 for a level of the game, `rule` for the hand-written one, `random`, or
//! `loose:plain:search` to try another level, such as 0.3:0.2:0.
//! One deal is one round at a random level. The error is taken over deals, whose two rounds belong together.

use guandan_engine::agent::{choose, Effort, Level, LEVELS};
use guandan_engine::cards::Rng;
use guandan_engine::clock::now_ms;
use guandan_engine::fastnet::FastNet;
use guandan_engine::game::{Game, Phase, Rules};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

#[derive(Clone, Copy)]
enum Player {
    Rule,
    Random,
    Net(Level),
}

fn player(s: &str) -> Player {
    match s {
        "rule" => Player::Rule,
        "random" => Player::Random,
        _ => match s.parse::<usize>() {
            Ok(n) => Player::Net(LEVELS[n - 1]),
            _ => {
                let v: Vec<f32> = s.split(':').map(|x| x.parse().expect("a player")).collect();
                Player::Net(Level { loose: v[0], plain: v[1], search: v[2] > 0.0 })
            }
        },
    }
}

fn round(net: &FastNet, seed: u64, who: [Player; 2], budget: f64, times: &mut Vec<f64>) -> (bool, f64) {
    let mut rng = Rng::new(seed);
    let mut g = Game::new(seed, Rules::default());
    // as in the middle of a match: some level, and tribute for the round before
    let level = rng.below(13) as u8;
    g.set_levels([level, level], rng.below(2) as i8);
    if rng.below(4) > 0 {
        let mut order = [0u8, 1, 2, 3];
        rng.shuffle(&mut order);
        g.prev_order = Some(order);
        g.banker = (order[0] & 1) as i8;
    }
    g.start_round();
    let mut dice = Rng::new(seed ^ 0x5EED);
    while matches!(g.phase, Phase::Play | Phase::Return) {
        let moves = g.legal_moves();
        let i = match who[(g.current & 1) as usize] {
            Player::Rule => guandan_engine::bot::rule_choose(&g, &moves),
            Player::Random => dice.below(moves.len() as u64) as usize,
            Player::Net(l) => {
                let t = now_ms();
                let i = choose(Some(net), &g, l, Effort { threads: 1, budget }, dice.next_u64());
                if l.search && moves.len() > 1 {
                    times.push(now_ms() - t);
                }
                i
            }
        };
        g.apply(&moves[i]).unwrap();
    }
    let r = g.last_result.as_ref().unwrap();
    (r.win_team == 0, g.round_reward(0) as f64)
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let net = guandan_engine::net::load(&std::fs::read(&a[0]).unwrap()).unwrap();
    let (x, y) = (player(&a[1]), player(&a[2]));
    let deals: usize = a.get(3).map_or(2000, |s| s.parse().unwrap());
    let budget: f64 = a.get(4).map_or(f64::INFINITY, |s| s.parse().unwrap());
    let seed: u64 = a.get(5).map_or(1, |s| s.parse().unwrap());
    let next = AtomicUsize::new(0);
    let all = Mutex::new((Vec::new(), Vec::new()));
    let threads = std::env::var("THREADS").ok().and_then(|s| s.parse().ok()).unwrap_or(std::thread::available_parallelism().unwrap().get());
    let start = now_ms();
    std::thread::scope(|s| {
        for _ in 0..threads {
            s.spawn(|| {
                let (mut mine, mut times) = (vec![], vec![]);
                loop {
                    let i = next.fetch_add(1, Ordering::Relaxed);
                    if i >= deals {
                        break;
                    }
                    let d = seed * 10_000_000 + i as u64;
                    let (w1, l1) = round(&net, d, [x, y], budget, &mut times);
                    let (w2, l2) = round(&net, d, [y, x], budget, &mut times);
                    mine.push(((w1 as u8 + !w2 as u8) as f64 / 2.0, (l1 - l2) / 2.0));
                }
                let mut all = all.lock().unwrap();
                all.0.extend(mine);
                all.1.extend(times);
            });
        }
    });
    let (results, mut times) = all.into_inner().unwrap();
    let stat = |f: &dyn Fn(&(f64, f64)) -> f64| {
        let n = results.len() as f64;
        let m = results.iter().map(f).sum::<f64>() / n;
        let v = results.iter().map(|r| (f(r) - m).powi(2)).sum::<f64>() / (n - 1.0);
        (m, 1.96 * (v / n).sqrt())
    };
    let (w, we) = stat(&|r| r.0);
    let (l, le) = stat(&|r| r.1);
    println!("{} against {}: {} deals, {} rounds, {:.0} s", a[1], a[2], results.len(), results.len() * 2, (now_ms() - start) / 1000.0);
    println!("  rounds won {:.2}% ± {:.2} (95%: {:.2} to {:.2})   levels per round {:+.3} ± {:.3}", w * 100.0, we * 100.0, (w - we) * 100.0, (w + we) * 100.0, l, le);
    if !times.is_empty() {
        times.sort_by(f64::total_cmp);
        let at = |p: f64| times[((times.len() - 1) as f64 * p) as usize];
        println!("  search, one thread: median {:.0} ms, mean {:.0}, 90% {:.0}, 99% {:.0}, longest {:.0}, {} decisions", at(0.5), times.iter().sum::<f64>() / times.len() as f64, at(0.9), at(0.99), at(1.0), times.len());
    }
}
