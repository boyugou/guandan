# Material for the places

Everything that lies on the tables is modelled in `things.py`, but for what is listed here. All of it is CC0
(public domain). `fetch.py` downloads it into `$GUANDAN_ASSETS`; none of it is in the repository, only pictures
and baked light made with it.

| What | Used for | From |
| --- | --- | --- |
| Wood Planks | table of the yard | https://polyhaven.com/a/wood_planks |
| Wood Table 001 | table under the lamp | https://polyhaven.com/a/wood_table_001 |
| Concrete Floor Worn 001 | stone table at the lake | https://polyhaven.com/a/concrete_floor_worn_001 |
| Rough Linen | red cloth of the feast | https://polyhaven.com/a/rough_linen |
| Lantern 01 | storm lantern under the lamp | https://polyhaven.com/a/Lantern_01 |
| Chinese Garden | sky light of the yard and the lake | https://polyhaven.com/a/chinese_garden |
| Shady Patch | sky light of the yard from above (2D) | https://polyhaven.com/a/shady_patch |
| Hansaplatz | a little light of the night under the lamp and in the market | https://polyhaven.com/a/hansaplatz |
| Lythwood Room | room light of the feast and of the train | https://polyhaven.com/a/lythwood_room |
| Natural Walnut Veneer | table on the train | https://polyhaven.com/a/natural_walnut_veneer |
| Weathered Brown Planks | table by the stove | https://polyhaven.com/a/weathered_brown_planks |
| Sunflowers | sky light on the train | https://polyhaven.com/a/sunflowers |
| Snowy Park 01 | sky light by the stove and above the clouds | https://polyhaven.com/a/snowy_park_01 |
| Leaf Set 006, 007, 008 | fallen leaves | https://ambientcg.com/view?id=LeafSet006, LeafSet007, LeafSet008 |

Licences: https://polyhaven.com/license and https://docs.ambientcg.com/license/

To make the files again:

```sh
export GUANDAN_ASSETS=~/guandan-assets
python3 art/fetch.py
blender -b -P art/world.py -- yard bake --samples 128     # also lamp, feast, lake, and those below
art/pack.sh src/assets/world yard                       # packs the shapes, once after each bake
blender -b -P art/outside.py                            # the land behind the train, before its bake
blender -b -P art/summit.py -- --samples 192           # what is seen from the mountain, before that place is baked
blender -b -P art/behind.py -- stove                     # also desk, market, yard and flock, lake and fleet, lamp, feast: what is seen behind the table, before the place is baked
blender -b -P art/shadows.py -- leaves --samples 1024
blender -b -P art/places.py -- yard wide                  # also full
art/export.sh                                             # pictures to WebP
uv run --no-project --with pillow --with numpy art/phone.py   # the smaller files for phones, whenever yard.glb or faces.webp has changed
```

# The voices

Made by `art/voices.py`, which tells how. Casting, tempers and takes are too large for the repository and are kept outside of it, in the folder `$GUANDAN_VOICES`, together with the environment and the models. It must be one that survives a restart, not a temporary one: the first set was lost that way on 2027-01-01.

Nothing is lost for good: `art/voices.json` names the take of each clip, and the seed follows from it. `voices.py recall` made all 776 clips of the eight voices again on 2027-01-02. Each voice was compared with its shipped file by `alike`: 0.991 to 0.997 in the middle, 0.91 for the least alike clip, and the same lengths.

A new line: write it in `src/lang/zh.phrases.ts` and, with its mood, at the same place in `PHRASES` in `art/voices.py`. Then `takes --lines say37 --count 5`, `judge`, `third` and `pack`, one command after the other, so that only one of the large models is in memory, and each through `node scripts/slots.mjs`. `--most 150` ends a command after so many clips; given again, it goes on.
