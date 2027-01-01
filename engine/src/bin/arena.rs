//! Two players against each other on the same deals, once in each pair of seats.
//!
//!   cargo run --release --bin arena -- <network> <a> <b> [deals] [budget ms] [seed]
//!
//! A player is 1 to 7 for a level of the game, `rule` for the hand-written one, `random`, `loose:0.3` to try another
//! looseness, `loose:0/8,12` to remember 8 plays and the cards from strength 12 on, or `casual:miss,hasty,watch,vague,greedy` to try other habits.
//! A player may have its own time: `4@300`. Milliseconds are those a thread has worked, whatever else the machine does.
//! OTHER=<file> gives the second player another network, THREADS says how many deals are played at a time.
//! RULES=<bytes> plays by other rules, as `0,0,6,3,0,1,0,0,1`: see `Rules::from_bytes`.
//! MATCHES=1 plays whole matches from 2 on instead, so many as there would be deals, twice each.
//! One deal is one round at a random level. The error is taken over deals, whose two rounds belong together.

use guandan_engine::agent::{choose, Effort, Level, Memory, LEVELS};
use guandan_engine::cards::Rng;
use guandan_engine::casual::Habits;
use guandan_engine::clock::now_ms;
use guandan_engine::fastnet::FastNet;
use guandan_engine::game::{Game, Phase, Rules};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

#[derive(Clone, Copy)]
enum Player {
    Rule,
    Random,
    Net(Level, f64),
}

fn player(s: &str, budget: f64) -> Player {
    let (s, budget) = s.split_once('@').map_or((s, budget), |(s, b)| (s, b.parse().expect("milliseconds")));
    match s {
        "rule" => Player::Rule,
        "random" => Player::Random,
        _ => match s.parse::<usize>() {
            Ok(n) => Player::Net(LEVELS[n - 1], budget),
            _ if s.starts_with("casual:") => {
                let v: Vec<f64> = s[7..].split(',').map(|x| x.parse().expect("five numbers")).collect();
                Player::Net(Level { loose: 0.0, search: false, memory: None, habits: Some(Habits { miss: v[0], hasty: v[1], watch: v[2], vague: v[3], greedy: v[4] }) }, budget)
            }
            _ => {
                let (s, memory) = match s.split_once('/') {
                    None => (s, None),
                    Some((s, m)) => {
                        let (plays, high) = m.split_once(',').expect("plays,high");
                        (s, Some(Memory { plays: plays.parse().unwrap(), high: high.parse().unwrap() }))
                    }
                };
                let loose = s.strip_prefix("loose:").and_then(|x| x.parse().ok()).expect("a player");
                Player::Net(Level { loose, search: false, memory, habits: None }, budget)
            }
        },
    }
}

fn round(seed: u64, rules: &Rules, who: [(Player, &FastNet); 2], whole: bool, times: &mut Vec<f64>) -> (bool, f64, u32) {
    let mut rng = Rng::new(seed);
    let mut g = Game::new(seed, rules.clone());
    if !whole {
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
    }
    let mut dice = Rng::new(seed ^ 0x5EED);
    loop {
        if g.phase == Phase::RoundOver && whole {
            g.next_round();
        }
        if !matches!(g.phase, Phase::Play | Phase::Return) {
            break;
        }
        let moves = g.legal_moves();
        let (player, net) = who[(g.current & 1) as usize];
        let i = match player {
            Player::Rule => guandan_engine::bot::rule_choose(&g, &moves),
            Player::Random => dice.below(moves.len() as u64) as usize,
            Player::Net(l, budget) => {
                let t = now_ms();
                let i = choose(Some(net), &g, l, Effort { budget }, dice.next_u64());
                if l.search && moves.len() > 1 {
                    times.push(now_ms() - t);
                }
                i
            }
        };
        g.apply(&moves[i]).unwrap();
    }
    let r = g.last_result.as_ref().unwrap();
    (if whole { g.winner == 0 } else { r.win_team == 0 }, g.round_reward(0) as f64, g.round_no)
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let net = guandan_engine::net::load(std::fs::read(&a[0]).unwrap()).unwrap();
    let deals: usize = a.get(3).map_or(2000, |s| s.parse().unwrap());
    let budget: f64 = a.get(4).map_or(f64::INFINITY, |s| s.parse().unwrap());
    let other = std::env::var("OTHER").ok().map(|f| guandan_engine::net::load(std::fs::read(f).unwrap()).unwrap());
    let (x, y) = ((player(&a[1], budget), &net), (player(&a[2], budget), other.as_ref().unwrap_or(&net)));
    let seed: u64 = a.get(5).map_or(1, |s| s.parse().unwrap());
    let rules = std::env::var("RULES").map_or(Rules::default(), |s| Rules::from_bytes(&s.split(',').map(|x| x.parse().unwrap()).collect::<Vec<u8>>()).expect("rules"));
    let whole = std::env::var("MATCHES").is_ok();
    let next = AtomicUsize::new(0);
    let all = Mutex::new((Vec::new(), Vec::new()));
    let threads = std::env::var("THREADS").ok().and_then(|s| s.parse().ok()).unwrap_or(std::thread::available_parallelism().unwrap().get());
    let start = std::time::Instant::now();
    #[cfg(unix)]
    guandan_engine::clock::count_work();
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
                    let (w1, l1, n1) = round(d, &rules, [x, y], whole, &mut times);
                    let (w2, l2, n2) = round(d, &rules, [y, x], whole, &mut times);
                    mine.push(((w1 as u8 + !w2 as u8) as f64 / 2.0, (l1 - l2) / 2.0, [n1, n2]));
                }
                let mut all = all.lock().unwrap();
                all.0.extend(mine);
                all.1.extend(times);
            });
        }
    });
    let (results, mut times) = all.into_inner().unwrap();
    let stat = |f: &dyn Fn(&(f64, f64, [u32; 2])) -> f64| {
        let n = results.len() as f64;
        let m = results.iter().map(f).sum::<f64>() / n;
        let v = results.iter().map(|r| (f(r) - m).powi(2)).sum::<f64>() / (n - 1.0);
        (m, 1.96 * (v / n).sqrt())
    };
    let (w, we) = stat(&|r| r.0);
    let (l, le) = stat(&|r| r.1);
    if whole {
        let n: Vec<u32> = results.iter().flat_map(|r| r.2).collect();
        let extra = n.iter().filter(|&&n| rules.rounds > 0 && n > rules.rounds as u32).count();
        println!("{} against {}: {} matches, {:.0} s", a[1], a[2], n.len(), start.elapsed().as_secs_f64());
        println!("  matches won {:.2}% ± {:.2}   {:.1} rounds each, {:.1}% with an extra one", w * 100.0, we * 100.0, n.iter().sum::<u32>() as f64 / n.len() as f64, extra as f64 * 100.0 / n.len() as f64);
    } else {
        println!("{} against {}: {} deals, {} rounds, {:.0} s", a[1], a[2], results.len(), results.len() * 2, start.elapsed().as_secs_f64());
        println!("  rounds won {:.2}% ± {:.2} (95%: {:.2} to {:.2})   levels per round {:+.3} ± {:.3}", w * 100.0, we * 100.0, (w - we) * 100.0, (w + we) * 100.0, l, le);
    }
    if !times.is_empty() {
        times.sort_by(f64::total_cmp);
        let at = |p: f64| times[((times.len() - 1) as f64 * p) as usize];
        println!("  search, one thread: median {:.0} ms, mean {:.0}, 90% {:.0}, 99% {:.0}, longest {:.0}, {} decisions", at(0.5), times.iter().sum::<f64>() / times.len() as f64, at(0.9), at(0.99), at(1.0), times.len());
    }
}
