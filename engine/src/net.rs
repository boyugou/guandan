//! Reads the file that scripts/pack-net.py writes, and makes the network of it.

use crate::fastnet::FastNet;
use std::collections::HashMap;

fn half(h: u16) -> f32 {
    let sign = ((h >> 15) as u32) << 31;
    let exp = ((h >> 10) & 31) as u32;
    let frac = (h & 1023) as u32;
    match exp {
        0 => f32::from_bits(sign | (frac as f32 / 16_777_216.0).to_bits()),
        31 => f32::from_bits(sign | 0x7F80_0000 | frac << 13),
        _ => f32::from_bits(sign | (exp + 112) << 23 | frac << 13),
    }
}

struct Reader<'a>(&'a [u8]);
impl<'a> Reader<'a> {
    fn take(&mut self, n: usize) -> Result<&'a [u8], String> {
        if n > self.0.len() {
            return Err("the network file is cut off".into());
        }
        let (a, b) = self.0.split_at(n);
        self.0 = b;
        Ok(a)
    }
    fn byte(&mut self) -> Result<usize, String> {
        Ok(self.take(1)?[0] as usize)
    }
    fn word(&mut self) -> Result<usize, String> {
        Ok(u32::from_le_bytes(self.take(4)?.try_into().unwrap()) as usize)
    }
}

type Tensor = (Vec<usize>, Vec<f32>);
type Layer = (Vec<f32>, Vec<f32>, usize, usize);

/// How many plays back the network was trained to look (`hist_len` of its configuration).
const HISTORY: usize = 96;

pub fn load(bytes: &[u8]) -> Result<FastNet, String> {
    let mut r = Reader(bytes);
    if r.take(8)? != b"GDNET1\0\0" {
        return Err("this is no network".into());
    }
    let mut t: HashMap<String, Tensor> = HashMap::new();
    for _ in 0..r.word()? {
        let n = r.byte()?;
        let name = String::from_utf8(r.take(n)?.to_vec()).map_err(|e| e.to_string())?;
        let dims = r.byte()?;
        let shape: Vec<usize> = (0..dims).map(|_| r.word()).collect::<Result<_, _>>()?;
        let size = shape.iter().try_fold(2usize, |a, &b| a.checked_mul(b)).ok_or("size")?;
        let values = r.take(size)?.chunks_exact(2).map(|c| half(u16::from_le_bytes([c[0], c[1]]))).collect();
        t.insert(name, (shape, values));
    }
    let mut take = |name: &str| t.remove(name).ok_or_else(|| format!("the network has no {name}"));
    let (_, w_ih) = take("lstm.weight_ih_l0")?;
    let (shape, w_hh) = take("lstm.weight_hh_l0")?;
    let (_, mut b) = take("lstm.bias_ih_l0")?;
    for (a, x) in b.iter_mut().zip(take("lstm.bias_hh_l0")?.1) {
        *a += x;
    }
    let mut layer = |name: &str| -> Result<Layer, String> {
        let (s, w) = take(&format!("{name}.weight"))?;
        let (_, b) = take(&format!("{name}.bias"))?;
        Ok((w, b, s[0], s[1]))
    };
    let state = vec![layer("state_mlp.0")?, layer("state_mlp.2")?];
    let mut head = vec![];
    for i in [0, 2, 4, 6] {
        if let Ok(l) = layer(&format!("head.0.{i}")) {
            head.push(l);
        }
    }
    head.push(layer("head.1")?);
    let belief = layer("belief")?;
    let oracle = (layer("oracle_head.fc0")?, layer("oracle_head.fc1")?, layer("oracle_head.fc2")?);
    let (ln0, ln1) = ((take("oracle_head.ln0.weight")?.1, take("oracle_head.ln0.bias")?.1), (take("oracle_head.ln1.weight")?.1, take("oracle_head.ln1.bias")?.1));
    let mut net = FastNet::new(shape[1], HISTORY, w_ih, w_hh, b, state, head, Some(belief))?;
    net.set_oracle(oracle.0, ln0, oracle.1, ln1, oracle.2)?;
    Ok(net)
}

#[cfg(test)]
mod tests {
    #[test]
    fn half_precision() {
        for (h, f) in [(0x3C00, 1.0), (0xC000, -2.0), (0x0001, 2f32.powi(-24)), (0x3555, 0.333_251_95), (0, 0.0), (0x7BFF, 65504.0)] {
            assert_eq!(super::half(h), f);
        }
    }
}
