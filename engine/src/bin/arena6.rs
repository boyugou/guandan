//! Two players of six people against each other on the same deals, once in each of the two teams.
//!
//!   cargo run --release --bin arena6 -- <a> <b> [deals] [seed]
//!
//! A player is 1 to 3 for a level, with `@ms` for its time, `simple` for the simplest move, `random`, `plain` for the
//! hand-written one of four people, or `numbers:<file>` and `numbers:20=30,25=10` for other numbers, or
//! `deep:moves,within,deals,times,prior[@ms]`, with the network as a guide `netdeep:`, to try other numbers.
//! `net` is the network of four people with six squeezed into its four seats, which NET=<file> gives.
//! THREADS says how many deals are played at a time.
//! `matches <how many> [seed]`: whole matches by all rules, a robot of any level in each seat, to see that none goes wrong.
//! One deal is one round at a random level, mostly with tribute. The error is taken over deals, whose two rounds
//! belong together.

use guandan_engine::cards::Rng;
use guandan_engine::clock::now_ms;
use guandan_engine::fastnet::FastNet;
use guandan_engine::game::{GameOfSix, Phase, Rules};
use guandan_engine::six::{choose, Deep, Skill, Style, Numbers, CAREFUL, NAMES, NUMBERS, SKILLS};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

#[derive(Clone, Copy)]
enum Player {
    Simple,
    Random,
    Plain,
    Net,
    By(Skill, f64),
}

fn numbers_of(s: &str) -> Numbers {
    if let Ok(f) = std::fs::read_to_string(s) {
        return f.split_whitespace().map(|x| x.parse().expect("numbers")).collect::<Vec<f64>>().try_into().expect("as many as there are");
    }
    let mut x = NUMBERS;
    for one in s.split(',').filter(|s| !s.is_empty()) {
        let (i, v) = one.split_once('=').expect("which=what");
        x[i.parse::<usize>().unwrap()] = v.parse().unwrap();
    }
    x
}

fn player(s: &str) -> Player {
    let (s, budget) = s.split_once('@').map_or((s, f64::INFINITY), |(s, b)| (s, b.parse().expect("milliseconds")));
    let numbers = |s: &str| s.split(',').map(|x| x.parse().expect("numbers")).collect::<Vec<f64>>();
    match s {
        "simple" => Player::Simple,
        "random" => Player::Random,
        "plain" => Player::Plain,
        "net" => Player::Net,
        _ => {
            // all numbers from a file, or some of the usual ones changed: numbers:20=30,25=10
            if let Some(v) = s.strip_prefix("numbers:") {
                return Player::By(Skill { style: Style { numbers: numbers_of(v), ..CAREFUL }, net: false, mix: 0.0, deep: None }, budget);
            }
            // the network with the rules beside it: mix:0.3[:numbers]
            if let Some(v) = s.strip_prefix("mix:") {
                let (mix, x) = v.split_once(':').unwrap_or((v, ""));
                return Player::By(Skill { style: Style { numbers: numbers_of(x), ..CAREFUL }, net: true, mix: mix.parse().unwrap(), deep: None }, budget);
            }
            let guided = s.strip_prefix("netdeep:");
            if let Some(v) = guided.or(s.strip_prefix("deep:")).map(numbers) {
                return Player::By(Skill { style: CAREFUL, net: guided.is_some(), mix: 0.0, deep: Some(Deep { moves: v[0] as usize, within: v[1], deals: v[2] as usize, times: v[3] as usize, prior: v[4] }) }, budget);
            }
            Player::By(SKILLS[s.parse::<usize>().expect("a player") - 1], budget)
        }
    }
}

fn round(seed: u64, who: [Player; 2], net: Option<&FastNet>, times: &mut [Vec<f64>; 2]) -> (bool, f64, f64) {
    let mut rng = Rng::new(seed);
    let mut g = GameOfSix::new(seed, Rules::default());
    let level = rng.below(13) as u8;
    g.set_levels([level, level], rng.below(2) as i8);
    if rng.below(4) > 0 {
        let mut order = [0u8, 1, 2, 3, 4, 5];
        rng.shuffle(&mut order);
        g.prev_order = Some(order);
        g.banker = (order[0] & 1) as i8;
    }
    g.start_round();
    let mut dice = Rng::new(seed ^ 0x5EED);
    while matches!(g.phase, Phase::Play | Phase::Return) {
        let moves = g.legal_moves();
        let side = (g.current & 1) as usize;
        let t = now_ms();
        let i = match who[side] {
            Player::Simple => 0,
            Player::Random => dice.below(moves.len() as u64) as usize,
            Player::Plain => guandan_engine::bot::rule_choose(&g, &moves),
            Player::Net => choose(net, &g, &Skill { style: CAREFUL, net: true, mix: 0.0, deep: None }, 0.0, 0),
            Player::By(skill, budget) => choose(net, &g, &skill, budget, dice.next_u64()),
        };
        if moves.len() > 1 {
            times[side].push(now_ms() - t);
        }
        g.apply(&moves[i]).unwrap();
    }
    let r = g.last_result.as_ref().unwrap();
    let points = r.order.iter().zip([5.0, 4.0, 3.0, 3.0, 1.0, 0.0]).map(|(p, n)| if p % 2 == 0 { n } else { -n }).sum();
    (r.win_team == 0, r.gain as f64 * if r.win_team == 0 { 1.0 } else { -1.0 }, points)
}

/// Whole matches of six robots, each of any level, by all kinds of rules. Whatever goes wrong ends the program.
fn matches(many: u64, seed: u64, threads: usize) {
    let net = std::env::var("NET").ok().map(|f| guandan_engine::net::load(std::fs::read(f).unwrap()).unwrap());
    let (at, sums) = (AtomicUsize::new(0), Mutex::new([0u64; 4]));
    std::thread::scope(|s| {
        for _ in 0..threads {
            s.spawn(|| loop {
                let n = at.fetch_add(1, Ordering::Relaxed) as u64;
                if n >= many {
                    return;
                }
                let mut dice = Rng::new((seed + n).wrapping_mul(0x9E37_79B9_7F4A_7C15));
                let rules = Rules { people: 6, rounds: [0, 4, 8][dice.below(3) as usize], bunched: dice.below(2) > 0, tribute: dice.below(4) > 0, ..Rules::default() };
                let who: [&Skill; 6] = std::array::from_fn(|_| &SKILLS[dice.below(3) as usize]);
                let mut g = GameOfSix::new(seed + n, rules);
                let (mut moves, mut rounds, mut passes) = (0u64, 0, 0);
                while g.phase != Phase::MatchOver {
                    if g.phase == Phase::RoundOver {
                        rounds += 1;
                        assert!(rounds < 2000, "a match without an end: {n}");
                        g.next_round();
                        continue;
                    }
                    let all = g.legal_moves();
                    let m = &all[choose(net.as_ref(), &g, who[g.current as usize], 1.0, dice.next_u64())];
                    passes = if m.is_pass() { passes + 1 } else { 0 };
                    assert!(passes < 6, "nobody plays: {n}");
                    g.apply(m).unwrap();
                    moves += 1;
                }
                let mut s = sums.lock().unwrap();
                *s = [s[0] + 1, s[1] + rounds + 1, s[2] + moves, s[3].max(rounds + 1)];
            });
        }
    });
    let [n, rounds, moves, longest] = sums.into_inner().unwrap();
    println!("{n} matches, {rounds} rounds, {moves} moves, the longest match {longest} rounds: nothing went wrong");
}

/// Changes a few numbers at a time and keeps what wins on new deals: `tune <file> <minutes>`. The file is read if it is
/// there, and written whenever something is better.
fn tune(file: &str, minutes: f64, threads: usize) {
    let mut now = if std::path::Path::new(file).exists() { numbers_of(file) } else { NUMBERS };
    let start = std::time::Instant::now();
    let mut dice = Rng::new(start.elapsed().as_nanos() as u64 ^ std::process::id() as u64);
    let style = |numbers| Player::By(Skill { style: Style { numbers, ..CAREFUL }, net: false, mix: 0.0, deep: None }, 0.0);
    let (mut seed, mut tried, mut kept, mut step) = (1_000_000u64 + dice.below(1 << 40), 0, 0, 0.35);
    while start.elapsed().as_secs_f64() < minutes * 60.0 {
        let mut new = now;
        for _ in 0..1 + dice.below(3) {
            let i = dice.below(NUMBERS.len() as u64) as usize;
            let size = now[i].abs().max(if [21, 28, 31].contains(&i) { 0.5 } else if NAMES[i].ends_with("low") { 2.0 } else { 20.0 });
            new[i] += (dice.uniform() + dice.uniform() + dice.uniform() - 1.5) * size * step;
        }
        let (mut sum, mut square, mut n) = (0.0, 0.0, 0.0);
        // hopeless ones are given up early
        for deals in [300, 700, 2000, 5000] {
            let at = AtomicUsize::new(0);
            let all = Mutex::new(vec![]);
            std::thread::scope(|s| {
                for _ in 0..threads {
                    s.spawn(|| {
                        let (mut mine, mut times) = (vec![], [vec![], vec![]]);
                        while at.fetch_add(1, Ordering::Relaxed) < deals {
                            let d = seed.wrapping_add(at.load(Ordering::Relaxed) as u64).wrapping_mul(0x9E37_79B9_7F4A_7C15);
                            let (_, l1, _) = round(d, [style(new), style(now)], None, &mut times);
                            let (_, l2, _) = round(d, [style(now), style(new)], None, &mut times);
                            mine.push((l1 - l2) / 2.0);
                        }
                        all.lock().unwrap().extend(mine);
                    });
                }
            });
            seed += 1 << 20;
            for v in all.into_inner().unwrap() {
                let v: f64 = v;
                (sum, square, n) = (sum + v, square + v * v, n + 1.0);
            }
            let error = ((square / n - (sum / n as f64).powi(2)) / n).sqrt();
            if sum / n < if deals < 2000 { 0.3 } else { 1.5 } * error {
                break;
            }
            if deals == 5000 {
                now = new;
                kept += 1;
                std::fs::write(file, now.iter().map(|v| format!("{v:.3}")).collect::<Vec<_>>().join(" ")).unwrap();
                println!("{:.0} s, {tried} tried, {kept} kept: {:+.3} ± {:.3}", start.elapsed().as_secs_f64(), sum / n, 1.96 * error);
            }
        }
        tried += 1;
        step = 0.15 + 0.45 * dice.uniform();
    }
    for (name, v) in NAMES.iter().zip(now) {
        println!("{name} {v:.1}");
    }
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let threads = std::env::var("THREADS").ok().and_then(|s| s.parse().ok()).unwrap_or(4);
    if a[0] == "matches" {
        return matches(a[1].parse().unwrap(), a.get(2).map_or(1, |s| s.parse().unwrap()), threads);
    }
    if a[0] == "tune" {
        return tune(&a[1], a[2].parse().unwrap(), threads);
    }
    let (x, y) = (player(&a[0]), player(&a[1]));
    let deals: usize = a.get(2).map_or(2000, |s| s.parse().unwrap());
    let seed: u64 = a.get(3).map_or(1, |s| s.parse().unwrap());
    let net = std::env::var("NET").ok().map(|f| guandan_engine::net::load(std::fs::read(f).unwrap()).unwrap());
    let next = AtomicUsize::new(0);
    let all = Mutex::new((Vec::new(), [vec![], vec![]]));
    let threads = std::env::var("THREADS").ok().and_then(|s| s.parse().ok()).unwrap_or(std::thread::available_parallelism().unwrap().get());
    let start = std::time::Instant::now();
    #[cfg(unix)]
    guandan_engine::clock::count_work();
    std::thread::scope(|s| {
        for _ in 0..threads {
            s.spawn(|| {
                let (mut mine, mut times) = (vec![], [vec![], vec![]]);
                loop {
                    let i = next.fetch_add(1, Ordering::Relaxed);
                    if i >= deals {
                        break;
                    }
                    let d = seed * 10_000_000 + i as u64;
                    let (w1, l1, p1) = round(d, [x, y], net.as_ref(), &mut times);
                    times.swap(0, 1);
                    let (w2, l2, p2) = round(d, [y, x], net.as_ref(), &mut times);
                    times.swap(0, 1);
                    mine.push([(w1 as u8 + !w2 as u8) as f64 / 2.0, (l1 - l2) / 2.0, (p1 - p2) / 2.0]);
                }
                let mut all = all.lock().unwrap();
                all.0.extend(mine);
                for (to, t) in all.1.iter_mut().zip(times) {
                    to.extend(t);
                }
            });
        }
    });
    let (results, times) = all.into_inner().unwrap();
    let stat = |k: usize| {
        let n = results.len() as f64;
        let m = results.iter().map(|r| r[k]).sum::<f64>() / n;
        let v = results.iter().map(|r| (r[k] - m).powi(2)).sum::<f64>() / (n - 1.0);
        (m, 1.96 * (v / n).sqrt())
    };
    let ([w, l, p], secs) = ([0, 1, 2].map(stat), start.elapsed().as_secs_f64());
    println!("{} against {}: {} deals twice, {secs:.0} s", a[0], a[1], results.len());
    println!("  first {:.2}% ± {:.2}   levels per round {:+.3} ± {:.3}   points {:+.2} ± {:.2}", w.0 * 100.0, w.1 * 100.0, l.0, l.1, p.0, p.1);
    for (name, mut t) in a.iter().zip(times) {
        t.sort_by(f64::total_cmp);
        let at = |p: f64| t[((t.len() - 1) as f64 * p) as usize];
        println!("  {name}: ms for a decision, median {:.2}, mean {:.2}, 99% {:.1}, longest {:.1}", at(0.5), t.iter().sum::<f64>() / t.len() as f64, at(0.99), at(1.0));
    }
}
