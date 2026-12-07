# World mods

Custom code for individual worlds, kept out of the shared engine.

```
worldMods/
  index.ts        registry: slug -> lazily imported mod, applyWorldMod() and
                  applyWorldRoom()
  types.ts        WorldMod hooks and the context the engine passes them
  roomFiles.ts    rebuilt room files by slug, and the ?worldmod=0 switch
  paintedSky/     reusable technique: draw a sky as instanced brush strokes
  roomMaterials/  reusable technique: read roughness from the colour texture
  boat/           reusable technique: a boat visitors can drive, on a swell
  lowPoly/        reusable technique: flat-coloured faceted meshes made in code
  worlds/<slug>/  one folder per world: index.ts default-exports a WorldMod,
                  plus that world's own data
```

The space loaders make two calls, and nothing else in the engine knows
which worlds have mods:

-   `applyWorldMod(slug, { background, mobile })` after the sky is built
    (`kits/classic` and `kits/kitbash`) runs the mod's `onBackground`.
-   `applyWorldRoom(slug, { space, model, colliders, animations, mixer, ... })`
    once the room is in the scene and before visitors can walk
    (`kits/classic`) runs its `onRoom`. This is the place to change
    materials, colliders and animations, or add things to the world. The
    hook may return a function that undoes its work; it runs when the space
    is disposed.

A world can also have a rebuilt room file (`roomFiles.ts`, built by
`tasks/world-optimize`). `selectRoomModelSource` serves it in place of the
world's own file to browsers with KTX2 support, for as long as the world
still lists the file it was built from; the world's own files stay the
fallback. The editor and the uploader always work on the author's file.

`?worldmod=0` opens any world as its author made it: no rebuilt file, no
hooks. Use it to compare.

Rules for a mod:

-   Each world's mod is its own chunk, loaded only when that world opens.
    `roomFiles.ts` is read before any world code loads, so it holds only
    file names and sizes.
-   Hooks run after the engine's own work and must leave the world as it was
    if they fail (`applyWorldMod` and `applyWorldRoom` catch and log).
-   A room hook must not depend on the rebuilt file being the one that
    loaded: check that what it needs is there.
-   Reusable techniques go in their own folder next to `worlds/`, so other
    worlds can use them with their own data.
-   Static files go in `public/world-mods/<slug>/`.

Worlds today:

-   `thestarrynight_skydome`: the sky is repainted as brush strokes
    (`paintedSky`, stroke file built by `tasks/painted-sky`). Compare before and
    after at `/dev/painted-sky` (development only).
-   `kongtopia_final`: a rebuilt room file (14.1 MB to 6.6 MB, 726 visible
    draws to 551); roughness read from the colour textures instead of 26
    extra maps; the sky drawn in code (`neonSky.ts`); and a bay to cross
    (`harbour.ts`): open water with a swell out to the horizon, a city
    built in code on a ring of coast 900 units out where the sky image had
    a painted skyline (`neonCity.ts`, one mesh, one draw), a lit channel to
    it, and a speedboat at a pier. The fog fades to the sky's own horizon
    colour and reaches to the far shore. The wall that kept visitors on the
    dock is named `Boat_Gate_Col` in the rebuilt file, so the boat is only
    on offer when that file loaded.

## The boat

`setupDrivableBoat` (`boat/drivableBoat.ts`) takes a boat (`speedboat.ts`
makes one in code: a few hundred triangles, no files), the collider that
fenced off the dock's edge, a berth and a pier to build out to it. On foot,
visitors walk out along the pier. At the wheel (G, or the on-screen prompt)
W and S are the throttle, A and D turn the wheel and Shift is a boost;
leaving puts the visitor back on the pier and the boat back at its berth.

-   `boatPhysics.ts`, `waves.ts` and `obstacleMap.ts` are plain functions
    with tests: thrust, drag, grip, buoyancy on the swell, and a grid of
    what stands in the water to bounce off. The grid holds what can be
    seen and stays put: things a clip moves, see-through effects and the
    unseen walls made for visitors on foot are left out. `shore` is a
    circle nothing sails out of.
-   `waveNodes.ts` turns the engine's water plane into open water that
    follows the viewer, and moves it with the same waves the hull floats
    on.
-   `helmPose.ts` makes three poses for every avatar (wheel straight,
    turned to port, turned to starboard) from its own idle pose and arm
    lengths. The avatar system bakes them with its other clips
    (`instanceavatarvrm/baker/abstract.js`) and `instanceavatarvrm/helm.ts`
    blends between them, so the hands follow the wheel. The boat puts its
    wheel where those hands are, for the height of whoever boards.
-   `engineBoatHost.ts` is the only file that touches the engine: it holds
    the avatar (`deactivated`, as for a seated visitor), reads the keys,
    places the camera and plays the helm poses. A test page passes its own
    host.
-   The boat is driven on the visitor's own screen only; other visitors in
    the same space still see it moored.

Later, a mod could be loaded from the world's own hosted bundle instead of
this registry; the `WorldMod` shape is the contract either way.
