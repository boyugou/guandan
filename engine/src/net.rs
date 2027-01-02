//! Reads the file that scripts/pack-net.py writes, and makes the network of it.

use crate::fastnet::{FastLin, FastNet, File, Last, WIDEST};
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

struct Reader<'a> {
    file: &'a File,
    at: usize,
}
impl<'a> Reader<'a> {
    /// Steps over so many bytes, and says where they begin.
    fn skip(&mut self, n: usize) -> Result<usize, String> {
        let at = self.at;
        self.at = at.checked_add(n).filter(|&end| end <= self.file.len()).ok_or("the network file is cut off")?;
        Ok(at)
    }
    fn take(&mut self, n: usize) -> Result<&'a [u8], String> {
        let at = self.skip(n)?;
        Ok(&self.file[at..self.at])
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

enum Tensor {
    Numbers(Vec<f32>),
    Weights { n_out: usize, n_in: usize, scale: Vec<f32>, at: usize },
}

pub fn load(mut bytes: Vec<u8>) -> Result<FastNet, String> {
    bytes.shrink_to_fit();
    let file = File::new(bytes);
    let mut r = Reader { file: &file, at: 0 };
    if r.take(8)? != b"GDNET2\0\0" {
        return Err("this is no network".into());
    }
    let count = r.word()?;
    let mut t: HashMap<Vec<u8>, Tensor> = HashMap::with_capacity(count);
    for _ in 0..count {
        let n = r.byte()?;
        let name = r.take(n)?.to_vec();
        let tensor = match r.byte()? {
            1 => {
                let n = r.word()?;
                Tensor::Numbers(r.take(n.checked_mul(2).ok_or("size")?)?.chunks_exact(2).map(half).collect())
            }
            2 => {
                let (n_out, n_in) = (r.word()?, r.word()?);
                if n_out.max(n_in) > WIDEST {
                    return Err("a layer is too wide".into());
                }
                let scale = r.take(4 * n_in)?.chunks_exact(4).map(|b| f32::from_le_bytes(b.try_into().unwrap())).collect();
                Tensor::Weights { n_out, n_in, scale, at: r.skip(n_out * n_in)? }
            }
            _ => return Err("an unknown kind of tensor".into()),
        };
        t.insert(name, tensor);
    }
    fn list(t: &mut HashMap<Vec<u8>, Tensor>, name: &str) -> Result<Vec<f32>, String> {
        match t.remove(name.as_bytes()) {
            Some(Tensor::Numbers(v)) => Ok(v),
            _ => Err(format!("the network has no {name}")),
        }
    }
    fn layer_of(t: &mut HashMap<Vec<u8>, Tensor>, file: &File, w: &str, b: &str) -> Result<FastLin, String> {
        let b = list(t, b)?;
        match t.remove(w.as_bytes()) {
            Some(Tensor::Weights { n_out, n_in, scale, at }) if b.len() == n_out => {
                Ok(FastLin { n_in, n_out, file: file.clone(), at, scale, b })
            }
            _ => Err(format!("the network has no {w}")),
        }
    }
    fn layer(t: &mut HashMap<Vec<u8>, Tensor>, file: &File, name: &str) -> Result<FastLin, String> {
        layer_of(t, file, &format!("{name}.weight"), &format!("{name}.bias"))
    }
    fn last(t: &mut HashMap<Vec<u8>, Tensor>, name: &str) -> Result<Last, String> {
        match list(t, &format!("{name}.bias"))?[..] {
            [b] => Ok(Last { w: list(t, &format!("{name}.weight"))?, b }),
            _ => Err(format!("{name} has more than one output")),
        }
    }
    fn norm(t: &mut HashMap<Vec<u8>, Tensor>, name: &str) -> Result<(Vec<f32>, Vec<f32>), String> {
        Ok((list(t, &format!("{name}.weight"))?, list(t, &format!("{name}.bias"))?))
    }
    let w_ih = layer_of(&mut t, &file, "lstm.weight_ih_l0", "lstm.bias_ih_l0")?;
    let w_hh = layer_of(&mut t, &file, "lstm.weight_hh_l0", "lstm.bias_hh_l0")?;
    let state_mlp = vec![layer(&mut t, &file, "state_mlp.0")?, layer(&mut t, &file, "state_mlp.2")?];
    let head = [0, 2, 4, 6].iter().map(|i| layer(&mut t, &file, &format!("head.0.{i}"))).collect::<Result<_, _>>()?;
    let head_last = last(&mut t, "head.1")?;
    let belief = layer(&mut t, &file, "belief")?;
    let ora_fc0 = layer(&mut t, &file, "oracle_head.fc0")?;
    let ora_ln0 = norm(&mut t, "oracle_head.ln0")?;
    let ora_fc1 = layer(&mut t, &file, "oracle_head.fc1")?;
    let ora_ln1 = norm(&mut t, "oracle_head.ln1")?;
    let ora_fc2 = last(&mut t, "oracle_head.fc2")?;
    drop(t);
    let mut net = FastNet::new(HISTORY, w_ih, w_hh, state_mlp, head, head_last, belief)?;
    net.set_oracle(ora_fc0, ora_ln0, ora_fc1, ora_ln1, ora_fc2)?;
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
