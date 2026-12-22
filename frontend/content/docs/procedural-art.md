---
title: Procedural 3D art
description: Build a lamp from a profile, instance it along a path and check the silhouette and draw calls.
order: 6.8
---

# Procedural 3D art

Pick one shape that helps players find their way. In a night market, a
line of low lamps can lead to the drink stand. Give them a dark flared
foot, a warm glass shade and a narrow cap. Reserve the brightest shade
for the turn. Test the route at walking height with the HUD hidden.

## Make a row of lamps

Save as `src/lamps.js`. Each profile is a side view in metres, from the
bottom centre up the outside and back to the axis. Turn it around Y with
`LatheGeometry`. All the metal shares a draw and all the glass shares a
second draw in the main colour pass.

```js
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export function makeLamps({ count = 7, spacing = 1.8 } = {}) {
    const root = new THREE.Group();
    const turn = (points) =>
        new THREE.LatheGeometry(
            points.map(([r, y]) => new THREE.Vector2(r, y)),
            12
        );
    const foot = turn([
        [0, 0],
        [0.16, 0],
        [0.16, 0.06],
        [0.06, 0.11],
        [0.045, 0.65],
        [0.13, 0.69],
        [0, 0.69],
    ]);
    const cap = turn([
        [0, 0.96],
        [0.19, 0.96],
        [0.19, 0.99],
        [0.045, 1.06],
        [0, 1.06],
    ]);
    const shade = turn([
        [0, 0.69],
        [0.115, 0.69],
        [0.15, 0.85],
        [0.12, 0.96],
        [0, 0.96],
    ]);
    const metal = new THREE.InstancedMesh(
        mergeGeometries([foot, cap]),
        new THREE.MeshStandardMaterial({ color: 0x234644, roughness: 0.68 }),
        count
    );
    foot.dispose();
    cap.dispose();
    const glass = new THREE.InstancedMesh(
        shade,
        new THREE.MeshBasicMaterial(),
        count
    );
    const matrix = new THREE.Matrix4();
    const tint = new THREE.Color();
    for (let i = 0; i < count; ++i) {
        const x = (i - (count - 1) / 2) * spacing;
        matrix.makeTranslation(x, 0, 0.06 * x * x);
        metal.setMatrixAt(i, matrix);
        glass.setMatrixAt(i, matrix);
        glass.setColorAt(i, tint.set(i === count - 1 ? 0xfff4ce : 0xffae5c));
    }
    root.add(metal, glass);
    return {
        root,
        dispose() {
            root.removeFromParent();
            for (const part of [metal, glass]) {
                part.dispose();
                part.geometry.dispose();
                part.material.dispose();
            }
        },
    };
}
```

Call `const lamps = makeLamps()` and `scene.add(lamps.root)` once in a
lit scene. Call `lamps.dispose()` when leaving. The glass stays bright
without adding a light per lamp. Paint a little warmth into the path
under each one if it looks disconnected from the ground.

## Inspect one, then the whole route

```sh
npx oncyber look src/lamps.js makeLamps --args '{"count":1}' --paper dark
npx oncyber look src/lamps.js makeLamps
```

-   **Silhouette.** On the first sheet, compare the cap and foot against
    the 1.75 m visitor. Widen the overhang if the shade and roof merge.
-   **Direction.** Walk the bend on a phone. Can you see the bright end
    from the entrance? Move the row before adding a sign.
-   **Cost.** Compare the two reports. Triangles grow with lamp count.
    Draws should stay flat. Split a longer path into short visible sections
    so a lamp around the corner can disappear with its whole section.
-   **Variation.** Use a stable seed or index for small colour changes.
    Keep silhouettes consistent along one route. If moving instances after
    the first draw, mark `instanceMatrix.needsUpdate` and recompute bounds.

See `npx oncyber docs shapes` for the inspection tools, `world-design` for
sightlines and lighting, and `painterly-flight` for terrain and distant trees.
