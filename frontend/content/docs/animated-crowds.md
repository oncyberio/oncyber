---
title: Batch animated crowds
description: Share skeletal poses across instanced characters with individual timing, colours and levels of detail.
order: 6.7
---

# Batch animated crowds

For a stadium or a queue of NPCs, record a few poses once and let each
spectator blend them at a different time. `@oncyber/figure/actors` shares the
meshes and pose table across the crowd. Use Three's `WebGPURenderer`.

Keep visitors on the [avatar kit](https://github.com/oncyberio/oncyber/blob/main/docs/games/avatar-kit.md). It plays the page's
clips on each visitor's own VRM. Its default WebGL name tags share a
draw call independently of the bodies. The crowd below needs a
[procedural figure](/docs/procedural-avatars) loaded with `{ form: "basic" }`.

## Make a cheering section

Save as `src/spectators.js`. Pass a fresh guide from `src/guide.js`.
Leave its source rig at the origin, outside the scene. Include the base
model credit from that guide. The three rows here sit on steps 0.45 m
high and 1.3 m deep. Set the Y position to zero for flat ground.

```js
import { Matrix4 } from "three/webgpu";
import {
    createFigureCrowd,
    createFigurePoses,
    standFigure,
    STANCES,
    variedLook,
} from "@oncyber/figure/actors";

export function makeSpectators(scene, { vrm, figure }) {
    const poses = createFigurePoses(figure, 2);
    [STANCES.stand, STANCES.wave].forEach((stance, row) => {
        standFigure(vrm, stance, figure.frames.forwardZ);
        poses.capture(row);
    });

    const crowd = createFigureCrowd(figure, { capacity: 24, poses });
    crowd.count = 24; // Starts at zero. Show the first 24 slots.
    for (let i = 0; i < crowd.count; i++) {
        const row = Math.floor(i / 8);
        const x = ((i % 8) - 3.5) * 1.2;
        crowd.looks.set(i, variedLook(figure.style, i + 1));
        crowd.set(i, {
            matrix: new Matrix4().makeTranslation(x, row * 0.45, -row * 1.3),
            look: i,
            seed: i / crowd.count,
        });
    }
    scene.add(crowd.object);

    let time = 0;
    const motion = { pose: [0, 1, 0] };
    return {
        crowd,
        update(seconds, camera, height) {
            time += seconds;
            for (let i = 0; i < crowd.count; i++) {
                motion.pose[2] = 0.5 + 0.5 * Math.sin(time * 3 - i * 0.6);
                crowd.set(i, motion); // Copies the pose, keeps the placement.
            }
            crowd.update(time, { camera, height });
        },
        dispose() {
            crowd.dispose();
            poses.dispose();
        },
    };
}
```

-   **Load** the guide once with `const guide = await makeGuide()`, then
    create the section with `const fans = makeSpectators(scene, guide)`.
-   **Update** after moving the camera and before drawing. Call
    `fans.update(seconds, camera, renderer.domElement.height)` from the game
    loop. Use the displayed height in physical pixels if rendering at a
    different resolution. The host supplies the delta. The crowd takes
    elapsed seconds.
-   **Dispose** with `fans.dispose()` followed by `disposeGuide(guide)`.

## Scale up

For a looping clip, sample the rig at fixed intervals and capture each
sample in a row. After changing normalized humanoid bones, call
`vrm.update(0)` before capture. `standFigure` already does this. Use
`pose: [row, (row + 1) % poses.capacity, fraction]` with a fraction from
0 to 1. Keep travel in the instance matrix so the loop stays in place.

Use `variedLook` for colors on one shape. For different builds sharing a
base skeleton, use `createFigureCast` with a basic figure that has detail
levels. A view enables frustum culling and groups visible figures by
level of detail. Each active level typically draws the body, face and ink
plus hair if present. Check `fans.crowd.drawn` and `fans.crowd.levels` after
moving the camera closer, farther away and behind the stands.
