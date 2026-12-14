# Your own models

Most of a game's things are three.js code ([shapes.md](shapes.md)). A thing
made somewhere else, such as a scan, a generated model or a scene exported
from a modelling tool, is a model file the game carries. This page says how
to carry one, how it is loaded, and what the build does to it.

## What the build makes light, and what it does not

Every build (so `oncyber check` and `oncyber publish` too) makes each
`.glb` light on your machine, before anything is uploaded: textures become
KTX2 and meshes are compressed, and a line is printed for each model.
Nothing is compressed on Oncyber's side after a publish, so what the check
measured is what visitors get.

Loose files are shipped as they are: a picture, a sound, a video. Keep
them small yourself; the check names each heavy one with the way to make
it light (`SCENE_HEAVY_FILE`, [scene-profile.md](scene-profile.md)). A
texture is lightest on its model, where the build makes it KTX2.

## The short version

A thing made elsewhere (a scan, a generated model, an exported scene) is a
`.glb` in `public/` and is loaded through the host, never fetched by the
game:

1. Put it in `public/models/<name>.glb`. List `"models/<name>.glb"` in
   `game.json` → `runtime.assets` and add `"assets"` to
   `runtime.capabilities`.
2. Credit it: `{ "origin": "own", "files": ["models/<name>.glb"] }` in
   `credits` if you made it yourself, else its author and licence. A model
   from an AI generator trained on other people's work is not own-made:
   credit where it came from (`docs/games/credits.md`).
3. Load it with the models kit, once the renderer exists:

```js
import { createModelLoader } from "@oncyber/kit-models";

const models = createModelLoader(renderer); // in prepare()
const bytes = await services.asset("models/fountain.glb", signal);
const { scene: fountain } = await models.parse(bytes);
world.add(fountain);
models.dispose(); // in dispose()
```

-   **The build makes it light.** `oncyber build` (so `check` and
    `publish` too) rewrites every `.glb` in the build in place: colour
    textures become KTX2 ETC1S, data maps (normal, roughness, occlusion)
    KTX2 UASTC, sizes padded to a multiple of 4; meshes are quantized and
    compressed with meshopt. Node names and attributes are kept. It
    prints a line per model (`models: models/fountain.glb 139 KB -> 24 KB
(1 texture to KTX2, meshes compressed)`). Only the models kit (or a
    GLTFLoader with the same KTX2 loader and meshopt decoder) can read
    the result.
-   Export `.glb`, uncompressed: a `.gltf` is kept as it is with a
    warning, and a Draco model fails the build (the frame cannot run a
    Draco decoder). Textures over 4096 on a side get a warning.
-   The starter's `src/host.js` already answers `services.asset()` from
    the build; the runtime refuses a path not in `runtime.assets`.
-   `npx oncyber look public/models/<name>.glb` shows it before you
    place it.

## Carry it

1. Put the file in the game's `public/` folder: `public/models/statue.glb`.
   Vite copies `public/` to the build's root, so its path in the build is
   `models/statue.glb`.
2. In `game.json`, list that path in `runtime.assets` and add `"assets"` to
   `runtime.capabilities`:

    ```json
    "runtime": {
        "capabilities": ["assets", "avatar", "audio"],
        "assets": ["models/statue.glb"]
    }
    ```

3. Credit it in `credits` ([credits.md](credits.md)): a file you made is
   `{ "origin": "own", "files": ["models/statue.glb"] }`; someone else's
   needs its author, source and licence.

## Load it

A game never fetches its own files: it asks its host with
`services.asset(path)`, which hands back the bytes of a listed path and
refuses any other (`ASSET_NOT_DECLARED`). The starter's `src/host.js`
answers it from the build. Turn the bytes into a model with the models kit:

```js
import { createModelLoader } from "@oncyber/kit-models";

// in prepare(), once the renderer exists
const models = createModelLoader(renderer);
const bytes = await services.asset("models/statue.glb", signal);
const gltf = await models.parse(bytes); // three.js GLTF: scene, animations
world.add(gltf.scene);

// in dispose()
models.dispose();
```

`models.ktx2` is the same KTX2 loader for the avatar kit
(`loadVRM(bytes, { ktx2: models.ktx2 })`) and for a loose `.ktx2` texture.
`models.gltf` is the GLTFLoader, for a plugin of your own.
A game with avatars and no models of its own needs only the KTX2 loader:
`createKTX2Loader(renderer)` from the same kit. Make one of either per
game, not both: each starts its own transcoder.

The kit carries three's KTX2 transcoder into the game's build: a game's
frame runs no script from anywhere else, so a transcoder on a CDN would be
refused.

## What the build does to it

`oncyber build`, and so `oncyber check` and `oncyber publish`, rewrites every
`.glb` in `dist/` in place, under the same name:

| Part     | Becomes                                                                    | Why                                                                     |
| -------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Textures | KTX2 with mipmaps, each side a multiple of 4 (resampled if it was not)     | A fraction of the bytes on the graphics card, no stutter as they upload |
| Meshes   | Copies merged, unused data dropped, vertices quantized, meshopt-compressed | Smaller to download, decoded in a few milliseconds                      |

Colour maps (base colour, emissive, sheen colour, specular colour) become
ETC1S, stored sRGB. Every other map holds data, not colour (normal,
metallic-roughness, occlusion, clearcoat, sheen roughness, transmission,
thickness): it becomes UASTC, stored linear, so three reads its values as
they were.

What the build keeps, because a game may look it up by name: empty nodes
(spawn points, markers), every vertex attribute (a second UV set, vertex
colours), and every material, even two that look the same.

It prints one line per model:

```
models: models/statue.glb 3.4 MB -> 610 KB (4 textures to KTX2, meshes compressed)
```

-   What a model already has is kept: meshopt meshes stay as they are,
    KTX2 textures too, and only the rest is made light. Building twice
    changes nothing.
-   A `.gltf` is kept as it is, with a warning: export `.glb` to have it
    made light. (Rewriting a `.gltf` would split it into files the game
    does not list.)
-   A Draco-compressed model fails the build: a game's frame cannot run a
    Draco decoder. Export it again without Draco compression and let the
    build compress it.
-   A texture over 4096 pixels on a side gets a warning: phones may refuse
    it. Scale it down before you export.
-   Only a loader with the KTX2 and meshopt decoders reads the result: the
    models kit, or your own GLTFLoader given `models.ktx2` and three's
    `MeshoptDecoder`.
-   To keep the files exactly as they are, build with
    `oncyberGame({ models: false })` in `vite.config.js`, and say why in
    `BRIEF.md`.

The scene profile ([scene-profile.md](scene-profile.md)) reports what the
textures cost on the graphics card once the game runs.
