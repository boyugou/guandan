//! Makes the endgame problems, and measures how far the look-back at a round can be trusted.
//!
//!   cargo run --release --bin practice -- problems <network> [how many of each of three] [seed] [file] > more.json
//!     with a file: those in it stay, each at the same level of difficulty, and others are put between them
//!   cargo run --release --bin practice -- check <network> [deals] [level] [budget ms] [seed]
//!
//! `check`: a player of that level sits with three of the sixth. Every move of theirs that the look-back calls a mistake is
//! tried against what it recommends in the real deal, which the look-back has not seen: both are played on by four of the
//! sixth level. What was promised and what really came of it should be alike.

use guandan_engine::agent::{choose, Effort, LEVELS};
use guandan_engine::cards::*;
use guandan_engine::fastnet::FastNet;
use guandan_engine::game::*;
use guandan_engine::judge::{alike, judge};
use guandan_engine::moves::Move;
use guandan_engine::problem::{read, reply, values, write};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

const QUICK: Effort = Effort { budget: 0.0 };

fn deal(seed: u64) -> Game {
    let mut rng = Rng::new(seed);
    let mut g = Game::new(seed, Rules::default());
    let level = rng.below(12) as u8;
    g.set_levels([level; 2], rng.below(2) as i8);
    if rng.below(4) > 0 {
        let mut order = [0u8, 1, 2, 3];
        rng.shuffle(&mut order);
        g.prev_order = Some(order);
        g.banker = (order[0] & 1) as i8;
    }
    g.start_round();
    g
}
fn cards(g: &Game) -> u32 {
    g.hands.iter().map(hand_count).sum()
}
fn everybody(f: impl Fn() + Sync) {
    let n = std::env::var("THREADS").ok().and_then(|n| n.parse().ok()).unwrap_or(8);
    std::thread::scope(|s| (0..n).for_each(|_| drop(s.spawn(&f))));
}

/// What a problem is worth, how hard it is, its bytes.
struct Problem {
    goal: i8,
    hard: f32,
    bytes: Vec<u8>,
}

/// `known`: it has been chosen before.
fn problem(net: &FastNet, g: &Game, dice: &mut Rng, known: bool) -> Option<Problem> {
    let me = g.current;
    let mine = hand_count(&g.hands[me as usize]);
    if !g.finished.is_empty() || g.phase != Phase::Play || !(9..=21).contains(&cards(g)) || !(4..=9).contains(&mine) || g.hands.iter().any(|h| hand_count(h) > 9) {
        return None;
    }
    // as the page will have it
    let g = &read(&write(g))?;
    let all = values(g)?;
    let goal = all.iter().map(|x| x.1).max()?;
    let second = all.iter().filter(|x| x.1 < goal).map(|x| x.1).max()?;
    // it must be about the first place, or about both
    if all.len() < 5 || goal < 1 || !(second < 0 || goal == 3) {
        return None;
    }
    let best: Vec<&Move> = all.iter().filter(|x| x.1 == goal).map(|x| &x.0).collect();
    if best.iter().any(|m| !alike(m, best[0], g.level)) || best[0].cards.len() as u32 == mine {
        return None;
    }
    // who would go wrong
    let wrong = |m: &Move| !alike(m, best[0], g.level);
    let legal = g.legal_moves();
    let simple = wrong(&legal[guandan_engine::bot::rule_choose(g, &legal)]);
    let novice = wrong(&legal[choose(Some(net), g, LEVELS[1], QUICK, dice.next_u64())]);
    let strong = wrong(&legal[choose(Some(net), g, LEVELS[5], QUICK, dice.next_u64())]);
    // the way through: how often only some moves are right, and how few
    let (mut h, mut narrow, mut choices) = (g.clone(), 0.0, 0);
    while h.phase == Phase::Play {
        if h.current == me && h.legal_moves().len() > 1 {
            let v = values(&h)?;
            let right = v.iter().filter(|x| x.1 == goal).count();
            if right < v.len() {
                choices += 1;
                narrow += (v.len() as f32 / right as f32).log2();
            }
        }
        h.apply(&reply(&h)?).ok()?;
    }
    if choices < 2 || h.round_reward(team(me)) as i8 != goal {
        return None;
    }
    let hard = narrow + choices as f32 + [simple, novice, strong].iter().filter(|&&x| x).count() as f32 * 1.5 + cards(g) as f32 * 0.1;
    // one that nobody gets wrong is none
    (known || simple || novice || strong).then(|| Problem { goal, hard, bytes: write(g) })
}

/// The three lists of a file as it is printed below.
fn kept(net: &FastNet, file: &str) -> Vec<Vec<Problem>> {
    let text = std::fs::read_to_string(file).expect("the problems");
    let lists = text.split("]\n]").filter(|l| l.contains('"'));
    lists.map(|l| {
        l.split('"').skip(1).step_by(2).map(|hex| {
            let bytes: Vec<u8> = (0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap()).collect();
            problem(net, &read(&bytes).unwrap(), &mut Rng::new(1), true).expect("a problem")
        }).collect()
    }).collect()
}

fn problems(net: &FastNet, each: usize, seed: u64, file: Option<&String>) {
    let kept = file.map_or(vec![], |f| kept(net, f));
    let (next, found) = (AtomicU64::new(seed), Mutex::new(Vec::<Problem>::new()));
    everybody(|| loop {
        // many more than are wanted, so that each of the three kinds is clearly apart from the next
        if found.lock().unwrap().len() >= each * 5 {
            break;
        }
        let seed = next.fetch_add(1, Ordering::Relaxed);
        let (mut g, mut dice) = (deal(seed), Rng::new(seed ^ 0xBEEF));
        // some deals are played by weaker ones, whose endgames are untidier
        let level = [LEVELS[5], LEVELS[3], LEVELS[2]][seed as usize % 3];
        while matches!(g.phase, Phase::Play | Phase::Return) {
            if let Some(p) = problem(net, &g, &mut dice, false) {
                let mut all = found.lock().unwrap();
                all.push(p);
                eprint!("\r{} from {} deals ", all.len(), next.load(Ordering::Relaxed) - 1);
                break;
            }
            let m = g.legal_moves().swap_remove(choose(Some(net), &g, level, QUICK, dice.next_u64()));
            g.apply(&m).unwrap();
        }
    });
    let mut all = found.into_inner().unwrap();
    all.sort_by(|a, b| a.hard.total_cmp(&b.hard));
    let print = |lists: Vec<Vec<&Problem>>| {
        let lists: Vec<String> = lists.iter().map(|l| format!("[\n{}\n]", l.iter().map(|p| format!("[{},\"{}\"]", p.goal, p.bytes.iter().map(|b| format!("{b:02x}")).collect::<String>())).collect::<Vec<_>>().join(",\n"))).collect();
        println!("[{}]", lists.join(","));
    };
    eprintln!("\nhard from {} to {}", all[0].hard, all[all.len() - 1].hard);
    if !kept.is_empty() {
        let old: std::collections::HashSet<&[u8]> = kept.iter().flatten().map(|p| &p.bytes[..]).collect();
        all.retain(|p| !old.contains(&p.bytes[..]));
        let lists = kept.iter().map(|l| {
            let mut hard: Vec<f32> = l.iter().map(|p| p.hard).collect();
            hard.sort_by(f32::total_cmp);
            // a few that were measured otherwise this time do not make the level wider
            let (from, to) = (hard[hard.len() / 12], hard[hard.len() - 1 - hard.len() / 12]);
            let fit: Vec<&Problem> = all.iter().filter(|p| (from..=to).contains(&p.hard)).collect();
            let want = each.saturating_sub(l.len()).min(fit.len());
            eprintln!("hard from {from} to {to}: {} there, {} fit, {want} taken", l.len(), fit.len());
            let mut list: Vec<&Problem> = l.iter().chain((0..want).map(|i| fit[i * fit.len() / want])).collect();
            list.sort_by(|a, b| a.hard.total_cmp(&b.hard));
            list
        });
        return print(lists.collect());
    }
    // from the easiest fifth, the middle one, and the last but for what nobody finds
    let step = all.len() / 5 / each;
    print([0.02, 0.4, 0.78].iter().map(|from| (0..each).map(|i| &all[(all.len() as f32 * from) as usize + i * step]).collect()).collect());
}

fn check(net: &FastNet, deals: u64, level: usize, budget: f64, seed: u64) {
    let next = AtomicU64::new(0);
    // for each called mistake: promised, promised error, really
    let found = Mutex::new((Vec::<(f64, f64, f64)>::new(), 0u32, 0u32));
    let finish = |mut g: Game, m: &Move, me: u8| {
        g.apply(m).unwrap();
        while matches!(g.phase, Phase::Play | Phase::Return) {
            let m = g.legal_moves().swap_remove(choose(Some(net), &g, LEVELS[5], QUICK, 1));
            g.apply(&m).unwrap();
        }
        g.round_reward(team(me)) as f64
    };
    everybody(|| loop {
        let n = next.fetch_add(1, Ordering::Relaxed);
        if n >= deals {
            break;
        }
        let (mut g, mut dice) = (deal(seed + n), Rng::new(seed ^ (n << 20)));
        let me = (n & 3) as u8;
        while matches!(g.phase, Phase::Play | Phase::Return) {
            let l = if g.current == me { LEVELS[level - 1] } else { LEVELS[5] };
            let moves = g.legal_moves();
            let m = moves[choose(Some(net), &g, l, QUICK, dice.next_u64())].clone();
            if g.current == me && moves.len() > 1 {
                // the same steps as src/practice/review.ts, which then asks for more: half a level, and three standard errors
                let mut s = [0f64; 4];
                let mut best = None;
                let mut glance = false;
                for _ in 0..4 {
                    let j = judge(net, &g, &m, 0.12, budget / 4.0, dice.next_u64());
                    glance = j.gap > 0.12;
                    if !glance {
                        break;
                    }
                    s.iter_mut().zip(j.sums).for_each(|(a, b)| *a += b);
                    best = Some(j.best);
                }
                let mean = s[2] / s[0].max(1.0);
                let error = ((s[3] - s[2] * s[2] / s[0] + 0.25).max(0.0) / s[0] * s[1]).sqrt() / s[0];
                let sure = glance && s[0] >= 16.0 && mean >= 0.25 && mean > 2.0 * error;
                let real = sure.then(|| finish(g.clone(), &best.unwrap(), me) - finish(g.clone(), &m, me));
                let mut f = found.lock().unwrap();
                f.1 += 1;
                f.2 += glance as u32;
                if let Some(real) = real {
                    f.0.push((mean, error, real));
                }
            }
            g.apply(&m).unwrap();
        }
    });
    let (all, asked, glance) = found.into_inner().unwrap();
    println!("level {level}, {deals} deals: {asked} moves with a choice, {glance} looked at twice, {} called mistakes", all.len());
    let row = |name: String, v: Vec<&(f64, f64, f64)>| {
        let n = v.len() as f64;
        let mean = |f: &dyn Fn(&(f64, f64, f64)) -> f64| v.iter().map(|x| f(x)).sum::<f64>() / n;
        let real = mean(&|x| x.2);
        let error = (mean(&|x| (x.2 - real).powi(2)) / n).sqrt() * 1.96;
        println!("  {name}: {n:5}  on average {:+.3} (its error {:.3}), really {real:+.3} ± {error:.3}; better {:.0}%, worse {:.0}%", mean(&|x| x.0), mean(&|x| x.1), mean(&|x| (x.2 > 0.0) as u8 as f64) * 100.0, mean(&|x| (x.2 < 0.0) as u8 as f64) * 100.0);
    };
    for (from, to) in [(0.25, 0.5), (0.5, 1.0), (1.0, 9.0), (0.25, 9.0)] {
        row(format!("promised {from} to {to}"), all.iter().filter(|x| x.0 >= from && x.0 < to).collect());
    }
    // what the game tells: WORTH and SURE in src/practice/review.ts
    for (from, to) in [(0.5, 1.0), (1.0, 9.0), (0.5, 9.0)] {
        row(format!("as told, {from} to {to}"), all.iter().filter(|x| x.0 >= from && x.0 < to && x.0 > 3.0 * x.1).collect());
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let net = guandan_engine::net::load(std::fs::read(&args[1]).expect("the network")).expect("a network");
    let n = |i: usize, or: f64| args.get(i).map_or(or, |x| x.parse().expect("a number"));
    match args[0].as_str() {
        "problems" => problems(&net, n(2, 40.0) as usize, n(3, 1.0) as u64, args.get(4)),
        "check" => check(&net, n(2, 200.0) as u64, n(3, 3.0) as usize, n(4, 1600.0), n(5, 1.0) as u64),
        _ => panic!("problems or check"),
    }
}
