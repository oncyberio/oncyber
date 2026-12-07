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

| What          | Numbers                                                       |
| ------------- | ------------------------------------------------------------- |
| Head shape    | a kind (sex, ancestry) and a seed, or up to 253 weights       |
| Body shape    | weight, sex, muscle and a seed, or up to 45 weights; a height |
| Skin          | melanin, blood, oil, relief, freckles                         |
| Eyes          | iris colours, pupil size                                      |
| Hair and brow | colour, fullness, a style (a dozen numbers)                   |
| Clothes       | an outfit: sleeve, neck, hem and leg lengths, colours, weave  |

Everything else is worked out from the shape. There are two ways to draw
the result:

-   **With the engine's own materials** (`build.ts`): no texture files, the
    look computed in the shader. Closest to the eye, and the place to try a
    look.
-   **As an avatar file** (`export.ts`): the same person baked into three
    pictures and written as VRM 1.0 with a skeleton, expressions, hair and
    clothes, for anything that reads that format.

## How a person is built

1. **Shape** (`person.ts`). The head's weights move the head, the body's
   move the body. The head is then placed where that body carries its head
   and scaled to it, and the skin of the neck is drawn onto the body's
   surface, so one mesh comes out with no seam for any head on any body.
   `sampleHead` makes up a head of a given kind with the small network
   that came with the head's scans; `sampleBody` sets the three body modes
   that turned out to be weight, sex and muscle. The scans' average face
   and body are heavy ones, so both lean the result unless asked not to.
2. **Skeleton** (`person.ts`, `pose.ts`). The body model's rig, cut to 60
   joints and turned into a T-pose when the data is built; 55 joints carry
   humanoid bone names. The head takes the body's skin weights, so neck,
   jaw and eyes move with their joints. `placeJoints` moves each joint
   with the skin round it when the shape changes. `posePerson` is the
   skinning arithmetic on the processor, for tests and exports. The body
   model rests with its legs apart; motion made for a standard skeleton
   expects them straight under the hips, so an avatar file's rest pose is
   set that way (`legsUnderHips`).
3. **Expressions** (`person.ts`). Twelve named moves of the head (five
   mouth shapes for speech, a blink for each eye, five moods), read from
   the head model's expression network when the data is built.
4. **Maps** (`face.ts`). From the shaped mesh: how sharply the skin bends
   (for scattering), creases, where blood shows (cheeks, nose, ears, chin),
   the lips, where the brows and scalp hair grow, the lids' shadow on the
   eyes, and the lashes as fine strips grown from the lid's edge. These
   follow the face: a wider face gets wider brows.
5. **Materials** (`skin.ts`, `eyes.ts`), for the engine's own drawing.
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
6. **Hair** (`hair.ts`). Short hair is fur: copies of the scalp stacked
   outward, each showing the hairs that reach that high, cut out of one
   small repeating picture. Longer hair is locks: strips that leave the
   scalp, follow the combing, fall, and stay outside head and shoulders,
   drawn with a picture of strands. Hair is carried by the skin it grows
   from.
7. **Clothes** (`outfit.ts`). A stopgap: garments are painted on the body
   where rules on the resting body say they cover it, and the skin under
   them stands off by the cloth's thickness. Real garments are meant to
   be draped by a cloth simulator over the body in motion.
8. **Pictures** (`bake.ts`). For avatar files, the same rules as the
   shaders run on the processor into one square: colour, fine relief (as
   a normal map) and shine, with skin, brows, scalp, eyes, teeth, gums
   and clothes in one layout, so the body is one draw.
9. **The file** (`vrm.ts`). A binary glTF written directly: skeleton,
   skinned meshes, expressions as sparse morph targets (only the vertices
   that move, with their normals), embedded pictures, and the humanoid,
   expression and gaze tables.

## What it costs

| Thing                    | Size                                                  |
| ------------------------ | ----------------------------------------------------- |
| Body, face, eyes, lashes | about 59,000 triangles, one draw, three 2048 pictures |
| Hair cut close           | painted on the skin: no triangles, no draw            |
| Longer hair              | 5,000 to 48,000 triangles by style, one draw          |
| An avatar file           | 3.0 to 3.1 MB cut close, up to 4.3 MB with long hair  |
| Making a file            | 4 to 6 seconds on one processor core                  |
| Shape data shared by all | about 50 MB uncompressed (only needed to make people) |

Each person is also written as a light file, to draw in numbers:

| Thing            | Full file         | Light file                |
| ---------------- | ----------------- | ------------------------- |
| Skin triangles   | about 59,000      | 7,000 (a setting)         |
| Hair triangles   | 0 to 48,000       | 0 to 3,500                |
| Pictures         | three at 2048     | colour and relief at 1024 |
| Expressions      | 13                | none                      |
| Mouth and lashes | teeth, gums, both | none (the mouth is shut)  |
| File             | 3.0 to 4.3 MB     | 0.3 to 0.55 MB            |
| Draws            | 1, or 2 with hair | 1, or 2 with hair         |

The light skin is the same mesh with fewer triangles over the same
vertices, so the pictures, skeleton and weights carry over unchanged; the
face keeps close to half of them. Its hair is fewer, wider locks, or
fewer, thinned copies of the scalp that stop short of the hairline and
leave that to the painted skin. For scale, the app's stock avatar is
2,756 triangles, one draw and 1.4 MB.

The listed people all wear their hair cut close to the scalp (the
`buzz` style). In a file, hair under a centimetre long is the skin's own
painted hair, with a hairline the picture draws finer than the mesh
could: a person is then one draw, 3.0 to 3.1 MB, and 7,000 triangles
and 0.3 MB as a light file. The longer styles are still there to wear;
they cost what the tables say and look drawn close up.

## Hair as strands

Avatar files carry hair as strips with a drawn picture of strands, which
any viewer can show and which reads as drawn close up. The engine's own
drawing (`buildPerson`) grows hair as strands instead, the way film and
game digital humans carry it:

-   **The groom** (`groom.ts`). A few hundred to a few thousand guide
    hairs leave the scalp the way the style is combed, fall under their
    weight, wave or coil, and stay outside the head and shoulders. Each
    of 26,000 to 70,000 strands takes the shape of the guide nearest its
    root and draws in toward it along its length, so hair gathers into
    locks, with a length, a little frizz and a shade of its own; a few
    in a hundred go their own way. Toward the hairline fewer and
    shorter hairs grow, so hair thins out to the line, and the line is
    the face maps' rule asked at each root, finer than the mesh. Under
    strands the painted scalp is faint, so skin shows between hairs
    cut close.
-   **Its own shadow.** The hair is counted into small boxes, and each
    place of each strand keeps how much light reaches it through the
    hair from eight sides (above, the four sides, and three between the
    front and above). A light is dimmed by a mix of the sides nearest
    it, so hair is dark inside and under itself without a shadow pass.
-   **Brows and lashes** (`faceHair.ts`) are strands as well: about 640
    hairs a brow, upright by the nose and laid along the brow
    toward the temple, and the lashes the face maps grow from the lids.
    The skin keeps only a faint shade under the brows.
-   **Drawing** (`strandHair.ts`). One small ribbon is the whole mesh and
    every strand an instance of it, turned to the camera on the graphics
    card from places kept in a texture: a head of hair is one draw. A
    strand is never drawn thinner than a pixel; where it should be, it
    is drawn or not by a draw of its own, so hair stays opaque and needs
    no sorting. Further off, fewer strands are drawn, each wider, with
    fewer places along them. Light is worked out along the hair: a white
    sheen toward the root, a tinted one toward the tip, a glow when lit
    from behind. In the shadow hair casts on skin, strands are widened
    so the shadow is whole.

| Style         | Strands | Places a strand | Triangles, all drawn | Textures |
| ------------- | ------- | --------------- | -------------------- | -------- |
| Buzz          | 70,000  | 4               | 420,000              | 7 MB     |
| Crop          | 60,000  | 7               | 720,000              | 10 MB    |
| Short         | 46,000  | 16              | 1,380,000            | 18 MB    |
| Curls         | 26,000  | 31              | 1,560,000            | 19 MB    |
| Bob and long  | 52,000  | 31              | 3,120,000            | 39 MB    |
| Brows, lashes | 1,500   | 5               | 12,000               | 0.2 MB   |

All of a style is drawn only when the head fills the picture: a portrait
a metre off, 2,000 pixels high, draws about 30,000 strands of long hair
(1.8 million triangles), and the count falls with distance. That is for
a visitor's own avatar or one person seen close, not a crowd; people
drawn in numbers keep the light files. How fast it draws is not
measured: the pictures are made with software rendering.

## How the app's avatar paths treat these files

The lobby's own avatar code was run on the files outside the app
(`npm run lobby` in `tasks/avatar-human`; the app's pages refuse automated
browsers): a full file is drawn live as a visitor's own avatar is, a light
file goes through the crowd, and both stand and walk with the lobby's
motion. Twenty-four light avatars and one full one, hair cut close,
drew in 8 draws and 227,000 triangles. The
people are not in the app's avatar list. What follows about spaces is read
from the code, not tried.

-   **The lobby's crowd** (other visitors) bakes each avatar's motion and
    refuses any file with morph targets or spring bones; such a visitor is
    not drawn. The full file has morph targets, so the crowd needs the
    light file. The visitor's own avatar is drawn live, where the full
    file is accepted (expressions load but nothing in the app drives them
    yet).
-   **Spaces, instanced path** (files with few or no spring bones) keeps
    only the colour picture and the material's colour, and draws cut-out
    materials blended. This is why the hair's colour is the material's and
    not the vertices': it survives. Relief and shine are dropped there.
-   **Spaces, live path** is chosen by spring bones (more than five
    joints) and draws one full mesh a visitor. Hair that moves on spring
    bones would send these avatars down it, and out of the lobby's crowd.
-   Nothing in the files needs a decoder the loaders lack: no mesh or
    picture compression beyond glTF's quantization, which all three
    loaders read. Skinned meshes sit at the origin with no transform of
    their own, as the instanced path assumes.

## Checked, and how

-   Tests beside the code cover the shape arithmetic, joints, posing, the
    outfit rules, the picture helpers and the file writer.
-   Six made-up people were written as avatar files and loaded back with
    the common VRM loader and standard materials: 55 bones and 13
    expressions found; posed by humanoid bone names (arms down, walking);
    expressions and gaze set by name; pictures looked at. The six light
    files were loaded and posed the same way.
    `npm run check` in `tasks/avatar-human` repeats this.
-   The body-in-motion export was read back with numpy.

## Not built or not measured yet

-   **Speed.** Every picture so far was drawn with software rendering.
    Nothing has been timed on a graphics card or a phone.
-   **In the app.** The people are not in the avatar list, and nothing
    picks the light file for other visitors and the full one for the
    visitor's own avatar. Spaces are untried.
-   **The look.** Still short of a film-quality digital human. Strand
    hair, brows and lashes are in the engine's own drawing only; avatar
    files paint hair cut close and carry longer hair as strips. Longer
    styles are few and simply shaped: black hair reads as one mass, and
    the shadow of hair ends on skin shows as stripes, which is why the
    listed people wear theirs cut close. Skin has no scanned detail
    (pores, fine lines and colour are made from noise), and the scene is
    lit by three plain lights.
-   **Lower detail still.** Two levels. The light one is about three
    times the stock avatar's triangles; a far level (a few hundred
    triangles) is not made.
-   **Hair that moves.** Hair is rigid with the head, strips and strands
    alike. Strands are grown round guides so that a rod solver on the
    graphics card could move the guides and the strands follow; today a
    strand's places are fixed when it is grown.
-   **Strand hair's speed and size.** Not timed on a graphics card. Its
    places are stored as full floats (up to 39 MB a head); half floats
    and fewer places for straight hair would cut that.
-   **Real clothes.** Painted garments are skin-tight by nature. The body
    export for a cloth simulator exists; draping, and bringing the result
    back into the file, do not.
-   **Proportions.** The body's shape modes change soft tissue only;
    height is one overall scale, and limb lengths do not vary.
-   **Bent joints.** Plain skinning, without the body model's corrections
    for bent elbows, knees and shoulders.
-   **Face tracking.** Expressions are the avatar format's presets, not
    the 52 shapes face tracking uses.
-   **Clothes in the engine's own drawing.** The shader path shows a
    bare body.
-   **Download size of the shape data.** Stored uncompressed.
