#!/bin/sh
# The shade of the leaves to WebP. Needs ImageMagick and cwebp.
set -e
cd "$(dirname "$0")/.."
from="${GUANDAN_RENDERS:-${GUANDAN_ASSETS:-$HOME/.cache/guandan-art}/renders}"
mkdir -p src/assets/world
if [ -f "$from/leaves.png" ]; then
  magick "$from/leaves.png" -virtual-pixel tile -blur 0x3 -depth 8 -colorspace Gray "$from/leaves-8.png"
  cwebp -quiet -m 6 -q 80 "$from/leaves-8.png" -o src/assets/world/leaves.webp
fi
