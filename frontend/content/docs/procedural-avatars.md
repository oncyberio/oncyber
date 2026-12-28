---
title: Procedural avatars
description: Use @oncyber/figure/actors to style, pose and animate an NPC and credit the included base model.
order: 6.6
---

# Procedural avatars

Give a shopkeeper, guide or spectator a look and a pose in code. Use
`@oncyber/figure/actors` with the starter’s `oncyberGame()` Vite config and a
`WebGPURenderer` from `three/webgpu`. For a visitor wearing their own
avatar, use the [avatar kit](https://github.com/oncyberio/oncyber/blob/main/docs/games/avatar-kit.md).

## Make a guide

Save this as `src/guide.js`. The asset import puts the base model in the
game’s own build and resolves its URL in both local and published games.

```js
import baseUrl from "@oncyber/figure/base.vrm?url";
import {
    BODYSUIT,
    STAGEHAND_STYLE,
    STANCES,
    loadFigure,
    standFigure,
    variedFigure,
} from "@oncyber/figure/actors";

export async function makeGuide(url = baseUrl, seed = 0) {
    const style = variedFigure({ ...STAGEHAND_STYLE, suit: BODYSUIT }, seed);
    const { vrm, figure } = await loadFigure(url, style, { form: "basic" });
    standFigure(vrm, STANCES.easy, figure.frames.forwardZ);
    return { vrm, figure };
}

export function disposeGuide({ vrm, figure }) {
    vrm.scene.removeFromParent();
    figure.dispose();
    for (const mesh of Object.values(figure.meshes)) {
        mesh.geometry.dispose();
        mesh.skeleton.dispose();
    }
}
```

For a single NPC, save this as `src/greeter.js`. In your game, call
`const greeter = await makeGreeter(scene)` once during setup. Call
`greeter.update(seconds)` each frame with the time since the last frame
and `greeter.dispose()` on teardown.

```js
import { blinkAt } from "@oncyber/figure/actors";
import { makeGuide, disposeGuide } from "./guide.js";

export async function makeGreeter(scene) {
    const guide = await makeGuide();
    scene.add(guide.vrm.scene);
    let elapsed = 0;
    return {
        update(seconds) {
            elapsed += seconds;
            guide.figure.face.blink.value = blinkAt(elapsed, 0.37);
        },
        dispose() {
            disposeGuide(guide);
        },
    };
}
```

## Change the character

-   `variedFigure` changes the build and colours. A stable integer seed
    gives the same person on every visit. Seed `0` keeps the original.
    Use `variedLook` for colour changes on a shared shape.
-   Switch to `STANCES.wave` when the visitor approaches. `standFigure`
    applies a single pose and updates the rig. A custom stance can spread
    `STANCES.easy` and override `head: [20, -5]` for turn and tilt in degrees.
-   The basic form has `face.blink.value` and `face.talk.value` from 0 to 1.
    For a close-up, `form: "full"` keeps the VRM expressions instead.
    For many characters, [batch poses and draws](/docs/animated-crowds).

## Credit the base model

Add this entry to the `credits` array in `game.json` and run
`npx oncyber check`. The file pattern covers the build’s hashed name.

```json
{
    "title": "Base_Male",
    "kind": "model",
    "files": ["assets/figure_male.packed-*.vrm"],
    "author": "VRoidプロジェクト",
    "source": "https://github.com/oncyberio/oncyber/blob/main/frontend/public/models/figure_male.packed.vrm",
    "license": "CC0-1.0"
}
```

## If the model fails to load

-   If either import fails to resolve, check `npm ls oncyber` and update
    to an SDK build that includes both `/actors` and `/base.vrm?url`.
-   Use the imported URL in the game. The site’s `FIGURE_URLS.male` starts
    at `/models/`, outside the game’s release folder.
-   `loadFigure` styles a fresh copy in place. It needs the Oncyber
    figure’s mesh layout and landmarks. A regular VRM goes through the
    avatar kit.
