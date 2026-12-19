# The Regulars kit

The Regulars (Summer, Haze, Orbit, ... and the park's staff) are recipes: a
head, a top, a bottom, shoes, four colours and sometimes a uniform. They are
designed in the wardrobe page ("The Regulars · Oncyber wardrobe"), which
holds the shape of every choice and can write one avatar file per recipe.

This tool asks that page, with the page's own code, for every part at full
detail and writes them once, so that every Regular on screen can be drawn
together from one mesh:

```sh
cd tasks/regulars
npm install            # playwright, to run the page headless
node export-kit.mjs path/to/The-Regulars-Wardrobe.html
node export-kit.mjs path/to/The-Regulars-Wardrobe.html --check
```

It writes into `frontend/public/models/regulars/`:

| File          | What it holds                                                 |
| ------------- | ------------------------------------------------------------- |
| `kit.glb`     | Every part of every choice on the one skeleton, as one mesh   |
| `fabric.ktx2` | The shared grey fabric sheet: folds, seams and the shade ramp |
| `prints.ktx2` | Where a uniform paints another dye over the shirt             |
| `paint.ktx2`  | The painted sheet of a figure that is not a recipe (Pip)      |

Then it rebuilds each named Regular from kit and recipe and compares the
result with the avatar file beside the kit: every position, normal, sheet
coordinate, bone, weight and index, and every texel of the sheet. `--check`
writes nothing and fails if the files on disk are not what the page builds.

The page runs offline: every request it makes is refused.

## The format

`kit.glb` is a glTF binary that also loads as a VRM 0 avatar (the Regulars'
52 bones, bind pose and humanoid map), so anything that reads the avatar
files reads the kit's skeleton the same way. Its one mesh is the union of
all parts. Each vertex has the usual `POSITION`, `NORMAL`, `TEXCOORD_0`,
`JOINTS_0` and `WEIGHTS_0`, exactly as in the avatar files, and `_PART`,
four bytes:

| Byte   | Meaning                                                              |
| ------ | -------------------------------------------------------------------- |
| slot   | 0 body, 1 head, 2 top, 3 bottom, 4 shoe, 5 role (uniform), 6 figure  |
| choice | Which choice of that slot the vertex belongs to                      |
| dye    | Which of the sixteen dyes colours it, or 255: read the painted sheet |
| cell   | Which cell of the fabric sheet its coordinates are in (one per cut)  |

A look is seven choices, one per slot. A vertex is drawn when its look's
choice for the vertex's slot is the vertex's choice. A recipe is body 0,
its head, top, bottom and shoe, a role (0 for none) and figure 0. A figure
wears 255 in the first five and its own number last.

The mesh's `extras.regulars` lists every part (label, slot, choice, vertex
and index range, bounds, fabric panels), the dye names, the sheet layout
and the figures.

A dyed vertex's colour is `tone(dye, shade)`: `shade` is the fabric texel
at its coordinates in its cell, times 255 / 128; `dye` is one of the look's
sixteen colours, whose alpha says how strongly shade acts. For a look with
a uniform, `prints.ktx2` names the dye that replaces the shirt's where it
is not zero (rows 0 to 399 Entrance, 400 to 799 Lemonade, 800 to 1199
Boats). The rules are the page's own; `export-kit.mjs` holds them in
`tone` and `verify`.

The last 64 rows of an avatar file's sheet are not fabric but a ramp: one
band of four rows per dye, 96 texels wide, running from no shade at the
left to 1.32 at the right (`shade = x * 1.32 / 95`). Each texel is
`tone(dye, shade)` rounded. The kit's fabric sheet keeps the same rows, and
code that colours from the kit computes the ramp there instead of reading
it, so the two agree to the texel.

## Drawing them together

`frontend/features/regulars/` is that format in the app: the recipes and
their dyes (`recipes.ts`, `dyes.ts`), the kit's table (`kit.ts`), one row
per look on screen (`looks.ts`), the mesh of one look (`wear.ts`) and
the material that colours it (`material.ts`). Its tests rebuild
every avatar file from the kit, vertex for vertex and texel for texel, so
a kit and the files beside it cannot drift apart unnoticed.

The lobby draws the Regulars from the kit in one batch for each set of
parts on screen, from a mesh cut to those parts (`wear.ts`). It can also
draw them all in one batch, whatever they wear, folding away what each
does not; [docs/lobby-scale.md](../../docs/lobby-scale.md) says what each
costs. The avatar files stay: they are what every other reader loads, and
what the lobby falls back to if the kit does not load. `/dev/regulars`
shows each file beside the same Regular drawn from the kit, and the kit
drawn both ways.
