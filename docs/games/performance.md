# Fast, even and cool

A game can be smooth in its first match and lag in its third with nothing
leaking: the graphics chip was busy all along, got hot, and slowed down to
cool off. The player hears the fans first. This page is how to stay clear
of that without giving up anything a player can see.

It comes from a game of ours that did it. A picture took 6.2 to 6.8 ms on
a laptop that asks for 120 a second, so the chip was busy three quarters
of the time. Nothing in the picture was the cause. Work that never showed
was: after it was taken out, a picture took 3.1 to 3.4 ms, on every ground
and with no difference to see, and three matches in a row left the chip a
third busy.

## What a picture may take

Half of the time there is for one. The other half is what keeps the
machine cool, and what other programs need.

| The screen asks | Time for a picture | Aim for |
| --------------- | ------------------ | ------- |
| 60 times        | 16.7 ms            | 8 ms    |
| 120 times       | 8.3 ms             | 4 ms    |

## Look here first

All of these were in that game, and none of them could be seen.

1. **Samples kept after they have become a picture.** Four samples a pixel
   smooth the edges, and the chip works them out in a small memory of its
   own. three.js then writes them all to the big one as well, in case the
   next pass draws on top. When none does, that is four screens of data
   every frame for nobody:

    ```js
    const scenePass = pass(scene, camera, {
        samples: 4,
        storeMultisampledColorBuffer: false,
        // Only when no effect reads this pass's depth:
        storeMultisampledDepthBuffer: false,
    });
    ```

    `oncyber check` sees this one by itself: `SCENE_SAMPLES_KEPT` in the
    [scene profile](scene-profile.md) says how much a frame keeps, and
    where. `createLook` in the [look kit](look.md) keeps none.

2. **An effect worked out where it is thrown away.** Contact shade under
   grass that hides it, a sky behind a stand, the pattern of a wall that
   faces away. Decide first whether it shows (`If` in TSL), then work it
   out. Read far steps from a small copy of the depth, not the full one.
3. **Samples and depth for a finished picture.** When a pass of your own
   draws the scene, what goes to the screen is one flat picture, smooth
   already and with nothing in front of anything: `antialias: false` and
   `depth: false` on the renderer.
4. **What is ready but not shown.** A second level made in advance holds
   all its shadow maps and targets. Keep the materials (making them again is
   a hitch), and give the rest back with `dispose()` until it is needed.
5. **Joints nobody looks at.** Work out the angles a clip needs, not every
   bone of every body, and nothing for a body out of view.

## An even pace

120 pictures a second that stumble feel worse than 60 that don't. Let the
SDK decide when to draw: every time the screen asks while the machine keeps
up, an even half of that when it doesn't, less sharp only when that is too
much as well, and all of it back once there is room.

```js
import { createPace } from "@oncyber/game-runtime/pace";

const pace = createPace({ top: phoneView() ? 60 : Infinity });
const tick = (now) => {
    requestAnimationFrame(tick);
    if (paused) return pace.rest();
    if (!pace.beat(now)) return; // not this time
    session.tick((now - last) / 1000);
    last = now;
};
```

A game made with `npx oncyber new` has this in `src/host.js` already.

-   Count time, not pictures: `update(seconds)` gets a longer step at half
    the pace, and nothing in the game may move slower for it.
-   `pace.sharp` is a side of the picture, 1 for all of it. Multiply the
    host's `graphics.pixelRatio` by it, once, and nothing else.
-   With WebGPU, tell it now and then what a picture took, and it knows at
    once whether the chip is what is late:

    ```js
    const sent = performance.now();
    device.queue
        .onSubmittedWorkDone()
        .then(() => pace.took(performance.now() - sent));
    ```

-   A check looks at every frame there is: leave the pace out of a visit
    with `?check`.

## Measuring

Only a real machine can say. The check's browser usually has no graphics
chip, so it counts what a frame draws and keeps, and gives no times.

-   **Play as an evening goes.** Several matches one after the other, the
    grounds changing in between. One match never shows it.
-   **Time a picture to its end,** from the first call to
    `onSubmittedWorkDone()`, with the next one already waiting. Phone and
    laptop chips work on several passes at once, so the times of the passes
    don't add up, and a chip with little to do slows its clock, so a light
    page looks slow.
-   **Take two versions in turns** in the same minute, never one after the
    other: the second one gets the warm machine.
-   **Compare the pictures.** Draw the same moment with both and take one
    from the other. What was saved must not show.
-   **What is left over.** Count geometries, textures and targets after each
    round of the levels. They may grow once, and then never again.
