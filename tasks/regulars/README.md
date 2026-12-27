# The Regulars kit

The lobby draws Summer, Haze, Orbit and the other wardrobe Regulars from
one set of parts. Each wardrobe recipe chooses a head, top, bottom, shoes,
four colours and an optional staff uniform. Pip uses a separate mesh part
and a painted sheet on the same skeleton.

The five players from `players.mjs` have different proportions and bind
poses. They keep their individual avatar files.

## Reuse a character

The [model inventory](../../frontend/public/models/LICENSE.md) lists the
CC0 Regulars models and textures. The [portrait folder](../../frontend/public/models/regulars/portraits)
contains a front and back view for each of the 19 characters and a preview
of Orange. Use the character's filename stem to match it to its VRM.
The public avatar picker, wardrobe tools and rendering code stay here.

## Rebuild the kit

Use the original “The Regulars · Oncyber wardrobe” page, with Playwright
and its headless Chromium available. The exporter runs the page offline,
blocks its network requests and collects every part at full detail.

```sh
cd tasks/regulars
node export-kit.mjs path/to/The-Regulars-Wardrobe.html
node export-kit.mjs path/to/The-Regulars-Wardrobe.html --check
```

The exporter writes four files in `frontend/public/models/regulars/`.

| File          | Contents                                                  |
| ------------- | --------------------------------------------------------- |
| `kit.glb`     | All the parts on a shared skeleton, stored as one mesh     |
| `fabric.ktx2` | Fabric folds, seams and shade ramp                         |
| `prints.ktx2` | Uniform print masks that select a dye for each shirt texel |
| `paint.ktx2`  | Pip's painted sheet                                        |

The exporter rebuilds each wardrobe avatar and compares every position,
normal, texture coordinate, bone, weight, index and texel with the avatar
file beside the kit. Use `--check` to report differences without writing.

## Format

`kit.glb` is a binary glTF file with a VRM 0 humanoid map, 52 bones and the
same bind pose as the wardrobe avatar files. Its mesh has the usual
`POSITION`, `NORMAL`, `TEXCOORD_0`, `JOINTS_0` and `WEIGHTS_0` attributes.
The extra `_PART` attribute uses four bytes per vertex.

| Byte   | Meaning                                                              |
| ------ | -------------------------------------------------------------------- |
| slot   | 0 body, 1 head, 2 top, 3 bottom, 4 shoe, 5 role (uniform), 6 figure  |
| choice | Which choice of that slot the vertex belongs to                      |
| dye    | Which of the sixteen dyes colours it, or 255 for the painted sheet   |
| cell   | Which cell of the fabric sheet its coordinates are in (one per cut)  |

A look makes one choice per slot. A vertex is visible if its choice
matches the look's choice for that slot. A recipe selects body 0, its
head, top, bottom and shoes, a role (0 for none) and figure 0. A standalone
figure uses 255 in the first five slots and its own number in the last.

The mesh's `extras.regulars` lists the label, slot, choice, vertex and
index ranges, bounds and fabric panels of every part. It also records the
dye names, sheet layout and figures.

A dyed vertex gets its colour from `tone(dye, shade)`. The shader multiplies
the fabric texel in the chosen cell by 255 / 128 to find `shade`. The dye's
alpha determines how strongly the shade affects the colour. Nonzero texels
in `prints.ktx2` override the shirt dye. Rows 0–399 hold Entrance, 400–799
hold Lemonade and 800–1199 hold Boats. See `tone` and `verify` in
`export-kit.mjs` for the wardrobe page's rules.

The final 64 rows of the avatar sheet hold a ramp of 96 texels in four
rows per dye. The shade goes from zero on the left to 1.32 on the right
(`shade = x * 1.32 / 95`). Each texel is `tone(dye, shade)` rounded. The kit
computes this ramp directly in the same rows.

## Rendering

In `frontend/features/regulars/`, `recipes.ts` and `dyes.ts` describe each
look. `kit.ts` reads the part table, `looks.ts` stores one texture row per
look, `wear.ts` selects its mesh and `material.ts` colours it. Tests rebuild
every wardrobe avatar from the kit to catch any differences from its file.

The lobby draws one batch per distinct set of parts. If the kit fails to
load, the lobby falls back to individual avatar files. Use `/dev/regulars`
in development to compare both versions side by side or check the draw
and triangle counts for a crowd. [Lobby scale](../../docs/lobby-scale.md)
explains how batching affects those counts.
