# Realistic avatars

A second kind of avatar beside the stylised ones: people who look like
people, made from numbers alone and drawn with the native engine (three.js
`WebGPURenderer`, TSL materials, the same code on the WebGL2 fallback).

This page says how it works, what has been shown to work, and what has not
been built or measured yet. The code is in
`frontend/features/human-avatar/`; the data builder and a viewer are in
[tasks/avatar-human/](../tasks/avatar-human/README.md).

## The idea

Faces and bodies cannot be invented by rule: a made-up shape reads as a
doll. So shape comes from statistical models built from scans of thousands
of real people, published under licences that allow commercial use. A
person is then a short list of numbers:

| What          | Numbers                                     |
| ------------- | ------------------------------------------- |
| Head shape    | up to 170 weights (60 already give a face)  |
| Body shape    | up to 45 weights                            |
| Skin          | melanin, blood, oil, relief                 |
| Eyes          | iris colours, pupil size                    |
| Hair and brow | colour, fullness, how much scalp is covered |

Everything else is worked out from the shape when the person is built, or
in the shader when it is drawn. There are no texture files.

## How a person is built

1. **Shape** (`person.ts`). The head's weights move the head, the body's
   move the body. The head is then placed where that body carries its head
   and scaled to it, and the skin of the neck is drawn onto the body's
   surface, so one mesh comes out with no seam for any head on any body.
2. **Maps** (`face.ts`). From the shaped mesh: how sharply the skin bends
   (for scattering), creases, where blood shows (cheeks, nose, ears, chin),
   the lips, where the brows and scalp hair grow, the lids' shadow on the
   eyes, and the lashes as fine strips grown from the lid's edge. These
   follow the face: a wider face gets wider brows.
3. **Materials** (`skin.ts`, `eyes.ts`).
    - Skin colour is computed from melanin and blood the way pigment
      absorbs light, so every tone comes from two numbers.
    - Light scattering under the skin is looked up from a small table
      computed at start-up, by how the surface faces the light and how
      sharply it bends. It costs one texture read and needs no extra pass.
    - Shine has two layers, tighter where skin is oily.
    - Pores and fine lines are noise, faded out before they get smaller
      than a pixel so skin does not glitter at a distance.
    - The eye is one surface. The shader bends the line of sight at the
      cornea and finds the iris behind it; iris, pupil, limbus and veins
      are drawn from numbers.
4. **Meshes** (`build.ts`). One mesh for skin, mouth and eyes and one for
   the lashes.

## What it costs

At the detail built so far: 57,598 triangles a person plus about 1,700
for lashes, and about 34 MB of shape data shared by everyone. This is the close-up level only. The body model comes in
seven levels of detail down to about 1,000 triangles; the head needs its
own reduced levels made.

## Not built or not measured yet

-   **Speed.** Every picture so far was drawn with software rendering.
    Nothing has been timed on a graphics card or a phone. Run the viewer
    to see the frame rate on your machine.
-   **Hair.** Only cropped hair, drawn on the scalp. Longer hair needs
    geometry (strips or cards) and is the largest gap to a finished look.
-   **Expressions and speech.** The head model has 383 expression modes;
    they are not exported yet and are not named like the 52 shapes face
    tracking uses, so a mapping is needed.
-   **Movement.** The person stands in the rest pose. The body model has a
    skeleton of 127 joints and corrections for bent joints; none of it is
    wired up.
-   **Clothes.** Bodies are bare. They are meant to be dressed by a cloth
    simulator that takes the body as vertex positions over time, which
    needs movement first.
-   **Download size.** The shape data is stored uncompressed.
-   **Matching head to body.** Head and body weights are independent, so
    a heavy body can get a lean face. They should be linked.
-   **Distance.** No reduced levels, no crowd path.
