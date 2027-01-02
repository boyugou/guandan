//! What the page calls. Numbers go in as they are, cards and games as bytes in a buffer, answers come back as JSON or
//! bytes in the same one. The other half is src/engine/engine.ts.

use crate::agent::*;
use crate::arrange::{arrange_for, TASTES};
use crate::cards::*;
use crate::fastnet::FastNet;
use crate::game::*;
use crate::moves::*;
use std::fmt::Write;
use std::sync::Mutex;

struct Desk {
    buffer: Vec<u8>,
    games: Vec<Option<Match>>,
    net: Option<FastNet>,
}

enum Match {
    Four(Game),
    Six(GameOfSix),
}
/// The same for a match of four and one of six.
macro_rules! both {
    ($m:expr, $g:ident => $do:expr) => {
        match $m {
            Match::Four($g) => $do,
            Match::Six($g) => $do,
        }
    };
}
static DESK: Mutex<Desk> = Mutex::new(Desk { buffer: vec![], games: vec![], net: None });

fn desk() -> std::sync::MutexGuard<'static, Desk> {
    DESK.lock().unwrap_or_else(|e| e.into_inner())
}

/// Room for `n` bytes, and where it is.
#[no_mangle]
pub extern "C" fn gd_room(n: usize) -> *mut u8 {
    let mut d = desk();
    d.buffer = vec![0; n];
    d.buffer.as_mut_ptr()
}
#[no_mangle]
pub extern "C" fn gd_answer() -> *const u8 {
    desk().buffer.as_ptr()
}

impl Desk {
    fn say(&mut self, bytes: Vec<u8>) -> usize {
        self.buffer = bytes;
        self.buffer.len()
    }
    fn keep(&mut self, g: Match) -> usize {
        let at = self.games.iter().position(Option::is_none).unwrap_or(self.games.len());
        if at == self.games.len() {
            self.games.push(None);
        }
        self.games[at] = Some(g);
        at
    }
    /// Practising is for four people.
    fn four(&mut self, id: usize) -> Option<&mut Game> {
        match self.game(id) {
            Some(Match::Four(g)) => Some(g),
            _ => None,
        }
    }
    fn game(&mut self, id: usize) -> Option<&mut Match> {
        self.games.get_mut(id)?.as_mut()
    }
}

fn list<T>(items: impl IntoIterator<Item = T>, f: impl Fn(T) -> String) -> String {
    format!("[{}]", items.into_iter().map(f).collect::<Vec<_>>().join(","))
}
fn cards(c: &[u8]) -> String {
    list(c, |c| c.to_string())
}
fn mv(m: &Move) -> String {
    format!(r#"{{"kind":{},"key":{},"cards":{}}}"#, m.kind as u8, m.key, cards(&m.cards))
}
fn moves(m: &[Move]) -> String {
    list(m, mv)
}

/// The game as one seat may see it. Nothing else ever leaves the device that deals.
pub fn view<const N: usize>(g: &Table<N>, me: u8) -> String {
    let mut s = String::with_capacity(4096);
    let over = matches!(g.phase, Phase::RoundOver | Phase::MatchOver);
    let _ = write!(
        s,
        r#"{{"me":{me},"rules":{},"levels":{},"fails":{},"banker":{},"level":{},"round":{},"phase":{},"current":{},"hand":{},"left":{},"finished":{},"last":{},"lastPlayer":{},"anti":{},"relay":{},"winner":{}"#,
        cards(&g.rules.to_bytes()),
        cards(&g.team_level),
        cards(&g.a_fail),
        g.banker,
        g.level,
        g.round_no,
        g.phase as u8,
        g.current,
        cards(&hand_to_vec(&g.hands[me as usize])),
        // one's own cards one can count
        list(0..N as u8, |p| if p == me { Some(hand_count(&g.hands[p as usize]) as u8) } else { g.reported(p) }.map_or("null".into(), |n| n.to_string())),
        cards(&g.finished),
        g.last_move.as_ref().map_or("null".into(), mv),
        g.last_player,
        g.anti_tribute,
        g.jiefeng,
        g.winner,
    );
    let _ = write!(s, r#","log":{}"#, list(&g.history, |(p, m)| format!(r#"{{"p":{p},"m":{}}}"#, mv(m))));
    let _ = write!(s, r#","leads":{}"#, list(&g.leads, |l| l.to_string()));
    let _ = write!(
        s,
        r#","tribute":{}"#,
        list(&g.tribute, |t| format!(r#"{{"from":{},"to":{},"card":{},"back":{}}}"#, t.from, t.to, t.card, t.is_return))
    );
    // what is still out, for whoever wants to be helped with counting: everybody can work it out
    let seen = |t: usize| g.hands[me as usize][t] + g.played.iter().map(|h| h[t]).sum::<u8>();
    let out: [u8; 54] = std::array::from_fn(|t| Table::<N>::DECKS.saturating_sub(seen(t)));
    let _ = write!(s, r#","out":{}"#, list(0..15usize, |r| if r < 13 { (0..4).map(|k| out[r * 4 + k]).sum::<u8>() } else { out[39 + r] }.to_string()));
    if g.current == me && !over {
        let all = g.legal_moves();
        let _ = write!(s, r#","can":{}"#, all.iter().any(|m| !m.is_pass()));
        if g.phase == Phase::Return {
            let _ = write!(s, r#","give":{}"#, list(&all, |m| m.cards[0].to_string()));
        }
    }
    if let Some(r) = g.last_result.as_ref().filter(|_| over) {
        let _ = write!(
            s,
            r#","result":{{"order":{},"team":{},"gain":{},"over":{},"passed":{},"reset":{},"before":{},"after":{}}},"rest":{}"#,
            cards(&r.order),
            r.win_team,
            r.gain,
            r.match_over,
            r.passed,
            r.a_reset,
            cards(&r.levels_before),
            cards(&r.levels_after),
            list(&g.hands, |h| cards(&hand_to_vec(h))),
        );
    }
    s.push('}');
    s
}

const NONE: usize = usize::MAX;

/// The bytes of the rules in the buffer. Returns the number of the game.
#[no_mangle]
pub extern "C" fn gd_open(low: u32, high: u32) -> usize {
    let mut d = desk();
    let Some(rules) = Rules::from_bytes(&d.buffer) else { return NONE };
    let seed = (high as u64) << 32 | low as u64;
    d.keep(if rules.people == 6 { Match::Six(Table::new(seed, rules)) } else { Match::Four(Table::new(seed, rules)) })
}
/// The same from given levels, 0 for the 2 to 12 for the ace, with one of the teams as the banker.
#[no_mangle]
pub extern "C" fn gd_open_at(low: u32, high: u32, level_0: u8, level_1: u8, banker: u8) -> usize {
    let mut d = desk();
    let Some(rules) = Rules::from_bytes(&d.buffer).filter(|_| level_0 < 13 && level_1 < 13 && banker < 2) else { return NONE };
    let (seed, levels) = ((high as u64) << 32 | low as u64, [level_0, level_1]);
    d.keep(if rules.people == 6 { Match::Six(Table::starting_at(seed, rules, levels, banker)) } else { Match::Four(Table::starting_at(seed, rules, levels, banker)) })
}
/// The bytes of other rules in the buffer. 1 if they hold from now on: see `Table::change`.
#[no_mangle]
pub extern "C" fn gd_change(id: usize) -> u32 {
    let mut d = desk();
    let rules = Rules::from_bytes(&d.buffer);
    match (rules, d.game(id)) {
        (Some(rules), Some(m)) => both!(m, g => g.change(rules)) as u32,
        _ => 0,
    }
}
#[no_mangle]
pub extern "C" fn gd_load() -> usize {
    let mut d = desk();
    match Game::load(&d.buffer).map(Match::Four).or_else(|| GameOfSix::load(&d.buffer).map(Match::Six)) {
        Some(g) => d.keep(g),
        None => NONE,
    }
}
#[no_mangle]
pub extern "C" fn gd_close(id: usize) {
    if let Some(g) = desk().games.get_mut(id) {
        *g = None;
    }
}
#[no_mangle]
pub extern "C" fn gd_save(id: usize) -> usize {
    let mut d = desk();
    let b = d.game(id).map_or(vec![], |m| both!(m, g => g.save()));
    d.say(b)
}
/// For another device that is to deal on: only between two rounds, when all hands lie open, and without what the next
/// deals come from. Nothing during a round.
#[no_mangle]
pub extern "C" fn gd_save_open(id: usize) -> usize {
    let mut d = desk();
    let b = d.game(id).map_or(vec![], |m| both!(m, g => if matches!(g.phase, Phase::RoundOver | Phase::MatchOver) {
        let mut g = g.clone();
        g.rng = Rng::new(0);
        g.save()
    } else { vec![] }));
    d.say(b)
}
/// The next deals come from this seed.
#[no_mangle]
pub extern "C" fn gd_reseed(id: usize, low: u32, high: u32) {
    if let Some(m) = desk().game(id) {
        both!(m, g => g.rng = Rng::new((high as u64) << 32 | low as u64))
    }
}
/// The same, with the hands of the others dealt anew: for the players, who must not know them.
#[no_mangle]
pub extern "C" fn gd_save_blind(id: usize, seed: u32) -> usize {
    let mut d = desk();
    let b = match d.game(id) {
        Some(Match::Four(g)) => blind(g, &mut Rng::new(seed as u64)).save(),
        Some(Match::Six(g)) => crate::six::deal_anew(g, g.current, &mut Rng::new(seed as u64)).save(),
        None => vec![],
    };
    d.say(b)
}
#[no_mangle]
pub extern "C" fn gd_look(id: usize, seat: u8) -> usize {
    let mut d = desk();
    let b = d.game(id).map_or(vec![], |m| both!(m, g => if (seat as usize) < g.hands.len() { view(g, seat).into_bytes() } else { vec![] }));
    d.say(b)
}
#[no_mangle]
pub extern "C" fn gd_next(id: usize) {
    if let Some(m) = desk().game(id) {
        both!(m, g => g.next_round());
    }
}
fn after<const N: usize>(rules: Rules, (levels, fails, banker, round): ([u8; 2], [u8; 2], i8, u32)) -> String {
    let mut g = Table::<N>::new(0, rules);
    g.team_level = levels;
    g.a_fail = fails;
    g.banker = banker;
    g.level = if banker < 0 { 0 } else { levels[banker as usize] };
    g.round_no = round;
    let one = |g: &Table<N>| {
        let r = g.last_result.as_ref().unwrap();
        format!(r#"{{"levels":[{},{}],"fails":[{},{}],"winner":{},"passed":{},"reset":{}}}"#, r.levels_after[0], r.levels_after[1], g.a_fail[0], g.a_fail[1], g.winner, r.passed, r.a_reset)
    };
    list(&g.ahead(), |t| list(t, one))
}
/// What the end of a round would bring, for anybody who sees the score; the rules are in the buffer.
#[no_mangle]
pub extern "C" fn gd_ahead(level_0: u8, level_1: u8, fails_0: u8, fails_1: u8, banker: i32, round: u32) -> usize {
    let mut d = desk();
    let rules = Rules::from_bytes(&d.buffer);
    let fine = level_0 < 13 && level_1 < 13 && fails_0 < 100 && fails_1 < 100 && (-1..2).contains(&banker);
    let b = match rules {
        Some(rules) if fine => {
            let state = ([level_0, level_1], [fails_0, fails_1], banker as i8, round);
            if rules.people == 6 { after::<6>(rules, state) } else { after::<4>(rules, state) }
        }
        _ => "[]".into(),
    };
    d.say(b.into_bytes())
}
#[no_mangle]
pub extern "C" fn gd_legal(id: usize) -> usize {
    let mut d = desk();
    let b = d.game(id).map_or(vec![], |m| moves(&both!(m, g => g.legal_moves())).into_bytes());
    d.say(b)
}
fn sound(cards: &[u8], limit: usize, decks: u8) -> bool {
    let mut n = [0u8; 54];
    cards.len() <= limit
        && cards.iter().all(|&c| {
            c < 54 && {
                n[c as usize] += 1;
                n[c as usize] <= decks
            }
        })
}
fn decks(people: u32) -> u8 {
    if people == 6 { 3 } else { 2 }
}
/// What somebody played, as far as it matters for what beats it. None for whoever leads.
fn before(kind: u8, key: u8, count: usize) -> Option<Move> {
    Kind::from_u8(kind).filter(|_| count > 0 && count <= 15).map(|kind| Move { kind, key, cards: vec![0; count] })
}

/// The cards are in the buffer. 1 if `seat` was to move and the move was legal and has been made.
#[no_mangle]
pub extern "C" fn gd_play(id: usize, seat: u8, kind: u8, key: u8) -> u32 {
    let mut d = desk();
    let c = std::mem::take(&mut d.buffer);
    let (Some(kind), Some(m)) = (Kind::from_u8(kind), d.game(id)) else { return 0 };
    both!(m, g => {
        if g.current != seat || !sound(&c, 27, decks(g.rules.people as u32)) || (kind == Kind::Pass) != c.is_empty() {
            return 0;
        }
        g.apply(&Move::new(kind, key, c)).is_ok() as u32
    })
}

/// What the cards in the buffer can be played as on top of `kind`, `key`, `count`, which is 0 for whoever leads. `people`: 4 or 6.
#[no_mangle]
pub extern "C" fn gd_read(level: u8, kind: u8, key: u8, count: usize, people: u32) -> usize {
    let mut d = desk();
    let c = std::mem::take(&mut d.buffer);
    let b = if level < 13 && sound(&c, 27, decks(people)) {
        let prev = before(kind, key, count);
        let m: Vec<Move> = classify_for(&c, level, decks(people)).into_iter().filter(|m| prev.as_ref().map_or(true, |p| m.beats(p))).collect();
        moves(&m).into_bytes()
    } else {
        b"[]".to_vec()
    };
    d.say(b)
}
/// Everything that the hand in the buffer can play on top of something, or lead if `count` is 0.
#[no_mangle]
pub extern "C" fn gd_answers(level: u8, kind: u8, key: u8, count: usize, people: u32) -> usize {
    let mut d = desk();
    let c = std::mem::take(&mut d.buffer);
    let prev = before(kind, key, count);
    let b = if level < 13 && sound(&c, 27, decks(people)) && (prev.is_some() || count == 0) {
        let all = legal_moves_for(&hand_from_cards(&c), level, prev.as_ref(), decks(people));
        moves(&all[prev.is_some() as usize..]).into_bytes()
    } else {
        b"[]".to_vec()
    };
    d.say(b)
}
#[no_mangle]
pub extern "C" fn gd_sort(level: u8, taste: u32, people: u32) -> usize {
    let mut d = desk();
    let c = std::mem::take(&mut d.buffer);
    // The recipient holds one extra card until they return tribute.
    let b = if level < 13 && sound(&c, 28, decks(people)) { moves(&arrange_for(&hand_from_cards(&c), level, TASTES[taste as usize % TASTES.len()], decks(people))) } else { "[]".into() };
    d.say(b.into_bytes())
}

// ---- the players ----

/// The network is in the buffer. 1 if it is one.
#[no_mangle]
pub extern "C" fn gd_learn() -> u32 {
    let mut d = desk();
    let b = std::mem::take(&mut d.buffer);
    d.net = crate::net::load(b).ok();
    d.net.is_some() as u32
}
/// The move a player of `level` (1 to 7) makes, as JSON. With six people there are three: see `six::skill`.
#[no_mangle]
pub extern "C" fn gd_think(id: usize, level: usize, budget: f64, seed: u32) -> usize {
    let mut d = desk();
    let d = &mut *d;
    let Some(Some(m)) = d.games.get(id) else { return 0 };
    let all = both!(m, g => g.legal_moves());
    if all.is_empty() {
        return 0;
    }
    let i = match m {
        Match::Four(g) => choose(d.net.as_ref(), g, LEVELS[level.clamp(1, LEVELS.len()) - 1], Effort { budget }, seed as u64),
        Match::Six(g) => crate::six::choose(d.net.as_ref(), g, crate::six::skill(level), seed as u64),
    };
    let b = mv(&all[i]).into_bytes();
    d.say(b)
}
#[no_mangle]
pub extern "C" fn gd_hint(id: usize, seed: u32) -> usize {
    let mut d = desk();
    let d = &mut *d;
    let b = match d.games.get(id) {
        Some(Some(Match::Four(g))) => moves(&advise(d.net.as_ref(), g, seed as u64)).into_bytes(),
        Some(Some(Match::Six(g))) => moves(&crate::six::advise(d.net.as_ref(), g, seed as u64)).into_bytes(),
        _ => return 0,
    };
    d.say(b)
}

// ---- practice ----

/// Judges the move in the buffer, which the one to move may make. Without a budget only at a glance.
#[no_mangle]
pub extern "C" fn gd_judge(id: usize, kind: u8, key: u8, enough: f32, budget: f64, seed: u32) -> usize {
    let mut d = desk();
    let d = &mut *d;
    let c = std::mem::take(&mut d.buffer);
    let (Some(Some(Match::Four(g))), Some(net), Some(kind)) = (d.games.get(id), d.net.as_ref(), Kind::from_u8(kind)) else { return 0 };
    let m = Move::new(kind, key, c);
    if g.clone().apply(&m).is_err() {
        return 0;
    }
    let j = crate::judge::judge(net, g, &m, enough, budget, seed as u64);
    let b = format!(r#"{{"best":{},"gap":{},"sums":{}}}"#, mv(&j.best), j.gap, list(j.sums, |x| x.to_string()));
    d.say(b.into_bytes())
}
/// The position in the buffer as a game.
#[no_mangle]
pub extern "C" fn gd_pose() -> usize {
    let mut d = desk();
    match crate::problem::read(&d.buffer) {
        Some(g) => d.keep(Match::Four(g)),
        None => NONE,
    }
}
/// What each move comes to with all hands open and no mistakes.
#[no_mangle]
pub extern "C" fn gd_solve(id: usize) -> usize {
    let mut d = desk();
    let b = d.four(id).filter(|g| g.phase == Phase::Play).and_then(|g| crate::problem::values(g)).map_or("[]".into(), |v| list(&v, |(m, v)| format!(r#"{{"move":{},"value":{v}}}"#, mv(m))));
    d.say(b.into_bytes())
}
#[no_mangle]
pub extern "C" fn gd_reply(id: usize) -> usize {
    let mut d = desk();
    let Some(m) = d.four(id).filter(|g| g.phase == Phase::Play).and_then(|g| crate::problem::reply(g)) else { return 0 };
    d.say(mv(&m).into_bytes())
}
