#!/bin/sh
# Packs the parts of the eggs: art/pack.sh <where wardrobe.py put them>/parts
# Needs gltf-transform (npx fetches it; nothing of it becomes part of the game).
set -e
out="$(dirname "$0")/../src/assets/parts"
for f in "$1"/*.glb; do
  ${GLTF_TRANSFORM:-npx -y @gltf-transform/cli@4} meshopt "$f" "$out/$(basename "$f")" --level medium --quantize-color 16 >/dev/null
done
