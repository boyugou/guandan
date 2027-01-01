//! Reads the file that scripts/pack-net.py writes, and makes the network of it.

use crate::fastnet::{FastNet, Layer};
use std::collections::HashMap;

/// A number in half precision, two bytes.
#[inline]
pub fn half(b: &[u8]) -> f32 {
    let h = u16::from_le_bytes([b[0], b[1]]);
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

/// How many plays back the network was trained to look (`hist_len` of its configuration).
const HISTORY: usize = 96;

pub fn load(bytes: &[u8]) -> Result<FastNet, String> {
    let mut r = Reader(bytes);
    if r.take(8)? != b"GDNET1\0\0" {
        return Err("this is no network".into());
    }
    // the weights stay where they are until they go to their place: the file is as large as all the rest of the page
    let mut t: HashMap<&[u8], (Vec<usize>, &[u8])> = HashMap::new();
    for _ in 0..r.word()? {
        let n = r.byte()?;
        let name = r.take(n)?;
        let dims = r.byte()?;
        let shape: Vec<usize> = (0..dims).map(|_| r.word()).collect::<Result<_, _>>()?;
        let size = shape.iter().try_fold(2usize, |a, &b| a.checked_mul(b)).ok_or("size")?;
        t.insert(name, (shape, r.take(size)?));
    }
    let take = |name: &str| t.get(name.as_bytes()).ok_or_else(|| format!("the network has no {name}"));
    let list = |name: &str| -> Result<Vec<f32>, String> { Ok(take(name)?.1.chunks_exact(2).map(half).collect()) };
    let layer_of = |w: &str, b: &str| -> Result<Layer, String> {
        let (shape, w) = take(w)?;
        let b = list(b)?;
        match shape[..] {
            [n_out, n_in] if b.len() == n_out => Ok(Layer { w, b, n_out, n_in }),
            _ => Err("a layer has the wrong shape".into()),
        }
    };
    let layer = |name: &str| layer_of(&format!("{name}.weight"), &format!("{name}.bias"));
    let mut head: Vec<Layer> = [0, 2, 4, 6].iter().filter_map(|i| layer(&format!("head.0.{i}")).ok()).collect();
    head.push(layer("head.1")?);
    let norm = |name: &str| -> Result<_, String> { Ok((list(&format!("{name}.weight"))?, list(&format!("{name}.bias"))?)) };
    let mut net = FastNet::new(
        HISTORY,
        layer_of("lstm.weight_ih_l0", "lstm.bias_ih_l0")?,
        layer_of("lstm.weight_hh_l0", "lstm.bias_hh_l0")?,
        vec![layer("state_mlp.0")?, layer("state_mlp.2")?],
        head,
        layer("belief")?,
    )?;
    net.set_oracle(layer("oracle_head.fc0")?, norm("oracle_head.ln0")?, layer("oracle_head.fc1")?, norm("oracle_head.ln1")?, layer("oracle_head.fc2")?)?;
    Ok(net)
}

#[cfg(test)]
mod tests {
    #[test]
    fn half_precision() {
        for (h, f) in [(0x3C00, 1.0), (0xC000, -2.0), (0x0001, 2f32.powi(-24)), (0x3555, 0.333_251_95), (0, 0.0), (0x7BFF, 65504.0)] {
            assert_eq!(super::half(&u16::to_le_bytes(h)), f);
        }
    }
}
