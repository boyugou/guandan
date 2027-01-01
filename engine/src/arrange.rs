//! Sorts a hand into combinations, the way a player would hold it: few hands to play, bombs kept whole.

use crate::cards::*;
use crate::moves::*;

/// What is left of a hand after the large combinations are taken out, as ranks: how many single cards, pairs, triples.
fn rest(hand: &Hand, level: u8) -> Vec<Move> {
    let wild = wild_type(level) as usize;
    let mut wilds = hand[wild];
    let mut groups: Vec<(u8, Vec<u8>)> = vec![];
    for r in 0..15u8 {
        let types = if r < 13 { r * 4..r * 4 + 4 } else { 39 + r..40 + r };
        let cards: Vec<u8> = types.filter(|&t| t as usize != wild).flat_map(|t| vec![t; hand[t as usize] as usize]).collect();
        if !cards.is_empty() {
            groups.push((r, cards));
        }
    }
    groups.sort_by_key(|(r, _)| strength(*r, level));
    let mut out = vec![];
    // A wild card helps the three of a kind to a bomb, otherwise a low pair to a triple, otherwise a low single card.
    while wilds > 0 {
        let to = groups
            .iter_mut()
            .filter(|(r, c)| *r < 13 && c.len() != 4 + 6)
            .max_by_key(|(r, c)| (match c.len() { 3.. => 3, 2 => 2, _ => 1 }, std::cmp::Reverse(strength(*r, level))));
        match to {
            Some((_, c)) => c.push(wild as u8),
            None => {
                let n = wilds;
                out.push(Move::new(if n == 2 { Kind::Pair } else { Kind::Single }, 13, vec![wild as u8; n as usize]));
                break;
            }
        }
        wilds -= 1;
    }
    for (r, cards) in groups {
        let kind = match cards.len() {
            1 => Kind::Single,
            2 => Kind::Pair,
            3 => Kind::Triple,
            _ => Kind::Bomb,
        };
        out.push(Move::new(kind, strength(r, level), cards));
    }
    if hand[SJ as usize] == 2 && hand[BJ as usize] == 2 {
        out.retain(|m| m.key < 14);
        out.push(Move::new(Kind::JokerBomb, 0, vec![SJ, SJ, BJ, BJ]));
    }
    // Three of a kind takes the lowest pair with it, if that one is not worth keeping.
    for i in 0..out.len() {
        if out[i].kind != Kind::Triple {
            continue;
        }
        if let Some(j) = (0..out.len()).find(|&j| out[j].kind == Kind::Pair && out[j].key < 11) {
            let pair = std::mem::replace(&mut out[j], Move::pass());
            let mut cards = out[i].cards.clone();
            cards.extend(pair.cards);
            out[i] = Move::new(Kind::FullHouse, out[i].key, cards);
        }
    }
    out.retain(|m| !m.is_pass());
    out
}

/// How many turns a combination costs. Bombs earn turns back.
fn cost(m: &Move) -> i32 {
    let low = 12 - (m.key as i32).min(12);
    match m.kind {
        Kind::JokerBomb => -140,
        Kind::StraightFlush => -95,
        Kind::Bomb => match m.cards.len() {
            4 => -45,
            5 => -75,
            n => -100 - 12 * (n as i32 - 6),
        },
        Kind::Single => 52 + low * 5 - if m.key >= 13 { (m.key as i32 - 12) * 18 } else { 0 },
        Kind::Pair => 62 + low * 4 - if m.key >= 13 { 30 } else { 0 },
        Kind::Triple => 62 + low * 2,
        Kind::FullHouse => 74 + low * 2,
        Kind::Straight => 80,
        Kind::Tube => 76,
        _ => 72,
    }
}

const BEAM: usize = 90;

pub fn arrange(hand: &Hand, level: u8) -> Vec<Move> {
    let finish = |hand: &Hand, taken: &[Move]| {
        let r = rest(hand, level);
        (taken.iter().chain(&r).map(cost).sum::<i32>(), r)
    };
    let (mut best_cost, r) = finish(hand, &[]);
    let mut best = r;
    let mut beam: Vec<(i32, Hand, Vec<Move>)> = vec![(best_cost, *hand, vec![])];
    for _ in 0..6 {
        let mut next: Vec<(i32, Hand, Vec<Move>)> = vec![];
        for (_, hand, taken) in &beam {
            let info = Info::new(hand, level);
            let mut moves = vec![];
            gen_straight_flushes(&info, &mut moves);
            gen_straights(&info, &mut moves);
            gen_tubes(&info, &mut moves);
            gen_plates(&info, &mut moves);
            for m in moves {
                // Each set of combinations is looked at in one order only.
                if taken.last().is_some_and(|l| (m.kind, m.key) < (l.kind, l.key)) {
                    continue;
                }
                let mut left = *hand;
                for &c in &m.cards {
                    left[c as usize] -= 1;
                }
                let mut all = taken.clone();
                all.push(m);
                let (c, r) = finish(&left, &all);
                if c < best_cost {
                    best_cost = c;
                    best = all.iter().cloned().chain(r).collect();
                }
                next.push((c, left, all));
            }
        }
        if next.is_empty() {
            break;
        }
        next.sort_by_key(|n| n.0);
        next.truncate(BEAM);
        beam = next;
    }
    // Bombs first, the strongest at the left, then what takes the most cards, single cards last.
    best.sort_by_key(|m| {
        let class = match m.kind {
            Kind::JokerBomb | Kind::StraightFlush | Kind::Bomb => 0,
            Kind::Plate => 1,
            Kind::Tube => 2,
            Kind::Straight => 3,
            Kind::FullHouse => 4,
            Kind::Triple => 5,
            Kind::Pair => 6,
            _ => 7,
        };
        (class, std::cmp::Reverse(if class == 0 { m.power() } else { m.key as u16 }))
    });
    best
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_every_card_and_makes_real_combinations() {
        let mut rng = Rng::new(5);
        let (mut hands, mut plain) = (0, 0);
        for trial in 0..400 {
            let mut deck: Vec<u8> = (0..54u8).flat_map(|t| [t, t]).collect();
            rng.shuffle(&mut deck);
            let level = (trial % 13) as u8;
            let hand = hand_from_cards(&deck[..1 + trial % 27]);
            let groups = arrange(&hand, level);
            let all: Vec<u8> = groups.iter().flat_map(|m| m.cards.clone()).collect();
            assert_eq!(hand_from_cards(&all), hand);
            for m in &groups {
                assert!(classify(&m.cards, level).iter().any(|c| c.kind == m.kind && c.key == m.key), "{m:?} at {level}");
            }
            hands += groups.len();
            plain += rest(&hand, level).len();
        }
        assert!(hands < plain, "{hands} {plain}");
    }

    #[test]
    fn finds_what_anybody_would_see() {
        // 3 4 5 6 7 of spades, four nines, a pair of kings
        let c = |r: u8, s: u8| ctype(r, s);
        let hand = hand_from_cards(&[c(1, 0), c(2, 0), c(3, 0), c(4, 0), c(5, 0), c(7, 0), c(7, 1), c(7, 2), c(7, 3), c(11, 0), c(11, 2)]);
        let kinds: Vec<Kind> = arrange(&hand, 0).iter().map(|m| m.kind).collect();
        assert_eq!(kinds, [Kind::StraightFlush, Kind::Bomb, Kind::Pair]);
    }
}
