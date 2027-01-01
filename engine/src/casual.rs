//! Somebody who plays now and then. No network and no counting of cards: they sort their hand, get rid of what is low,
//! beat what they can beat cheaply, and make the mistakes people make. They miss combinations, lose patience with
//! their bombs, and do not always look at how many cards the others have left.

use crate::arrange::arrange;
use crate::bot::rule_choose;
use crate::cards::*;
use crate::game::{team, Game, Phase};
use crate::moves::*;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Habits {
    /// How often a kind of combination that is harder to see is not seen.
    pub miss: f64,
    /// How often a bomb goes where there is no need for it.
    pub hasty: f64,
    /// How often they look at who is about to go out.
    pub watch: f64,
    /// How far they are off when they weigh two moves, in ranks.
    pub vague: f64,
    /// How often they take the trick from their partner for no reason.
    pub greedy: f64,
}

/// How high a move is, as the rank of its highest card: 0 for a 2, 12 for the level, 13 and 14 for the jokers.
fn height(m: &Move) -> f64 {
    match m.kind {
        Kind::Straight => m.key as f64 + 3.0,
        Kind::Tube => m.key as f64 + 1.0,
        Kind::Plate => m.key as f64,
        _ => m.key as f64,
    }
}

/// What a move does to the sorted hand: how many groups it tears, and whether a bomb is among them.
fn torn(m: &Move, groups: &[(Hand, bool)]) -> (u32, bool) {
    let mut need = hand_from_cards(&m.cards);
    for (g, _) in groups {
        if (0..54).all(|c| g[c] <= need[c]) {
            (0..54).for_each(|c| need[c] -= g[c]);
        }
    }
    let (mut n, mut bomb) = (0, false);
    for (g, b) in groups {
        let mut touched = false;
        for c in 0..54 {
            let t = g[c].min(need[c]);
            need[c] -= t;
            touched |= t > 0;
        }
        n += touched as u32;
        bomb |= touched && *b;
    }
    (n, bomb)
}

/// The index of the chosen one of `moves`, which are all that are legal.
pub fn casual_choose(g: &Game, moves: &[Move], h: &Habits, rng: &mut Rng) -> usize {
    if moves.len() < 2 {
        return 0;
    }
    if g.phase == Phase::Return {
        return rule_choose(g, moves);
    }
    let me = g.current;
    let hand = &g.hands[me as usize];
    let total = hand_count(hand) as usize;
    if let Some(i) = moves.iter().position(|m| m.cards.len() == total) {
        return i;
    }
    let mut often = |p: f64| rng.uniform() < p;
    // what is looked at this time
    let unseen = |k: Kind| matches!(k, Kind::Straight | Kind::Tube | Kind::Plate | Kind::StraightFlush);
    let missed: Vec<bool> = (0..NUM_KINDS as u8).map(|k| Kind::from_u8(k).is_some_and(unseen) && often(h.miss)).collect();
    let (watches, hasty, greedy) = (often(h.watch), often(h.hasty), often(h.greedy));
    let left = |p: u8| if watches { g.reported(p).filter(|&n| n > 0) } else { None };
    let others = [(me + 1) % 4, (me + 3) % 4];
    let danger = others.iter().filter_map(|&p| left(p)).min();

    let wild = wild_type(g.level);
    let groups: Vec<(Hand, bool)> = arrange(hand, g.level).iter().map(|m| (hand_from_cards(&m.cards), m.is_bomb())).collect();
    let leading = g.is_leading();
    // The lower the better, in ranks.
    let mut weigh = |m: &Move| {
        let (tears, bomb) = torn(m, &groups);
        let wilds = m.cards.iter().filter(|&&c| c == wild).count() as f64;
        let mut w = height(m) + 3.5 * tears as f64 + 7.0 * wilds + if bomb { 14.0 } else { 0.0 };
        if leading {
            w -= 1.1 * m.cards.len() as f64;
            // a single card is not led to somebody who has one left
            if danger == Some(m.cards.len() as u8) {
                w += 12.0 - 2.0 * height(m).min(12.0);
            }
        }
        w + (rng.uniform() - 0.5) * 2.0 * h.vague
    };
    let mut plain: Vec<(f64, usize)> =
        (0..moves.len()).filter(|&i| !moves[i].is_pass() && !moves[i].is_bomb() && !missed[moves[i].kind as usize]).map(|i| (weigh(&moves[i]), i)).collect();
    plain.sort_by(|a, b| a.0.total_cmp(&b.0));
    let bomb = (0..moves.len())
        .filter(|&i| moves[i].is_bomb() && !missed[moves[i].kind as usize])
        .min_by_key(|&i| (torn(&moves[i], &groups).0, moves[i].power()));
    if leading {
        // never nothing: whoever leads has to play
        return plain.first().map(|p| p.1).or(bomb).unwrap_or(0);
    }
    let on = g.last_move.as_ref();
    let low = on.map_or(0.0, height);
    if team(g.last_player) == team(me) {
        // a low card of the partner may be topped by a card that is not high either
        let limit = if greedy { 12.0 } else if low < 7.0 && danger.is_none() { 10.0 } else { return 0 };
        return plain.first().filter(|p| p.0 < limit).map_or(0, |p| p.1);
    }
    // what is worth it: more when somebody is about to go out
    let limit = if danger.is_some() { 24.0 } else { 15.5 };
    if let Some(p) = plain.first().filter(|p| p.0 < limit) {
        return p.1;
    }
    let big = on.is_some_and(|m| m.is_bomb() || m.cards.len() >= 5 || m.key >= 12);
    if danger.is_some() || hasty || (big && total <= 14) {
        return bomb.unwrap_or(0);
    }
    0
}
