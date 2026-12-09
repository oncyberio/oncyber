# Assets

Rooms, items and skins made in the cloud, by an agent or a person, as
game-ready GLB files. Two ways in:

-   **Picture to 3D** (`photo`). One picture, made from a prompt or given,
    goes through an image model's perception maps (metric depth and surface
    normals, pixel-aligned) and comes back as a mesh in metres, standing on
    its floor. Good for a room you can walk into from one side, a backdrop,
    a diorama.
-   **Kit** (`kit`). Modular pieces (walls, floors, trims, props) written
    as boxes in a spec, as three.js scripts, or as any GLB, all sharing one **hotspot** material: an atlas of finished
    rectangles of the material, each face of each piece mapped onto the
    rectangle that fits it. Decals (leaks, grime, stains) go on top. Good
    for rooms, levels, sets of things that must match.

```sh
cd tasks/assets && npm ci
export FAL_KEY=...            # the hosted image models (see Setup)

node cli.mjs photo --prompt "a small tiled bathhouse, eye level, soft daylight" --out out/bathhouse --preview
node cli.mjs photo --image my-picture.png --out out/thing --background
node cli.mjs kit examples/bunker.json --out out/bunker --preview --ktx2
node cli.mjs preview out/bunker/room.glb          # views from inside
node cli.mjs ktx2 out/bathhouse/asset.glb         # writes asset.ktx2.glb
```

Every step saves what it made, and a rerun uses what is there: delete a
file to make it again. `photo --maps <dir>` rebuilds a mesh from saved
maps without calling a model; `kit --offline` builds geometry and the room
with stand-in maps. Tests: `npm test` (no network).

## Picture to 3D

1. **Picture**: `--prompt` (text to image) or `--image` (file or URL).
2. **Maps**: metric depth and surface normals from the perception model,
   at the picture's size. `--background` also asks for the scene with its
   foreground removed and builds it behind, so the holes behind objects
   are filled.
3. **Depth** (`src/hilbert.mjs`): the depth map stores metres as a walk
   along seven edges of the RGB cube, black (0 m) to white (infinitely
   far), through `f = 1 - (1 + d/10)^-2`. Decoding finds the nearest point
   on the walk; 8-bit maps keep about 1% at room distances.
4. **Camera and refine** (`src/perception.mjs`): one picture leaves the
   field of view and a depth offset unknown, and models disagree on which
   way a normal map's axes point. All three are found by making the depth
   map's shape agree with the normal map. Then a screened Poisson solve
   gives depth that follows the normals' fine shape, keeps the depth map's
   distances, and never smooths across a real step.
5. **Mesh** (`src/mesh.mjs`): a grid of the depth, cut where depth steps
   or a triangle is seen edge-on (no rubber sheets between a chair and the
   wall), turned so the floor it finds is `y = 0`.
6. **GLB** (`src/glb.mjs`): the picture as its texture, unlit by default
   (the picture already holds its light). With `--pbr` the room also
   answers to new light: the image editor gives the picture without its
   light (`albedo.png`) and a roughness map, the perception normals give
   the fine relief as a normal map (`src/surface.mjs`: each normal against
   the like-facing normals around it, so the mesh keeps the broad shape),
   and the picture itself stays as the light the room already has
   (emissive). Unlit engines draw the same picture; lit ones add to it.
   Welded and
   simplified to a quarter of its triangles within 2 mm per metre.

`report.json` gives the field of view, the floor's tilt, the camera
height, the size and the triangles.

## Kit

A spec (see `examples/bunker.json`) names the material, the pieces, the
room built from them and the decals:

```json
{
    "name": "bunker",
    "material": "worn board-formed concrete, tie holes, chipped edges",
    "pieces": [
        { "id": "wall", "box": [4, 3, 0.3], "bevel": 0.03 },
        {
            "id": "bench",
            "parts": [{ "box": [2, 0.12, 0.5], "at": [0, 0.45, 0] }]
        },
        { "id": "lamp", "glb": "pieces/lamp.glb" },
        { "id": "vent", "script": "pieces/vent.mjs" }
    ],
    "room": [{ "piece": "wall", "at": [0, 1.5, -4], "turn": 0 }],
    "decals": [
        {
            "what": "rust water leak",
            "on": "walls",
            "count": 4,
            "size": [0.9, 1.8],
            "anchor": "top"
        }
    ]
}
```

Metres, y up, `turn` in degrees about y. The steps:

1. **Atlas** (`src/atlas.mjs`): a layout of 14 rectangles on an 8 x 8 grid
   (a metre a cell at 2048 px) goes to the image editor with the material,
   and comes back as the base colour. The normal map comes from the
   perception model's normals of that base colour (a flat atlas seen
   head-on is a photo of a surface, so its camera-space normals are a
   tangent-space normal map, aligned to the pixel); its depth gives height,
   and height gives ambient occlusion. Roughness is asked for in words.
   Packed the glTF way: `orm.png` is occlusion, roughness, metalness.
2. **Hotspot UVs** (`src/hotspot.mjs`): each flat face is measured in its
   own frame (up the wall for walls) and takes the rectangle that fits its
   shape, then its size. A face much thinner or smaller than any rectangle
   takes a band or window of one at true density instead of the whole
   rectangle squeezed. Equal fits are picked between at random (seeded),
   so repeated pieces don't show the same patch.
3. **Pieces**: `box` and `parts` are chamfered boxes (`src/shapes.mjs`).
   `script` is a three.js module (`src/model.mjs`) whose default export
   gets `THREE` and a few helpers and returns a geometry, mesh or group:
   `box` (chamfered), `cut`, `fuse` and `common` (solid booleans), `join`,
   `at` (turn and move), `extrude` (an outline with holes, bevelled),
   `lathe`, `cylinder`, `tube` and `ball` (round shapes), `smooth` and
   `glow`. See `examples/pieces/vent.mjs` and `examples/props/`. The
   script writes only shape; UVs and normals come from the kit:

    - a flat face gets the atlas rectangle that fits it, along its own
      long side;
    - a round surface (the round helpers, or anything in `smooth`) is
      shaded smooth and takes one rectangle wrapped around it, clear of
      the rectangle's worn border;
    - a part in `glow(thing, color, strength)` emits light and takes no
      texture (a bulb, a screen): it becomes a second material.

    `glb` brings any model. `"metalness": 1` in the spec makes the whole
    material metal.

4. **Out**: `kit.glb` (every piece in a row, for looking at), `room.glb`
   (the room as one mesh, one draw call, plus decal quads 4 mm off their
   walls), `maps/`, `report.json` (sizes, triangles, how stretched the
   most stretched face is).

## Keeping materials

A material that came out well is kept, so a later kit, or another
project, uses it again without generating anything:

```sh
node cli.mjs material save out/bunker/maps --name "Bunker concrete" \
    --what "worn board-formed concrete" --tags concrete,wall
node cli.mjs material list
```

A spec then names it: `"material": "library:bunker-concrete"`. The
library is a plain folder (`--library <dir>`, or `ASSETS_LIBRARY`, or
`library/` here, which git ignores), one folder per material:
`material.json` (name, the words it was made from, texel density,
metalness, the models), the three maps as WebP (colour lossy, normals and
ORM near-lossless, about 4 to 8 MB together) and `preview.jpg`, a ball
and a block wearing it. `index.json` lists them all. Being only files, it
can be a repository of its own.

## Checking what came out

-   `--preview` (or `node cli.mjs preview <glb>`): a sheet of four views,
    from inside a room at eye height, `--around` a picture-built scene
    from near its camera, or `--object` around one thing on its own.
    Headless Chromium and the site's three.js.
-   `pnpm games:look <game> <file.glb>` from the repository root: the thing
    from six sides beside a 1.75 m visitor, with its size, triangles, draw
    calls and texture memory.

## Output for the site

GLB in metres, y up. Rooms made for Oncyber spaces load at 1.9 units a
metre (as the generated gallery rooms do). `--ktx2` (or the `ktx2`
command) compresses textures the way the site's upload step does: power
of two, colour and ORM in ETC1S, normal maps in UASTC, mipmapped, in
WebAssembly with no outside binary.

## Setup

-   Node 22. `npm ci` here.
-   `FAL_KEY` for the hosted image models (`src/models.mjs` lists them).
    In a cloud session the key can instead be a network secret on the
    environment for `queue.fal.run`; then set `FAL_KEY` to any value.
-   The network must reach `queue.fal.run` and the file hosts
    `v3.fal.media` and `v3b.fal.media`.
-   `preview` needs Playwright's Chromium (cloud sessions have it).
