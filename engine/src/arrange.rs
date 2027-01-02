//! Sorts a hand into combinations, the way a player would hold it: few hands to play, bombs kept whole.

use crate::cards::*;
use crate::moves::*;

/// What a player likes best in the way a hand is put together.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Taste {
    /// A little of everything: how many turns it takes to be rid of the hand, and what gets them back.
    Even,
    /// As few plays as possible.
    Short,
    /// As few low single cards as possible.
    Paired,
    /// No card is taken from four or more of a kind.
    Bombs,
    /// Every straight flush that there is.
    Flushes,
}
pub const TASTES: [Taste; 5] = [Taste::Even, Taste::Short, Taste::Paired, Taste::Bombs, Taste::Flushes];

/// Where wild cards go that are in no large combination.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Wilds {
    /// All to the lowest three or more of a kind.
    Together,
    /// To single cards first, and three of a kind takes any pair.
    Thrifty,
    /// To three of a kind, each to another one, so that there are as many bombs as possible. Those that find none stay free.
    Apart,
}

/// What is left of a hand after the large combinations are taken out, as ranks: how many single cards, pairs, triples.
fn rest(hand: &Hand, level: u8, decks: u8, way: Wilds) -> Vec<Move> {
    let thrifty = way == Wilds::Thrifty;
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
    if way == Wilds::Apart {
        let mut threes = groups.iter_mut().filter(|(r, c)| *r < 13 && c.len() == 3);
        while wilds > 0 {
            match threes.next() {
                Some((_, c)) => c.push(wild as u8),
                None => out.push(Move::new(Kind::Single, 13, vec![wild as u8])),
            }
            wilds -= 1;
        }
    }
    while wilds > 0 {
        let to = groups
            .iter_mut()
            .filter(|(r, _)| *r < 13)
            .max_by_key(|(r, c)| (match c.len() { 3.. => 3, 2 => 2, _ if thrifty => 4, _ => 1 }, std::cmp::Reverse(strength(*r, level))));
        match to {
            Some((_, c)) => c.push(wild as u8),
            None => {
                let n = wilds;
                out.push(Move::new(match n { 1 => Kind::Single, 2 => Kind::Pair, _ => Kind::Triple }, 13, vec![wild as u8; n as usize]));
                break;
            }
        }
        wilds -= 1;
    }
    for (r, mut cards) in groups {
        // three equal jokers are no three of a kind
        if r >= 13 && cards.len() == 3 {
            out.push(Move::new(Kind::Single, strength(r, level), cards.split_off(2)));
        }
        let kind = match cards.len() {
            1 => Kind::Single,
            2 => Kind::Pair,
            3 => Kind::Triple,
            _ => Kind::Bomb,
        };
        out.push(Move::new(kind, strength(r, level), cards));
    }
    if hand[SJ as usize] == decks && hand[BJ as usize] == decks {
        out.retain(|m| m.key < 14);
        out.push(Move::new(Kind::JokerBomb, 0, [SJ, BJ].repeat(decks as usize)));
    }
    // Three of a kind takes the lowest pair with it, if that one is not worth keeping.
    for i in 0..out.len() {
        if out[i].kind != Kind::Triple {
            continue;
        }
        if let Some(j) = (0..out.len()).find(|&j| out[j].kind == Kind::Pair && (thrifty || out[j].key < 11)) {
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

/// What it costs to spend cards that are worth more elsewhere. A wild card is held for a bomb or a straight flush, level
/// cards win tricks by themselves, and so does an ace that would be the lowest card of a straight.
fn waste(m: &Move, level: u8) -> i32 {
    let wild = wild_type(level);
    let wilds = m.cards.iter().filter(|&&c| c == wild).count() as i32;
    match m.kind {
        // two of them make two bombs elsewhere
        Kind::StraightFlush => (wilds - 1).max(0) * 90,
        Kind::Bomb | Kind::JokerBomb => 0,
        // free: it can still become anything
        Kind::Single if wilds == 1 => -34,
        Kind::Straight | Kind::Tube | Kind::Plate => {
            let levels = m.cards.iter().filter(|&&c| c != wild && rank_of(c) == level).count() as i32;
            let aces = if m.key == 0 { m.cards.iter().filter(|&&c| rank_of(c) == ACE).count() as i32 } else { 0 };
            wilds * 200 + levels * 30 + aces * 5
        }
        _ => wilds * 200,
    }
}

/// What it costs to take four or more of a kind apart: `whole` are the ranks of which there were so many, without wild
/// cards. Something must be won by it, and with level cards more, whose bomb beats those of all other ranks.
fn broken(moves: &[Move], whole: &[u8], level: u8) -> i32 {
    let kept = |r: u8| moves.iter().any(|m| m.kind == Kind::Bomb && m.cards.iter().any(|&c| c != wild_type(level) && rank_of(c) == r));
    whole.iter().filter(|&&r| !kept(r)).map(|&r| if r == level { 70 } else { 40 }).sum()
}

/// The same by taste: what one likes weighs more than all the rest together.
fn cost_by(m: &Move, level: u8, taste: Taste, careful: bool) -> i32 {
    cost(m) + if careful { waste(m, level) } else { 0 } + match taste {
        Taste::Short => 1000,
        Taste::Paired if m.kind == Kind::Single && m.key < 13 => 1000,
        Taste::Flushes if m.kind == Kind::StraightFlush => -1000,
        _ => 0,
    }
}

const BEAM: usize = 90;

/// As the robots of the lower levels hold their cards. How well these play was measured with it: people get `arrange_for`.
pub fn arrange(hand: &Hand, level: u8) -> Vec<Move> {
    search(hand, level, Taste::Even, 2, false)
}

/// `decks`: 2 for four people, 3 for six. It says how many jokers make the joker bomb.
pub fn arrange_for(hand: &Hand, level: u8, taste: Taste, decks: u8) -> Vec<Move> {
    search(hand, level, taste, decks, true)
}

/// `careful`: wild cards and level cards are not spent where they are worth little.
fn search(hand: &Hand, level: u8, taste: Taste, decks: u8, careful: bool) -> Vec<Move> {
    // four or more of a kind, without wild cards
    let wild = wild_type(level);
    let fours: Vec<u8> = (0..13u8).filter(|&r| (r * 4..r * 4 + 4).filter(|&t| t != wild).map(|t| hand[t as usize]).sum::<u8>() >= 4).collect();
    let finish = |hand: &Hand, taken: &[Move]| {
        let of = |way| {
            let mut all = taken.to_vec();
            let r = rest(hand, level, decks, way);
            all.extend(r.iter().cloned());
            let apart = if careful { broken(&all, &fours, level) } else { 0 };
            (all.iter().map(|m| cost_by(m, level, taste, careful)).sum::<i32>() + apart, r)
        };
        let mut best = of(Wilds::Together);
        let mut look = |way| {
            let other = of(way);
            if other.0 < best.0 {
                best = other;
            }
        };
        if matches!(taste, Taste::Short | Taste::Paired) {
            look(Wilds::Thrifty);
        }
        if careful && hand[wild_type(level) as usize] > 0 {
            look(Wilds::Apart);
        }
        best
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
                if m.cards.iter().any(|&c| c != wild && taste == Taste::Bombs && fours.contains(&rank_of(c))) {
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
            plain += rest(&hand, level, 2, Wilds::Together).len();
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

    #[test]
    fn every_taste_gets_what_it_likes() {
        let mut rng = Rng::new(9);
        for trial in 0..250 {
            let mut deck: Vec<u8> = (0..54u8).flat_map(|t| [t, t]).collect();
            rng.shuffle(&mut deck);
            let level = (trial % 13) as u8;
            let hand = hand_from_cards(&deck[..1 + (trial * 7) % 27]);
            let all = TASTES.map(|t| arrange_for(&hand, level, t, 2));
            for groups in &all {
                let cards: Vec<u8> = groups.iter().flat_map(|m| m.cards.clone()).collect();
                assert_eq!(hand_from_cards(&cards), hand);
                for m in groups {
                    assert!(classify(&m.cards, level).iter().any(|c| c.kind == m.kind && c.key == m.key), "{m:?} at {level}");
                }
            }
            let [even, short, paired, bombs, flushes] = &all;
            let singles = |g: &[Move]| g.iter().filter(|m| m.kind == Kind::Single && m.key < 13).count();
            let count = |g: &[Move]| g.iter().filter(|m| m.kind == Kind::StraightFlush).count();
            assert!(short.len() <= even.len(), "{short:?} {even:?}");
            assert!(singles(paired) <= singles(even));
            assert!(count(flushes) >= count(even));
            for r in (0..13u8).filter(|&r| r != level) {
                let of = |cards: &[u8]| cards.iter().filter(|&&c| rank_of(c) == r).count();
                let n = of(&hand_to_vec(&hand));
                assert!(n < 4 || bombs.iter().any(|m| m.kind == Kind::Bomb && of(&m.cards) == n), "{bombs:?}");
            }
        }
    }

    /// Whether these cards are what they are said to be, with three decks: counted here by rank, not asked from `classify`.
    fn is_real(m: &Move, level: u8) -> bool {
        let wild = wild_type(level);
        let w = m.cards.iter().filter(|&&c| c == wild).count();
        let mut n = [0usize; 15];
        for &c in m.cards.iter().filter(|&&c| c != wild) {
            n[rank_of(c) as usize] += 1;
        }
        let ranks: Vec<u8> = (0..15).filter(|&r| n[r as usize] > 0).collect();
        let jokers = n[13] + n[14];
        let all = m.cards.len();
        let same = ranks.len() <= 1 && m.key == ranks.first().map_or(13, |&r| strength(r, level));
        let sequence = |width: u8, mult: usize| {
            let at: Vec<u8> = (0..width).map(|i| seq_rank(m.key + i)).collect();
            all == width as usize * mult && ranks.iter().all(|r| at.contains(r)) && at.iter().map(|&r| n[r as usize].max(mult) - mult).sum::<usize>() == 0
        };
        let suits: std::collections::HashSet<u8> = m.cards.iter().filter(|&&c| c != wild).map(|&c| suit_of(c)).collect();
        match m.kind {
            Kind::Single => all == 1 && same,
            Kind::Pair => all == 2 && same && (jokers == 0 || w == 0),
            Kind::Triple => all == 3 && same && jokers == 0,
            Kind::Bomb => all >= 4 && same && jokers == 0,
            Kind::JokerBomb => all == 6 && n[13] == 3 && n[14] == 3,
            // three of the rank it is named after and two of another, jokers only as two equal ones
            Kind::FullHouse => all == 5 && ranks.len() <= 2 && (0..13u8).filter(|&r| strength(r, level) == m.key).any(|r| {
                let three = n[r as usize];
                let two: usize = n.iter().sum::<usize>() - three;
                three <= 3 && two <= 2 && (jokers == 0 || jokers == 2)
            }),
            Kind::Straight => sequence(5, 1) && suits.len() > 1,
            Kind::StraightFlush => sequence(5, 1) && suits.len() == 1,
            Kind::Tube => sequence(3, 2),
            Kind::Plate => sequence(2, 3),
            _ => false,
        }
    }

    #[test]
    fn four_level_cards_are_not_broken_for_a_straight_flush_that_wins_nothing() {
        // W * AAA KKKK QQ JJ TT 99 888 7 6 55 44 3, the K is the level: eight plays with the bombs, nine without
        let c = |r: u8, s: u8| ctype(r, s);
        let mut hand = vec![BJ, wild_type(11)];
        for (r, suits) in [(12, vec![0, 2, 3]), (11, vec![0, 0, 2, 3]), (10, vec![0, 2]), (9, vec![0, 2]), (8, vec![0, 2]), (7, vec![2, 3]), (6, vec![0, 2, 3]), (5, vec![1]), (4, vec![3]), (3, vec![1, 3]), (2, vec![0, 1]), (1, vec![2])] {
            hand.extend(suits.into_iter().map(|s| c(r, s)));
        }
        let all = arrange_for(&hand_from_cards(&hand), 11, Taste::Even, 2);
        assert!(all.iter().any(|m| m.kind == Kind::Bomb && m.cards.iter().filter(|&&c| rank_of(c) == 11).count() == 4), "{all:?}");
    }

    #[test]
    fn three_decks_are_arranged_too() {
        let mut rng = Rng::new(21);
        for trial in 0..600usize {
            let level = (trial % 13) as u8;
            let mut deck: Vec<u8> = (0..54u8).flat_map(|t| [t, t, t]).collect();
            rng.shuffle(&mut deck);
            // now and then much of what is rare: wild cards, jokers, all twelve of a rank
            let first = |c: u8| match trial % 5 {
                0 => c == wild_type(level),
                1 => c >= 52,
                2 => c == wild_type(level) || rank_of(c) == (level + 5) % 13,
                _ => false,
            };
            deck.sort_by_key(|&c| !first(c));
            let hand = hand_from_cards(&deck[..1 + (trial * 7) % 27]);
            for taste in TASTES {
                let groups = arrange_for(&hand, level, taste, 3);
                let cards: Vec<u8> = groups.iter().flat_map(|m| m.cards.clone()).collect();
                assert_eq!(hand_from_cards(&cards), hand);
                for m in &groups {
                    assert!(is_real(m, level), "{m:?} at {level}, {taste:?}");
                }
                assert_eq!(groups.iter().any(|m| m.kind == Kind::JokerBomb), hand[SJ as usize] == 3 && hand[BJ as usize] == 3);
            }
        }
    }

    #[test]
    fn three_wild_cards_make_three_bombs_of_three_triples() {
        let of = |r: u8| [ctype(r, 0), ctype(r, 2), ctype(r, 3)];
        let wild = wild_type(0);
        let hand = hand_from_cards(&[of(3), of(6), of(10), [wild; 3]].concat());
        let sizes: Vec<usize> = arrange_for(&hand, 0, Taste::Even, 3).iter().map(|m| m.cards.len()).collect();
        assert_eq!(sizes, [4, 4, 4]);
        // and twelve of a rank stay together
        let hand = hand_from_cards(&(0..4).flat_map(|s| [ctype(6, s); 3]).chain([wild; 3]).collect::<Vec<u8>>());
        let all = arrange_for(&hand, 0, Taste::Even, 3);
        assert_eq!(all.iter().map(|m| (m.kind, m.cards.len())).collect::<Vec<_>>(), [(Kind::Bomb, 15)]);
    }
}
