# Eggs, card back and icon: where things come from

Everything in `eggs.py`, `characters.py`, `portraits.py`, `icon.py` and `back.mjs` is computed there: shells, brushwork,
crystals, cracks, cloth, wool, straw, paper, the card back and the ace.

From Poly Haven, all CC0 (https://polyhaven.com/license), 2K, used only to light and to render; none of them is in the repository:

| File | Use |
| --- | --- |
| `symmetrical_garden_02_2k.hdr` (https://polyhaven.com/a/symmetrical_garden_02) | sky for the portraits and the icon |
| `studio_small_09_2k.hdr` (https://polyhaven.com/a/studio_small_09) | reflections on the golden egg |
| `dark_wood` diff, rough, nor_gl (https://polyhaven.com/a/dark_wood) | the table in the icon |

The print on the newspaper hat is set in ZCOOL QingKe HuangYou (SIL Open Font License), from the Google Fonts repository, kept in
`.cache/fonts`, and rendered into the texture as a picture.

To make them again, put the files (named `symmetrical_garden_02.hdr`, `studio_small_09.hdr`, `dark_wood_diff.jpg`,
`dark_wood_rough.jpg`, `dark_wood_nor_gl.jpg`) into a folder named by `GD_EGG_ASSETS`, then:

    node art/back.mjs
    blender -b -P art/characters.py                       # src/assets/world/eggs.glb
    blender -b -P art/portraits.py -- --what flat         # src/assets/eggs/*.webp
    blender -b -P art/icon.py -- --layers 1               # art/icon-*.png

Gold for the winner: base colour linear (1.0, 0.7, 0.3) = sRGB #ffda95, metalness 1, roughness 0.22.
