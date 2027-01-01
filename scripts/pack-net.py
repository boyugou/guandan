"""Writes the network of guandan-rl (MIT, see THIRD_PARTY_NOTICES.md) into the file the engine reads.

    uv run --with numpy scripts/pack-net.py <guandan-rl checkout> [checkpoint.pt] [out.bin]

Format, little endian: "GDNET2\\0\\0", u32 number of tensors, then for each u8 length and name, u8 kind, and
  kind 1, biases and the like: u32 how many, float16 values;
  kind 2, weights: u32 outputs, u32 inputs, a float32 scale for each input, then for each input one int8 for each
  output. A weight is the int8 times the scale of its input; the largest of an input is 127. With a scale for each
  output instead, the file packs a little smaller, but one move in four is another one.
"""
import struct
import sys
from pathlib import Path

import numpy as np

here = Path(__file__).resolve().parent.parent
repo = Path(sys.argv[1])
source = Path(sys.argv[2]) if len(sys.argv) > 2 else repo / "python/guandan/models/guandan-medium.pt"
target = Path(sys.argv[3]) if len(sys.argv) > 3 else here / "src/nets/brain.bin"
sys.path.insert(0, str(repo / "python/guandan"))
from ptload import load_pt  # noqa: E402

checkpoint = load_pt(str(source))
print(checkpoint.get("config"))
keep = {k: np.asarray(v, np.float32) for k, v in checkpoint["state_dict"].items()
        if k.startswith(("lstm.", "state_mlp.", "head.", "belief.", "oracle_head."))}
with target.open("wb") as f:
    f.write(b"GDNET2\0\0" + struct.pack("<I", len(keep)))
    for name, a in keep.items():
        f.write(struct.pack("<B", len(name)) + name.encode())
        if a.ndim == 2 and a.shape[0] > 1:
            scale = np.maximum(np.abs(a).max(0), 1e-9).astype(np.float32) / np.float32(127)
            f.write(struct.pack("<BII", 2, *a.shape) + scale.astype("<f4").tobytes())
            f.write(np.clip(np.rint(a / scale), -127, 127).astype(np.int8).T.tobytes())
        else:
            f.write(struct.pack("<BI", 1, a.size) + a.astype("<f2").tobytes())
print(target, target.stat().st_size, {k: v.shape for k, v in keep.items()})
