// Derived from guandan-rl (https://github.com/wlx7/guandan-rl, commit f2fe08e), Copyright (c) 2026 wlx7,
// MIT License (licenses/guandan-rl.txt). Changed for this project.
//! The network, and playing on with it.
//!
//! It runs on one thread of a phone, so:
//! 1. Weights are bytes, which need a quarter of the memory of floats, and sixteen of them are taken at a time with SIMD.
//!    Sums are whole numbers, the same on every machine.
//! 2. Inputs that are zero are skipped, which are most of them, and the others added up eight at a time.
//! 3. When playing on, the memory of the four seats is computed once for the past; then a seat follows the new plays
//!    only when it has a choice, and a forced play needs no network at all.

use crate::cards::*;
use crate::endgame::PooledSolver;
use crate::features::*;
use crate::game::*;
use crate::moves::*;
use crate::search::Search;
use std::mem::MaybeUninit;
use std::sync::Arc;

/// The file of the network, which stays in memory as it came. The weights are read where they lie in it.
pub type File = Arc<Vec<u8>>;

/// A linear layer. The weights are whole numbers from -127 to 127, those of one input side by side; they count as many
/// times as the scale of that input says.
#[derive(Clone)]
pub struct FastLin {
    pub n_in: usize,
    pub n_out: usize,
    pub file: File,
    /// Where in the file the weights begin.
    pub at: usize,
    pub scale: Vec<f32>,
    pub b: Vec<f32>,
}

/// The most inputs or outputs a layer may have.
pub const WIDEST: usize = 2048;

/// What the largest input becomes: eight products of it with 127, less seven bits, go into sixteen bits.
const FACTOR: f32 = 4095.0;

impl FastLin {
    fn weights(&self) -> &[u8] {
        &self.file[self.at..][..self.n_in * self.n_out]
    }

    /// `y += W[:, i] * x` for every `(i, x)`, leaving out what is next to nothing beside the largest.
    #[inline(always)]
    fn add(&self, inputs: impl Iterator<Item = (usize, f32)>, y: &mut [f32]) {
        let (n_out, w) = (self.n_out, self.weights());
        let mut at = [MaybeUninit::<u16>::uninit(); WIDEST];
        let mut by = [MaybeUninit::<f32>::uninit(); WIDEST];
        let (mut n, mut most) = (0, 0f32);
        for (i, x) in inputs {
            let x = x * self.scale[i];
            if x != 0.0 {
                at[n].write(i as u16);
                by[n].write(x);
                n += 1;
                let ax = x.abs();
                if ax > most {
                    most = ax;
                }
            }
        }
        if n == 0 {
            return;
        }
        let at = unsafe { std::slice::from_raw_parts(at.as_ptr() as *const u16, n) };
        let by = unsafe { std::slice::from_raw_parts(by.as_ptr() as *const f32, n) };
        let whole = FACTOR / most;
        let mut room = [MaybeUninit::<i32>::uninit(); WIDEST];
        let sum = unsafe {
            std::ptr::write_bytes(room.as_mut_ptr(), 0, n_out);
            std::slice::from_raw_parts_mut(room.as_mut_ptr() as *mut i32, n_out)
        };
        let mut at_chunks = at.chunks_exact(8);
        let mut by_chunks = by.chunks_exact(8);
        for (at_c, by_c) in (&mut at_chunks).zip(&mut by_chunks) {
            let (mut a, mut x) = ([0i16; 8], [&w[..n_out]; 8]);
            for (k, (&i, &v)) in at_c.iter().zip(by_c).enumerate() {
                let v = v * whole;
                a[k] = (v + if v < 0.0 { -0.5 } else { 0.5 }) as i32 as i16;
                x[k] = &w[i as usize * n_out..][..n_out];
            }
            add_rows_8(a, x, sum);
        }
        let rem_at = at_chunks.remainder();
        let rem_by = by_chunks.remainder();
        if !rem_at.is_empty() {
            let (mut a, mut x) = ([0i16; 8], [&w[..n_out]; 8]);
            for (k, (&i, &v)) in rem_at.iter().zip(rem_by).enumerate() {
                let v = v * whole;
                a[k] = (v + if v < 0.0 { -0.5 } else { 0.5 }) as i32 as i16;
                x[k] = &w[i as usize * n_out..][..n_out];
            }
            add_rows_tail(&a[..rem_at.len()], &x[..rem_at.len()], sum);
        }
        // a product has lost seven bits
        let unit = 128.0 / whole;
        for (y, &s) in y[..n_out].iter_mut().zip(&*sum) {
            *y += s as f32 * unit;
        }
    }

    /// `y += W[:, off + idx]` for binary `{0, 1}` feature slices.
    #[inline]
    pub fn add_bits(&self, bits: &[u8], off: usize, y: &mut [f32]) {
        self.add(ones(bits).map(|i| (off + i, 1.0)), y);
    }

    /// `y += W[:, off..off+x.len()] * x`.
    #[inline]
    pub fn add_sparse_f32(&self, x: &[f32], off: usize, y: &mut [f32]) {
        self.add(x.iter().enumerate().map(|(i, &x)| (off + i, x)), y);
    }

    /// `y = W * x + b`.
    #[inline]
    pub fn forward(&self, x: &[f32], y: &mut [f32]) {
        y[..self.n_out].copy_from_slice(&self.b);
        self.add_sparse_f32(x, 0, y);
    }
}

/// The last layer, with one output.
#[derive(Clone)]
pub struct Last {
    pub w: Vec<f32>,
    pub b: f32,
}

impl Last {
    #[inline]
    fn of(&self, x: &[f32]) -> f32 {
        self.b + dot_slice(&self.w, x)
    }
}

/// Where the ones are in a slice of zeros and ones, looking at eight at a time.
#[inline]
fn ones(bits: &[u8]) -> impl Iterator<Item = usize> + '_ {
    bits.chunks(8).enumerate().flat_map(|(k, c)| {
        let mut word = [0u8; 8];
        word[..c.len()].copy_from_slice(c);
        let mut word = u64::from_le_bytes(word);
        std::iter::from_fn(move || {
            (word != 0).then(|| {
                let at = word.trailing_zeros() as usize / 8;
                word &= word - 1;
                k * 8 + at
            })
        })
    })
}

/// `y += (a[0] * x[0] + 64 >> 7) + (a[1] * x[1] + 64 >> 7) + …`. The product of a number of 13 bits and one of 8 is cut to 16
/// bits, so that one instruction makes eight of them.
#[inline(always)]
fn add_rows_8(a: [i16; 8], x: [&[u8]; 8], y: &mut [i32]) {
    let n = y.len();
    let x: [&[u8]; 8] = x.map(|r| &r[..n]);
    #[allow(unused_mut)]
    let mut k = 0;
    #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
    unsafe {
        use core::arch::wasm32::*;
        let a = a.map(|a| i16x8_splat(a));
        let zero = i8x16_splat(0);
        while k + 16 <= n {
            let (mut low, mut high) = (zero, zero);
            for i in 0..8 {
                let w = v128_load(x[i].as_ptr().add(k) as *const v128);
                let (l, h) = (
                    i8x16_shuffle::<16, 0, 17, 1, 18, 2, 19, 3, 20, 4, 21, 5, 22, 6, 23, 7>(w, zero),
                    i8x16_shuffle::<16, 8, 17, 9, 18, 10, 19, 11, 20, 12, 21, 13, 22, 14, 23, 15>(w, zero),
                );
                low = i16x8_add(low, i16x8_q15mulr_sat(l, a[i]));
                high = i16x8_add(high, i16x8_q15mulr_sat(h, a[i]));
            }
            let at = y.as_mut_ptr().add(k) as *mut v128;
            v128_store(at, i32x4_add(v128_load(at), i32x4_extend_low_i16x8(low)));
            v128_store(at.add(1), i32x4_add(v128_load(at.add(1)), i32x4_extend_high_i16x8(low)));
            v128_store(at.add(2), i32x4_add(v128_load(at.add(2)), i32x4_extend_low_i16x8(high)));
            v128_store(at.add(3), i32x4_add(v128_load(at.add(3)), i32x4_extend_high_i16x8(high)));
            k += 16;
        }
    }
    #[cfg(target_arch = "aarch64")]
    unsafe {
        use core::arch::aarch64::*;
        let zero = vdupq_n_s8(0);
        while k + 16 <= n {
            let (mut low, mut high) = (vdupq_n_s16(0), vdupq_n_s16(0));
            for i in 0..8 {
                let w = vld1q_s8(x[i].as_ptr().add(k) as *const i8);
                low = vaddq_s16(low, vqrdmulhq_n_s16(vreinterpretq_s16_s8(vzip1q_s8(zero, w)), a[i]));
                high = vaddq_s16(high, vqrdmulhq_n_s16(vreinterpretq_s16_s8(vzip2q_s8(zero, w)), a[i]));
            }
            let at = y.as_mut_ptr().add(k);
            vst1q_s32(at, vaddw_s16(vld1q_s32(at), vget_low_s16(low)));
            vst1q_s32(at.add(4), vaddw_high_s16(vld1q_s32(at.add(4)), low));
            vst1q_s32(at.add(8), vaddw_s16(vld1q_s32(at.add(8)), vget_low_s16(high)));
            vst1q_s32(at.add(12), vaddw_high_s16(vld1q_s32(at.add(12)), high));
            k += 16;
        }
    }
    for k in k..n {
        for i in 0..8 {
            y[k] += (a[i] as i32 * x[i][k] as i8 as i32 + 64) >> 7;
        }
    }
}

#[inline(always)]
fn add_rows_tail(a: &[i16], x: &[&[u8]], y: &mut [i32]) {
    let n = y.len();
    let m = a.len();
    debug_assert!(m < 8 && x.len() == m);
    #[allow(unused_mut)]
    let mut k = 0;
    #[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
    unsafe {
        use core::arch::wasm32::*;
        let mut av = [i16x8_splat(0); 8];
        for i in 0..m {
            av[i] = i16x8_splat(a[i]);
        }
        let zero = i8x16_splat(0);
        while k + 16 <= n {
            let (mut low, mut high) = (zero, zero);
            for i in 0..m {
                let w = v128_load(x[i].as_ptr().add(k) as *const v128);
                let (l, h) = (
                    i8x16_shuffle::<16, 0, 17, 1, 18, 2, 19, 3, 20, 4, 21, 5, 22, 6, 23, 7>(w, zero),
                    i8x16_shuffle::<16, 8, 17, 9, 18, 10, 19, 11, 20, 12, 21, 13, 22, 14, 23, 15>(w, zero),
                );
                low = i16x8_add(low, i16x8_q15mulr_sat(l, av[i]));
                high = i16x8_add(high, i16x8_q15mulr_sat(h, av[i]));
            }
            let at = y.as_mut_ptr().add(k) as *mut v128;
            v128_store(at, i32x4_add(v128_load(at), i32x4_extend_low_i16x8(low)));
            v128_store(at.add(1), i32x4_add(v128_load(at.add(1)), i32x4_extend_high_i16x8(low)));
            v128_store(at.add(2), i32x4_add(v128_load(at.add(2)), i32x4_extend_low_i16x8(high)));
            v128_store(at.add(3), i32x4_add(v128_load(at.add(3)), i32x4_extend_high_i16x8(high)));
            k += 16;
        }
    }
    #[cfg(target_arch = "aarch64")]
    unsafe {
        use core::arch::aarch64::*;
        let zero = vdupq_n_s8(0);
        while k + 16 <= n {
            let (mut low, mut high) = (vdupq_n_s16(0), vdupq_n_s16(0));
            for i in 0..m {
                let w = vld1q_s8(x[i].as_ptr().add(k) as *const i8);
                low = vaddq_s16(low, vqrdmulhq_n_s16(vreinterpretq_s16_s8(vzip1q_s8(zero, w)), a[i]));
                high = vaddq_s16(high, vqrdmulhq_n_s16(vreinterpretq_s16_s8(vzip2q_s8(zero, w)), a[i]));
            }
            let at = y.as_mut_ptr().add(k);
            vst1q_s32(at, vaddw_s16(vld1q_s32(at), vget_low_s16(low)));
            vst1q_s32(at.add(4), vaddw_high_s16(vld1q_s32(at.add(4)), low));
            vst1q_s32(at.add(8), vaddw_s16(vld1q_s32(at.add(8)), vget_low_s16(high)));
            vst1q_s32(at.add(12), vaddw_high_s16(vld1q_s32(at.add(12)), high));
            k += 16;
        }
    }
    for k in k..n {
        for i in 0..m {
            y[k] += (a[i] as i32 * x[i][k] as i8 as i32 + 64) >> 7;
        }
    }
}

#[inline]
fn dot_slice(a: &[f32], b: &[f32]) -> f32 {
    let mut s = [0f32; 8];
    let n = a.len().min(b.len());
    let (ca, ra) = a[..n].split_at(n - n % 8);
    let (cb, rb) = b[..n].split_at(n - n % 8);
    for (x, y) in ca.chunks_exact(8).zip(cb.chunks_exact(8)) {
        for k in 0..8 {
            s[k] += x[k] * y[k];
        }
    }
    let mut t: f32 = s.iter().sum();
    for (&x, &y) in ra.iter().zip(rb.iter()) {
        t += x * y;
    }
    t
}

/// e^x without a branch or a call, so that the compiler can do four at a time: 2^n by the exponent bits, the rest by
/// a polynomial. Good to 1e-7 of the value, and the same on every machine.
#[inline(always)]
fn exp(x: f32) -> f32 {
    const SHIFT: f32 = 12_582_912.0;
    let x = if x < -80.0 { -80.0 } else if x > 80.0 { 80.0 } else { x };
    let shifted = x * std::f32::consts::LOG2_E + SHIFT;
    let n = shifted - SHIFT;
    let r = x - n * 0.693_359_4 + n * 2.121_944_4e-4;
    let p = 1.0 + r * (1.0 + r * (0.5 + r * (1.0 / 6.0 + r * (1.0 / 24.0 + r * (1.0 / 120.0 + r * (1.0 / 720.0))))));
    p * f32::from_bits((shifted.to_bits() << 23).wrapping_add(0x3F80_0000))
}

/// 1 / (1 + e^-x)
#[inline(always)]
fn sigmoid(x: f32) -> f32 {
    1.0 / (1.0 + exp(-x))
}

#[inline(always)]
fn tanh(x: f32) -> f32 {
    1.0 - 2.0 / (1.0 + exp(2.0 * x))
}

#[inline]
fn relu_inplace(x: &mut [f32]) {
    for v in x {
        if *v < 0.0 {
            *v = 0.0;
        }
    }
}

#[inline]
fn erff_exact(x: f32) -> f32 {
    let sign = if x < 0.0 { -1.0f32 } else { 1.0f32 };
    let ax = x.abs();
    let t = 1.0 / (1.0 + 0.327_591_1 * ax);
    let poly = (((((1.061_405_4 * t - 1.453_152) * t) + 1.421_413_7) * t - 0.284_496_74) * t + 0.254_829_6) * t;
    sign * (1.0 - poly * exp(-ax * ax))
}

#[inline]
fn layernorm_gelu_inplace(x: &mut [f32], w: &[f32], b: &[f32]) {
    let n = x.len() as f32;
    let mean = x.iter().sum::<f32>() / n;
    let var = x.iter().map(|&v| { let d = v - mean; d * d }).sum::<f32>() / n;
    let inv_std = 1.0 / (var + 1e-5).sqrt();
    let inv_sqrt2 = std::f32::consts::FRAC_1_SQRT_2;
    for i in 0..x.len() {
        let xn = (x[i] - mean) * inv_std * w[i] + b[i];
        x[i] = 0.5 * xn * (1.0 + erff_exact(xn * inv_sqrt2));
    }
}

/// Hand part of the `OracleHead` input before v1.16: own `strength_thermo` (122) and, for
/// the next player, the partner and the previous player, `strength_thermo` (122) + 14 counts.
pub const ORACLE_HAND_V1: usize = 122 + 3 * 136;
/// v1.16: the same plus the straight-flush summary (`SF_DIM`) of each of the four hands.
pub const ORACLE_HAND: usize = 122 + SF_DIM + 3 * (136 + SF_DIM);

/// The hand part of the `OracleHead` input for `me` (perfect information: all four hands),
/// `ORACLE_HAND` values with `sf` (v1.16 heads), `ORACLE_HAND_V1` without. Also used to make
/// the head's training data (`Game.oracle_hand_feats`), so training and play see the same.
pub fn oracle_hand_feats(g: &Game, me: u8, sf: bool, out: &mut [f32]) {
    debug_assert_eq!(out.len(), if sf { ORACLE_HAND } else { ORACLE_HAND_V1 });
    out.fill(0.0);
    let lv = g.level;
    let wt = wild_type(lv) as usize;
    let mut bits = [0u8; 122 + SF_DIM];
    // 1. own hand: strength_thermo (+ straight flushes)
    let k = hand_bits(&g.hands[me as usize], lv, sf, &mut bits);
    for (o, &b) in out[..k].iter_mut().zip(bits[..k].iter()) {
        *o = b as f32;
    }
    let mut o = k;
    // 2. the next player, the partner, the previous player
    for r in 1..4u8 {
        let p = ((me + r) & 3) as usize;
        let hand = &g.hands[p];
        let base = o;
        let mut reg15 = [0u8; 15];
        let mut tot_c = 0u32;
        for (t, &c) in hand.iter().enumerate() {
            tot_c += c as u32;
            if t != wt && c > 0 {
                reg15[sidx(rank_of(t as u8), lv) as usize] += c;
            }
        }
        for (i, &cnt) in reg15.iter().enumerate() {
            for k in 0..8u8 {
                if cnt > k {
                    out[base + i * 8 + k as usize] = 1.0;
                }
            }
        }
        let wild = hand[wt];
        if wild >= 1 {
            out[base + 120] = 1.0;
        }
        if wild >= 2 {
            out[base + 121] = 1.0;
        }
        let mut nat_b4 = 0u32;
        let mut nat_b5 = 0u32;
        let mut max_nat = 0u8;
        let mut wild_b5 = 0u32;
        let mut singles = 0u32;
        let mut pairs = 0u32;
        let mut triples = 0u32;
        for &c in &reg15[..13] {
            if c > max_nat {
                max_nat = c;
            }
            if c >= 4 {
                nat_b4 += 1;
            }
            if c >= 5 {
                nat_b5 += 1;
            }
            if c + wild >= 5 {
                wild_b5 += 1;
            }
            if c == 1 {
                singles += 1;
            } else if c == 2 {
                pairs += 1;
            } else if c == 3 {
                triples += 1;
            }
        }
        let max_rk_cnt = max_nat + wild;
        let sj = reg15[13];
        let bj = reg15[14];
        let sum14 = [
            if sj >= 2 && bj >= 2 { 1.0 } else { 0.0 },
            (nat_b4 as f32) / 3.0,
            (nat_b5 as f32) / 2.0,
            if max_rk_cnt >= 4 { 1.0 } else { 0.0 },
            if max_rk_cnt >= 5 { 1.0 } else { 0.0 },
            if max_rk_cnt >= 6 { 1.0 } else { 0.0 },
            (wild_b5.min(2) as f32) / 2.0,
            (sj as f32) / 2.0,
            (bj as f32) / 2.0,
            (reg15[12] as f32) / 6.0,
            (singles as f32) / 10.0,
            (tot_c as f32) / 27.0,
            (pairs as f32) / 8.0,
            (triples as f32) / 5.0,
        ];
        out[base + 122..base + 136].copy_from_slice(&sum14);
        o = base + 136;
        if sf {
            let mut sfb = [0u8; SF_DIM];
            sf_bits(hand, lv, &mut sfb);
            for (x, &b) in out[o..o + SF_DIM].iter_mut().zip(sfb.iter()) {
                *x = b as f32;
            }
            o += SF_DIM;
        }
    }
    debug_assert_eq!(o, out.len());
}

#[derive(Clone)]
pub struct OracleHead {
    /// v1.16 layout: straight-flush summaries of all four hands (see `oracle_hand_feats`)
    sf: bool,
    fc0: FastLin,
    ln0_w: Vec<f32>,
    ln0_b: Vec<f32>,
    fc1: FastLin,
    ln1_w: Vec<f32>,
    ln1_b: Vec<f32>,
    fc2: Last,
}

/// What a layer makes of an input that changes little from one play to the next. Only entries that have moved by more
/// than `SMALL` since they were last counted are brought up to date, which is a quarter of them.
#[derive(Clone, Default)]
struct Sum {
    at: Vec<f32>,
    of: Vec<f32>,
}

impl Sum {
    /// The states of the LSTM lie between -1 and 1. At 0.1 the choice of moves was worth as much as at 0 (docs/ai.md).
    const SMALL: f32 = 0.1;

    /// `start` + what the columns of `layer` from `off` on make of `x`.
    fn new(start: &[f32], layer: &FastLin, off: usize, x: &[f32]) -> Sum {
        let mut of = start.to_vec();
        layer.add_sparse_f32(x, off, &mut of);
        Sum { at: x.to_vec(), of }
    }

    fn follow(&mut self, layer: &FastLin, off: usize, x: &[f32]) {
        let mut change = [0f32; 512];
        for ((d, at), &x) in change.iter_mut().zip(&mut self.at).zip(x) {
            let moved = x - *at;
            let big = moved.abs() > Self::SMALL;
            *d = if big { moved } else { 0.0 };
            *at = if big { x } else { *at };
        }
        layer.add_sparse_f32(&change[..x.len()], off, &mut self.of);
    }

    fn copy(&mut self, from: &Sum) {
        self.at.copy_from_slice(&from.at);
        self.of.copy_from_slice(&from.of);
    }
}

/// What one seat remembers of the plays: the state of the LSTM, and what two layers make of it.
#[derive(Clone, Default)]
struct Memory {
    h: Vec<f32>,
    c: Vec<f32>,
    gates: Sum,
    first: Sum,
}

/// Compact representation of one history move: the seat `player` who played it, plus the
/// non-zero indices in `0..136` (`cards108 + kind + key`, at most 14 active bits).
/// Seat-relative index `136 + ((player + 4 - me) & 3)` is added on the fly per seat!
#[derive(Clone, Copy)]
struct CompactHistMove {
    player: u8,
    len: u8,
    nz: [u8; 16],
}

impl CompactHistMove {
    #[inline]
    fn from_move(player: u8, m: &Move) -> Self {
        let mut h = [0u8; 54];
        for &c in &m.cards {
            h[c as usize] += 1;
        }
        let mut nz = [0u8; 16];
        let mut len = 0usize;
        for t in 0..54usize {
            let c = h[t];
            if c >= 1 {
                nz[len] = (2 * t) as u8;
                len += 1;
            }
            if c >= 2 {
                nz[len] = (2 * t + 1) as u8;
                len += 1;
            }
        }
        let ku = m.kind as usize;
        if ku < NUM_KINDS {
            nz[len] = (108 + ku) as u8;
            len += 1;
        }
        let keyu = m.key as usize;
        if keyu < 16 {
            nz[len] = (120 + keyu) as u8;
            len += 1;
        }
        CompactHistMove { player, len: len as u8, nz }
    }
}

/// Buffers that are used again and again, so that nothing is allocated for a play.
pub struct FastScratch {
    gates: Vec<f32>,
    s_buf: [u8; STATE_DIM],
    a_buf: [u8; ACTION_DIM],
    mlp_a: Vec<f32>,
    mlp_b: Vec<f32>,
    z_buf: Vec<f32>,
    head_base: Vec<f32>,
    head_a: Vec<f32>,
    head_b: Vec<f32>,
    q_buf: Vec<f32>,
    seats: [Memory; 4],
    plays: Vec<CompactHistMove>,
    ora_a: Vec<f32>,
    ora_b: Vec<f32>,
}

impl FastScratch {
    pub fn new(net: &FastNet) -> Self {
        let widest = |layers: &[FastLin]| layers.iter().map(|l| l.n_out).max().unwrap_or(0);
        let (state, head) = (widest(&net.state_mlp), widest(&net.head));
        let (oa, ob) = match &net.oracle {
            Some(o) => (o.fc0.n_out, o.fc1.n_out),
            None => (0, 0),
        };
        FastScratch {
            gates: vec![0f32; 4 * net.l],
            s_buf: [0u8; STATE_DIM],
            a_buf: [0u8; ACTION_DIM],
            mlp_a: vec![0f32; state],
            mlp_b: vec![0f32; state],
            z_buf: vec![0f32; net.z_dim],
            head_base: vec![0f32; net.head[0].n_out],
            head_a: vec![0f32; head],
            head_b: vec![0f32; head],
            q_buf: Vec::with_capacity(128),
            seats: Default::default(),
            plays: Vec::with_capacity(160),
            ora_a: vec![0f32; oa],
            ora_b: vec![0f32; ob],
        }
    }
}

#[derive(Clone)]
pub struct FastNet {
    pub l: usize,
    pub z_dim: usize,
    pub hist_len: usize,
    /// state / action features the network reads (`*_DIM_V1` for models before v1.16)
    pub s_in: usize,
    pub a_in: usize,
    w_ih: FastLin,
    w_hh: FastLin,
    b_lstm: Vec<f32>,
    state_mlp: Vec<FastLin>,
    head: Vec<FastLin>,
    last: Last,
    belief: FastLin,
    /// The state `(h, c)` after 0, 1, 2, … empty plays, with which a short history is filled up.
    pads: Vec<f32>,
    oracle: Option<OracleHead>,
}

impl FastNet {
    pub fn new(hist_len: usize, w_ih: FastLin, w_hh: FastLin, state_mlp: Vec<FastLin>, head: Vec<FastLin>, last: Last, belief: FastLin) -> Result<Self, String> {
        let l = w_hh.n_in;
        if l == 0 || l > 512 {
            return Err(format!("unsupported lstm size {l}"));
        }
        if (w_ih.n_out, w_ih.n_in, w_hh.n_out) != (4 * l, HIST_DIM, 4 * l) {
            return Err("lstm weight shape mismatch".into());
        }
        let b_lstm: Vec<f32> = w_ih.b.iter().zip(&w_hh.b).map(|(a, b)| a + b).collect();
        if state_mlp.is_empty() || head.is_empty() {
            return Err("empty mlp layers".into());
        }
        let z_dim = state_mlp.last().unwrap().n_out;
        let s_in = state_mlp[0].n_in.wrapping_sub(l);
        let a_in = head[0].n_in.wrapping_sub(z_dim);
        let s_ok = s_in == STATE_DIM || s_in == STATE_DIM_V1;
        let a_ok = a_in == ACTION_DIM || a_in == ACTION_DIM_V1;
        if !s_ok || !a_ok || (s_in == STATE_DIM) != (a_in == ACTION_DIM) || last.w.len() != head.last().unwrap().n_out {
            return Err("mlp input/output dim mismatch".into());
        }
        let mut net = FastNet {
            l,
            z_dim,
            hist_len: hist_len.clamp(1, HIST_LEN),
            s_in,
            a_in,
            w_ih,
            w_hh,
            b_lstm,
            state_mlp,
            head,
            last,
            belief,
            pads: vec![],
            oracle: None,
        };
        let (mut h, mut c, mut gates) = (vec![0f32; l], vec![0f32; l], vec![0f32; 4 * l]);
        for _ in 0..=net.hist_len {
            net.pads.extend_from_slice(&h);
            net.pads.extend_from_slice(&c);
            gates.copy_from_slice(&net.b_lstm);
            net.w_hh.add_sparse_f32(&h, 0, &mut gates);
            Self::lstm_step(&mut h, &mut c, &gates);
        }
        Ok(net)
    }

    pub fn has_oracle(&self) -> bool {
        self.oracle.is_some()
    }

    /// Adds the head that judges a position with all four hands open:
    /// hands + z + action + 1 -> fc0 -> norm, GELU -> fc1 -> norm, GELU -> fc2 -> 1.
    pub fn set_oracle(&mut self, fc0: FastLin, ln0: (Vec<f32>, Vec<f32>), fc1: FastLin, ln1: (Vec<f32>, Vec<f32>), fc2: Last) -> Result<(), String> {
        let sf = fc0.n_in == ORACLE_HAND + self.z_dim + self.a_in + 1 && self.a_in == ACTION_DIM;
        let old = fc0.n_in == ORACLE_HAND_V1 + self.z_dim + ACTION_DIM_V1 + 1 && self.a_in == ACTION_DIM_V1;
        if !(sf || old) || fc1.n_in != fc0.n_out || fc2.w.len() != fc1.n_out {
            return Err("oracle dim mismatch".into());
        }
        if ln0.0.len() != fc0.n_out || ln0.1.len() != fc0.n_out || ln1.0.len() != fc1.n_out || ln1.1.len() != fc1.n_out {
            return Err("oracle layernorm shape mismatch".into());
        }
        self.oracle = Some(OracleHead {
            sf,
            fc0,
            ln0_w: ln0.0,
            ln0_b: ln0.1,
            fc1,
            ln1_w: ln1.0,
            ln1_b: ln1.1,
            fc2,
        });
        Ok(())
    }

    /// Evaluate 4-hand level-invariant `OracleHead` for `(g, me, chosen_mv, q_lvl)` (in level units).
    /// Requires `sc.s_buf` and `sc.z_buf` to be populated for `(g, me)`.
    #[inline]
    pub fn eval_oracle(&self, g: &Game, me: u8, chosen_mv: &Move, q_lvl: f32, sc: &mut FastScratch) -> f32 {
        let Some(ref ora) = self.oracle else {
            return q_lvl;
        };
        let n0 = ora.fc0.n_out;
        let n1 = ora.fc1.n_out;
        sc.ora_a[..n0].copy_from_slice(&ora.fc0.b);
        let hand_n = if ora.sf { ORACLE_HAND } else { ORACLE_HAND_V1 };
        let mut hf = [0f32; ORACLE_HAND];
        oracle_hand_feats(g, me, ora.sf, &mut hf[..hand_n]);
        ora.fc0.add_sparse_f32(&hf[..hand_n], 0, &mut sc.ora_a[..n0]);

        // 3. `[hand_n .. + z_dim]`: `z`, `[.. + a_n]`: `a`, `[last]`: `q_lvl`
        let a_n = if ora.sf { ACTION_DIM } else { ACTION_DIM_V1 };
        ora.fc0.add_sparse_f32(&sc.z_buf, hand_n, &mut sc.ora_a[..n0]);
        encode_action(g, me, chosen_mv, &mut sc.a_buf);
        ora.fc0.add_bits(&sc.a_buf[..a_n], hand_n + self.z_dim, &mut sc.ora_a[..n0]);
        ora.fc0.add_sparse_f32(&[q_lvl], hand_n + self.z_dim + a_n, &mut sc.ora_a[..n0]);

        layernorm_gelu_inplace(&mut sc.ora_a[..n0], &ora.ln0_w, &ora.ln0_b);
        ora.fc1.forward(&sc.ora_a[..n0], &mut sc.ora_b[..n1]);
        layernorm_gelu_inplace(&mut sc.ora_b[..n1], &ora.ln1_w, &ora.ln1_b);
        let delta = ora.fc2.of(&sc.ora_b[..n1]);
        (q_lvl + delta).clamp(-3.0, 3.0)
    }

    /// The next state of the LSTM from its four gates.
    fn lstm_step(h: &mut [f32], c: &mut [f32], gates: &[f32]) {
        let l = h.len();
        let c = &mut c[..l];
        let (i, rest) = gates.split_at(l);
        let (f, rest) = rest.split_at(l);
        let (new, o) = rest.split_at(l);
        let o = &o[..l];
        for k in 0..l {
            c[k] = sigmoid(f[k]) * c[k] + sigmoid(i[k]) * tanh(new[k]);
        }
        for k in 0..l {
            h[k] = sigmoid(o[k]) * tanh(c[k]);
        }
    }

    /// What a play says to the gates of `seat`.
    #[inline]
    fn add_play(&self, seat: u8, m: &CompactHistMove, gates: &mut [f32]) {
        let who = 136 + ((m.player + 4 - seat) & 3) as usize;
        self.w_ih.add(m.nz[..m.len as usize].iter().map(|&i| i as usize).chain([who]).map(|i| (i, 1.0)), gates);
    }

    /// The state `(h, c)` of `seat` after the last `hist_len` plays. A short history is filled up in front.
    fn remember(&self, seat: u8, history: &[(u8, Move)], gates: &mut [f32]) -> (Vec<f32>, Vec<f32>) {
        let l = self.l;
        let take = history.len().min(self.hist_len);
        let (h, c) = self.pads[(self.hist_len - take) * 2 * l..][..2 * l].split_at(l);
        let (mut h, mut c) = (h.to_vec(), c.to_vec());
        for (p, m) in &history[history.len() - take..] {
            gates.copy_from_slice(&self.b_lstm);
            self.add_play(seat, &CompactHistMove::from_move(*p, m), gates);
            self.w_hh.add_sparse_f32(&h, 0, gates);
            Self::lstm_step(&mut h, &mut c, gates);
        }
        (h, c)
    }

    /// The inner state `sc.z_buf` from the features in `sc.s_buf`. `remembered` is what the first layer makes of the LSTM,
    /// with the bias.
    #[inline]
    fn state_to_z(&self, remembered: &[f32], sc: &mut FastScratch) {
        let first = &self.state_mlp[0];
        sc.mlp_a[..first.n_out].copy_from_slice(remembered);
        first.add_bits(&sc.s_buf[..self.s_in], 0, &mut sc.mlp_a[..first.n_out]);
        relu_inplace(&mut sc.mlp_a[..first.n_out]);

        let mut prev_len = first.n_out;
        for (idx, lin) in self.state_mlp[1..].iter().enumerate() {
            if idx % 2 == 0 {
                lin.forward(&sc.mlp_a[..prev_len], &mut sc.mlp_b[..lin.n_out]);
                relu_inplace(&mut sc.mlp_b[..lin.n_out]);
            } else {
                lin.forward(&sc.mlp_b[..prev_len], &mut sc.mlp_a[..lin.n_out]);
                relu_inplace(&mut sc.mlp_a[..lin.n_out]);
            }
            prev_len = lin.n_out;
        }
        if (self.state_mlp.len() - 1) % 2 == 0 {
            sc.z_buf.copy_from_slice(&sc.mlp_a[..self.z_dim]);
        } else {
            sc.z_buf.copy_from_slice(&sc.mlp_b[..self.z_dim]);
        }
    }

    /// Score all `moves` at `g` for `me` given `sc.z_buf`, writing Q (in units of 3 levels) into `sc.q_buf`
    /// and returning the argmax move index.
    #[inline]
    fn score_moves(&self, g: &Game, me: u8, moves: &[Move], sc: &mut FastScratch) -> usize {
        let h0 = &self.head[0];
        let n0 = h0.n_out;
        sc.head_base[..n0].copy_from_slice(&h0.b);
        h0.add_sparse_f32(&sc.z_buf, 0, &mut sc.head_base[..n0]);

        sc.q_buf.clear();
        let mut best_i = 0usize;
        let mut best_q = f32::NEG_INFINITY;
        let hand_ctx = (self.a_in == ACTION_DIM).then(|| {
            let counts = SfScan::new(&g.hands[me as usize], g.level).counts();
            let small_bomb = g.phase == Phase::Play && moves.iter().any(|b| b.kind == Kind::Bomb && b.cards.len() <= 5);
            (counts, small_bomb)
        });

        for (mi, mv) in moves.iter().enumerate() {
            encode_action_cached(g, me, mv, hand_ctx, &mut sc.a_buf);
            sc.head_a[..n0].copy_from_slice(&sc.head_base[..n0]);
            h0.add_bits(&sc.a_buf[..self.a_in], self.z_dim, &mut sc.head_a[..n0]);
            relu_inplace(&mut sc.head_a[..n0]);

            let mut cur_len = n0;
            let mid_count = self.head.len() - 1;
            for j in 0..mid_count {
                let lin = &self.head[1 + j];
                if j % 2 == 0 {
                    lin.forward(&sc.head_a[..cur_len], &mut sc.head_b[..lin.n_out]);
                    relu_inplace(&mut sc.head_b[..lin.n_out]);
                } else {
                    lin.forward(&sc.head_b[..cur_len], &mut sc.head_a[..lin.n_out]);
                    relu_inplace(&mut sc.head_a[..lin.n_out]);
                }
                cur_len = lin.n_out;
            }
            let qv = if mid_count % 2 == 0 {
                self.last.of(&sc.head_a[..cur_len])
            } else {
                self.last.of(&sc.head_b[..cur_len])
            };
            sc.q_buf.push(qv);
            if qv > best_q {
                best_q = qv;
                best_i = mi;
            }
        }
        best_i
    }

    /// Exact single-game forward pass matching `GuandanNet` / `NumpyNet`:
    /// returns `(moves, q_raw, Option<belief_logits>)`.
    pub fn evaluate_game(&self, g: &Game, want_belief: bool) -> (Vec<Move>, Vec<f32>, Option<Vec<f32>>) {
        self.evaluate_moves(g, g.legal_moves(), want_belief)
    }

    /// The same for any moves: a person may have put other suits together than `Game::legal_moves` does.
    pub fn evaluate_moves(&self, g: &Game, moves: Vec<Move>, want_belief: bool) -> (Vec<Move>, Vec<f32>, Option<Vec<f32>>) {
        let me = g.current;
        if moves.is_empty() {
            return (moves, vec![], None);
        }
        let mut sc = FastScratch::new(self);
        let (h, _) = self.remember(me, &g.history, &mut sc.gates);
        encode_state(g, me, &mut sc.s_buf);
        let first = &self.state_mlp[0];
        self.state_to_z(&Sum::new(&first.b, first, self.s_in, &h).of, &mut sc);
        self.score_moves(g, me, &moves, &mut sc);
        let lg = want_belief.then(|| {
            let mut out = vec![0f32; self.belief.n_out];
            self.belief.forward(&sc.z_buf, &mut out);
            out
        });
        (moves, sc.q_buf, lg)
    }

    /// What `first` comes to for the team `me` in a world, if afterwards everybody plays what the network likes best from
    /// their own seat: to the end, to where the rest can be solved, or for `cfg.plies` plays and then as the head judges
    /// that sees all hands. `past` is what the four seats remember of the plays so far; what comes after, a seat only
    /// catches up with when it has a choice.
    #[allow(clippy::too_many_arguments)]
    fn play_on(&self, world: &Game, first: &Move, me: u8, past: &[Memory; 4], cfg: &Search, solver: &mut Option<PooledSolver>, sc: &mut FastScratch) -> f32 {
        for (seat, past) in sc.seats.iter_mut().zip(past) {
            seat.h.copy_from_slice(&past.h);
            seat.c.copy_from_slice(&past.c);
            seat.gates.copy(&past.gates);
            seat.first.copy(&past.first);
        }
        sc.plays.clear();
        let mut seen = [0usize; 4];
        let mut g = world.clone();
        let mut next = first.clone();
        let mut judged: Option<f32> = None;
        for done in 1.. {
            if g.phase == Phase::Play {
                sc.plays.push(CompactHistMove::from_move(g.current, &next));
            }
            if !g.apply_fast(next) || !matches!(g.phase, Phase::Play | Phase::Return) {
                break;
            }
            let p = g.current;
            let sign = if team(p) == me { 1.0 } else { -1.0 };
            if cfg.leaf_cards > 0 && g.phase == Phase::Play && g.hands.iter().map(hand_count).sum::<u32>() <= cfg.leaf_cards {
                let s = solver.get_or_insert_with(|| PooledSolver::checkout(60_000, f64::INFINITY));
                if let Some(v) = s.leaf_value(&g, 60_000) {
                    return judged.unwrap_or(v * sign);
                }
            }
            let mut moves = g.legal_moves();
            let judge = cfg.plies > 0 && done >= cfg.plies && g.phase == Phase::Play && self.has_oracle();
            let mut choice = 0;
            if moves.len() > 1 || judge {
                let mut seat = std::mem::take(&mut sc.seats[p as usize]);
                for m in &sc.plays[seen[p as usize]..] {
                    seat.gates.follow(&self.w_hh, 0, &seat.h);
                    sc.gates.copy_from_slice(&seat.gates.of);
                    self.add_play(p, m, &mut sc.gates);
                    Self::lstm_step(&mut seat.h, &mut seat.c, &sc.gates);
                }
                seen[p as usize] = sc.plays.len();
                seat.first.follow(&self.state_mlp[0], self.s_in, &seat.h);
                encode_state(&g, p, &mut sc.s_buf);
                self.state_to_z(&seat.first.of, sc);
                choice = self.score_moves(&g, p, &moves, sc);
                sc.seats[p as usize] = seat;
            }
            if judge {
                let q = sc.q_buf[choice] * 3.0;
                let v = self.eval_oracle(&g, p, &moves[choice], q, sc) * sign;
                // once with each team to move, or nearly so
                match judged {
                    Some(before) => return 0.5 * (before + v),
                    None => judged = Some(v),
                }
            }
            next = moves.swap_remove(choice);
        }
        judged.unwrap_or_else(|| g.round_reward(me))
    }

    /// How well each world explains the last plays of the others: the log of how likely the network would have made them
    /// with the cards it gives them. What is public is worked out once for all worlds.
    fn smc_log_weights(
        &self,
        root: &Game,
        worlds: &[Game],
        me: u8,
        last_k: usize,
        temp_levels: f32,
        floor_prob: f32,
    ) -> Vec<f64> {
        let m_cnt = worlds.len();
        if m_cnt == 0 || last_k == 0 || root.history.is_empty() {
            return vec![0.0; m_cnt];
        }
        let Some(mut skel) = root.play_start() else {
            return vec![0.0; m_cnt];
        };
        skel.history.shrink_to_fit();
        skel.leads.clear();
        skel.leads.shrink_to_fit();
        let n = root.history.len();
        let mut keep = vec![false; n];
        let mut kept = 0usize;
        for i in (0..n).rev() {
            if kept >= last_k {
                break;
            }
            if root.history[i].0 != me {
                keep[i] = true;
                kept += 1;
            }
        }
        if kept == 0 {
            return vec![0.0; m_cnt];
        }

        // Precompute exact root-prefix LSTM trajectories AND public state_mlp[0] base (`460..1550 + h_lstm`) ONCE!
        struct Snap {
            actor: u8,
            chosen_mv: Move,
            skel_game: Game,
            played_since: Hand,
            mlp0_public: Vec<f32>,
        }
        let mut snaps: Vec<Snap> = Vec::with_capacity(kept);
        let l = self.l;
        let first = &self.state_mlp[0];
        let mut gates = vec![0f32; 4 * l];
        let mut s_pub = [0u8; STATE_DIM];

        for i in 0..n {
            let (p, ref mv) = root.history[i];
            if keep[i] {
                let (h, _) = self.remember(p, &root.history[..i], &mut gates);
                let mut ps = [0u8; 54];
                for t in 0..54 {
                    ps[t] = root.played[p as usize][t].saturating_sub(skel.played[p as usize][t]);
                }
                let clean_skel = skel.clone();
                encode_state(&clean_skel, p, &mut s_pub);
                let mut mlp0_pub = first.b.clone();
                // Bytes 460..1550 (played, counts, levels, finished, trick, tribute) are invariant across worlds!
                // (the v1.16 straight-flush bits after them describe the hand: private)
                first.add_bits(&s_pub[460..STATE_DIM_V1], 460, &mut mlp0_pub);
                first.add_sparse_f32(&h, self.s_in, &mut mlp0_pub);
                snaps.push(Snap {
                    actor: p,
                    chosen_mv: mv.clone(),
                    skel_game: clean_skel,
                    played_since: ps,
                    mlp0_public: mlp0_pub,
                });
            }
            if skel.current != p || !skel.apply_fast(mv.clone()) {
                break;
            }
        }
        if snaps.is_empty() {
            return vec![0.0; m_cnt];
        }

        let inv_temp = 3.0 / temp_levels.max(0.05);
        let min_lp = floor_prob.max(1e-4).ln() as f64;

        let mut sc = FastScratch::new(self);
        let mut skel_local: Vec<Game> = snaps.iter().map(|s| s.skel_game.clone()).collect();
        let mut out = Vec::with_capacity(m_cnt);
        for w in worlds {
            let mut logw = 0.0f64;
            for (si, sn) in snaps.iter().enumerate() {
                let p = sn.actor;
                let pu = p as usize;
                let mut hand_then = w.hands[pu];
                for t in 0..54 {
                    hand_then[t] += sn.played_since[t];
                }
                let moves = legal_moves(&hand_then, sn.skel_game.level, sn.skel_game.last_move.as_ref());
                if moves.len() <= 1 {
                    continue;
                }
                let chosen_idx = moves.iter().position(|x| {
                    x.kind == sn.chosen_mv.kind && x.key == sn.chosen_mv.key && x.cards == sn.chosen_mv.cards
                });
                let Some(ci) = chosen_idx else {
                    logw += min_lp;
                    continue;
                };
                let g_tmp = &mut skel_local[si];
                g_tmp.hands[pu] = hand_then;
                encode_state_private(g_tmp, p, &mut sc.s_buf);
                // Start from precomputed public + h_lstm base, add ONLY private bytes 0..460!
                let n0 = first.n_out;
                sc.mlp_a[..n0].copy_from_slice(&sn.mlp0_public);
                first.add_bits(&sc.s_buf[..460], 0, &mut sc.mlp_a[..n0]);
                first.add_bits(&sc.s_buf[STATE_DIM_V1..self.s_in], STATE_DIM_V1, &mut sc.mlp_a[..n0]);
                relu_inplace(&mut sc.mlp_a[..n0]);
                let mut prev_len = n0;
                for (idx, lin) in self.state_mlp[1..].iter().enumerate() {
                    if idx % 2 == 0 {
                        lin.forward(&sc.mlp_a[..prev_len], &mut sc.mlp_b[..lin.n_out]);
                        relu_inplace(&mut sc.mlp_b[..lin.n_out]);
                    } else {
                        lin.forward(&sc.mlp_b[..prev_len], &mut sc.mlp_a[..lin.n_out]);
                        relu_inplace(&mut sc.mlp_a[..lin.n_out]);
                    }
                    prev_len = lin.n_out;
                }
                if (self.state_mlp.len() - 1) % 2 == 0 {
                    sc.z_buf.copy_from_slice(&sc.mlp_a[..self.z_dim]);
                } else {
                    sc.z_buf.copy_from_slice(&sc.mlp_b[..self.z_dim]);
                }
                self.score_moves(g_tmp, p, &moves, &mut sc);

                let mut mx = f32::NEG_INFINITY;
                for &qv in &sc.q_buf {
                    let sv = qv * inv_temp;
                    if sv > mx {
                        mx = sv;
                    }
                }
                let mut sum_exp = 0.0f64;
                for &qv in &sc.q_buf {
                    sum_exp += ((qv * inv_temp - mx) as f64).exp();
                }
                let lp = (sc.q_buf[ci] * inv_temp - mx) as f64 - sum_exp.ln();
                logw += lp.max(min_lp);
            }
            out.push(logw);
        }
        out
    }

    /// How often each world is taken when `n` are drawn by weight, evenly spread.
    fn resample(logw: &[f64], n: usize, rng: &mut Rng) -> Vec<u32> {
        let top = logw.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
        let w: Vec<f64> = logw.iter().map(|&l| (l - top).exp()).collect();
        let sum: f64 = w.iter().sum();
        let (mut before, u) = (0.0, rng.uniform());
        // the points (u + k) / n that fall into each share of the whole
        w.iter()
            .map(|w| {
                let after = before + w / sum * n as f64;
                let taken = (after - u).ceil() - (before - u).ceil();
                before = after;
                taken as u32
            })
            .collect()
    }

    /// Deals of the hidden cards that fit what the one to move has seen, each with how often it counts, in no order:
    /// drawn by what the network believes about the hands, twice as many as wanted, and then chosen by how well they
    /// explain what the others have played last.
    pub fn worlds(&self, g: &Game, belief: &[f32], n: usize, recall: usize, rng: &mut Rng) -> Vec<(Game, u32)> {
        let weigh = recall > 0 && g.phase == Phase::Play && !g.history.is_empty();
        let drawn: Vec<Game> = (0..if weigh { 2 * n } else { n }).map(|_| g.determinize_belief(g.current, belief, rng)).collect();
        let times = if weigh { Self::resample(&self.smc_log_weights(g, &drawn, g.current, recall, 0.40, 0.04), n, rng) } else { vec![1; n] };
        let mut worlds: Vec<(Game, u32)> = drawn
            .into_iter()
            .zip(times)
            .filter(|w| w.1 > 0)
            .map(|(mut w, t)| {
                w.history = Vec::new();
                w.leads = Vec::new();
                (w, t)
            })
            .collect();
        rng.shuffle(&mut worlds);
        worlds
    }

    /// Plays any of the moves on in any world.
    fn player<'a>(&'a self, g: &Game, moves: &'a [Move], cfg: &'a Search) -> impl FnMut(&Game, &[usize]) -> Vec<f32> + 'a {
        let mut sc = FastScratch::new(self);
        let first = &self.state_mlp[0];
        let past: [Memory; 4] = std::array::from_fn(|seat| {
            let (h, c) = self.remember(seat as u8, &g.history, &mut sc.gates);
            Memory { gates: Sum::new(&self.b_lstm, &self.w_hh, 0, &h), first: Sum::new(&first.b, first, self.s_in, &h), h, c }
        });
        sc.seats = past.clone();
        let mut solver: Option<PooledSolver> = None;
        let me = team(g.current);
        move |world, tried| tried.iter().map(|&i| self.play_on(world, &moves[i], me, &past, cfg, &mut solver, &mut sc)).collect()
    }

    /// The best of the moves by playing on in sampled worlds, or `None` for the first choice of the network. `q` is what
    /// the network expects of each move, in levels.
    #[allow(clippy::too_many_arguments)]
    pub fn rollout_choose(&self, g: &Game, moves: &[Move], q: &[f32], belief: &[f32], cfg: &Search, deadline: f64, rng: &mut Rng) -> Option<usize> {
        let cands = cfg.candidates(q)?;
        let worlds = self.worlds(g, belief, cfg.worlds, cfg.recall, rng);
        let mut play = self.player(g, moves, cfg);
        cfg.compare(&worlds, &cands, q, deadline, |world, tried| Some(play(world, tried)))
    }

    /// Plays the candidates on in one likely deal after the other, and tells how often each deal counts and what they came
    /// to in it, in levels, for as long as `more` answers true.
    #[allow(clippy::too_many_arguments)]
    pub fn try_worlds(&self, g: &Game, moves: &[Move], cands: &[usize], belief: &[f32], cfg: &Search, rng: &mut Rng, mut more: impl FnMut(u32, &[f32]) -> bool) {
        let mut play = self.player(g, moves, cfg);
        for (world, times) in self.worlds(g, belief, cfg.worlds, cfg.recall, rng) {
            if !more(times, &play(&world, cands)) {
                break;
            }
        }
    }

    /// What each of the candidates comes to on average over `n` sampled worlds, to measure a search by.
    #[allow(clippy::too_many_arguments)]
    pub fn try_all(&self, g: &Game, moves: &[Move], cands: &[usize], belief: &[f32], cfg: &Search, n: usize, rng: &mut Rng) -> Vec<f64> {
        let mut play = self.player(g, moves, cfg);
        let mut sums = vec![0f64; cands.len()];
        for (world, times) in self.worlds(g, belief, n, cfg.recall, rng) {
            for (sum, v) in sums.iter_mut().zip(play(&world, cands)) {
                *sum += v as f64 * times as f64 / n as f64;
            }
        }
        sums
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `W x + b` as one would write it down.
    fn plain(l: &FastLin, x: &[f32]) -> Vec<f32> {
        assert_eq!(x.len(), l.n_in);
        (0..l.n_out)
            .map(|o| {
                let w = l.weights();
                l.b[o] + x.iter().enumerate().map(|(i, x)| x * l.scale[i] * w[i * l.n_out + o] as i8 as f32).sum::<f32>()
            })
            .collect()
    }

    fn layers(list: &[FastLin], mut x: Vec<f32>) -> Vec<f32> {
        for l in list {
            x = plain(l, &x).iter().map(|v| v.max(0.0)).collect();
        }
        x
    }

    /// The network without any of the shortcuts.
    fn slowly(net: &FastNet, g: &Game) -> Vec<f32> {
        let (me, l) = (g.current, net.l);
        let (mut h, mut c) = (vec![0f32; l], vec![0f32; l]);
        let n = g.history.len();
        for i in 0..net.hist_len {
            let mut x = vec![0f32; HIST_DIM];
            if let Some((p, m)) = (i + n).checked_sub(net.hist_len).map(|i| &g.history[i]) {
                for (t, k) in hand_from_cards(&m.cards).iter().enumerate() {
                    (0..*k as usize).for_each(|k| x[2 * t + k] = 1.0);
                }
                x[108 + m.kind as usize] = 1.0;
                x[120 + m.key as usize] = 1.0;
                x[136 + ((p + 4 - me) & 3) as usize] = 1.0;
            }
            let (a, b) = (plain(&net.w_ih, &x), plain(&net.w_hh, &h));
            // the sum of both biases is in `b_lstm`
            let gate = |k: usize| (a[k] - net.w_ih.b[k]) + (b[k] - net.w_hh.b[k]) + net.b_lstm[k];
            let sigmoid = |x: f32| 1.0 / (1.0 + (-x).exp());
            for k in 0..l {
                c[k] = sigmoid(gate(l + k)) * c[k] + sigmoid(gate(k)) * gate(2 * l + k).tanh();
                h[k] = sigmoid(gate(3 * l + k)) * c[k].tanh();
            }
        }
        let bits = |b: &[u8]| b.iter().map(|&b| b as f32).collect::<Vec<_>>();
        let mut s = [0u8; STATE_DIM];
        encode_state(g, me, &mut s);
        let z = layers(&net.state_mlp, [bits(&s[..net.s_in]), h].concat());
        g.legal_moves()
            .iter()
            .map(|m| {
                let mut a = [0u8; ACTION_DIM];
                encode_action(g, me, m, &mut a);
                let x = layers(&net.head, [z.clone(), bits(&a[..net.a_in])].concat());
                net.last.b + x.iter().zip(&net.last.w).map(|(x, w)| x * w).sum::<f32>()
            })
            .collect()
    }

    /// The shortcuts change next to nothing: what is lost by cutting the products to sixteen bits is a fifth of what the
    /// network lost when its weights became bytes.
    #[test]
    fn fast_is_right() {
        let net = crate::net::load(std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/../src/nets/brain.bin")).unwrap()).unwrap();
        let mut g = Game::new(8, Rules::default());
        let (mut compared, mut sum) = (0, 0f32);
        for i in 0.. {
            if g.phase != Phase::Play {
                break;
            }
            let (mut moves, q, _) = net.evaluate_game(&g, false);
            if i % 12 == 0 {
                for (a, b) in q.iter().zip(slowly(&net, &g)) {
                    assert!((a - b).abs() < 2e-2, "{a} {b}");
                    sum += (a - b).powi(2);
                    compared += 1;
                }
            }
            let best = (0..q.len()).max_by(|&a, &b| q[a].total_cmp(&q[b])).unwrap();
            g.apply(&moves.swap_remove(best)).unwrap();
        }
        let error = (sum / compared as f32).sqrt();
        assert!(compared > 40 && error < 5e-3, "{error} over {compared}");
    }

    #[test]
    fn exponentials_are_good_enough() {
        for i in -4000..4000 {
            let x = i as f32 / 50.0;
            assert!((exp(x) / x.exp() - 1.0).abs() < 3e-7 * (1.0 + x.abs()), "{x}");
            assert!((tanh(x) - x.tanh()).abs() < 2e-7 && (sigmoid(x) - 1.0 / (1.0 + (-x).exp())).abs() < 2e-7, "{x}");
        }
    }
}
