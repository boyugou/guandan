#!/bin/sh
# Packs the shapes, for the parts of the eggs: art/pack.sh <where wardrobe.py put them>/parts
# and for places, where bake.py has put them: art/pack.sh src/assets/world yard lamp, once after each bake
# Needs gltf-transform (npx fetches it; nothing of it becomes part of the game).
set -e
here="$(dirname "$0")/../src/assets"
pack() { ${GLTF_TRANSFORM:-npx -y @gltf-transform/cli@4} meshopt "$@" --level medium >/dev/null; }
if [ $# -gt 1 ]; then
  from="$1"
  shift
  # a picture of 4096 points needs more than the usual 12 bits to say where on it one is
  for name; do pack "$from/$name.glb" "$here/world/$name.glb" --quantize-position 16 --quantize-texcoord 16; done
else
  for f in "$1"/*.glb; do
    pack "$f" "$here/parts/$(basename "$f")" --quantize-color 16
    node "$(dirname "$0")/far.mjs" "$here/parts/$(basename "$f")"
  done
fi
