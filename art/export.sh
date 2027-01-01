#!/bin/sh
# The plain pictures to WebP. Needs ImageMagick and cwebp.
set -e
cd "$(dirname "$0")/.."
from="${GUANDAN_RENDERS:-${GUANDAN_ASSETS:-$HOME/.cache/guandan-art}/renders}"
mkdir -p src/assets/places src/assets/world
for shape in wide full; do
  [ -f "$from/yard-$shape.png" ] && cwebp -quiet -m 6 -q 82 "$from/yard-$shape.png" -o "src/assets/places/yard-$shape.webp"
done
if [ -f "$from/leaves.png" ]; then
  magick "$from/leaves.png" -virtual-pixel tile -blur 0x3 -depth 8 -colorspace Gray "$from/leaves-8.png"
  cwebp -quiet -m 6 -q 80 "$from/leaves-8.png" -o src/assets/world/leaves.webp
  # the same shade as a dark film with alpha, for the page without 3D
  magick \( "$from/leaves-8.png" -resize 1000x1000 -negate \) -write mpr:a +delete \
    -size 1000x1000 xc:'#0c1420' mpr:a -alpha off -compose CopyOpacity -composite "$from/leaves-a.png"
  cwebp -quiet -m 6 -q 40 -alpha_q 60 "$from/leaves-a.png" -o src/assets/places/leaves.webp
fi
