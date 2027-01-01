"""Writes the network of guandan-rl (MIT, see THIRD_PARTY_NOTICES.md) into the file the engine reads.

    uv run --with numpy scripts/pack-net.py <guandan-rl checkout> [checkpoint.pt] [out.bin]

Format, little endian: "GDNET1\\0\\0", u32 number of tensors, then for each u8 length and name, u8 dimensions,
u32 for each dimension, float16 values. The weights are stored in float16 to begin with, so nothing is lost.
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
keep = {k: np.asarray(v, np.float16) for k, v in checkpoint["state_dict"].items()
        if k.startswith(("lstm.", "state_mlp.", "head.", "belief.", "oracle_head."))}
with target.open("wb") as f:
    f.write(b"GDNET1\0\0" + struct.pack("<I", len(keep)))
    for name, a in keep.items():
        f.write(struct.pack("<B", len(name)) + name.encode() + struct.pack("<B", a.ndim) + struct.pack(f"<{a.ndim}I", *a.shape))
        f.write(a.astype("<f2").tobytes())
print(target, target.stat().st_size, {k: v.shape for k, v in keep.items()})
