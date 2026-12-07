# avatar-human

Builds the data a realistic person is made from, makes avatar files
(`.vrm`) from it, and shows or photographs the result. The code that does
the work is in `frontend/features/human-avatar/`; how it works is in
[docs/realistic-avatars.md](../../docs/realistic-avatars.md).

A person here is one mesh: a head and a body, each a statistical model made
from scans of real people, joined at the neck, with a skeleton, expressions,
hair and clothes worked out from numbers. Nothing is sculpted or painted by
hand.

## Sources and licences

The builder reads two published models. Neither is stored in this
repository; download them yourself.

| Part | Model                          | Licence    | Files                                                                                                                                                                                 |
| ---- | ------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Head | GNM Head v3 (Google)           | Apache-2.0 | `gnm_head.npz` from `huggingface.co/google/gnm-v3` (`v3_0/`); `identity_decoder_model.h5` and `expression_decoder_model.h5` from `gnm/shape/data/semantic_sampler/` of the GNM source |
| Body | Momentum Human Rig, MHR (Meta) | Apache-2.0 | `lod1.npz` and `rig.npz` from the `mhr-assets-v1` release assets of `github.com/facebookresearch/MHR`                                                                                 |

Both licences allow commercial use and redistribution of derived data,
with their notices kept. The avatar files name both models in their
third-party licence field. Before built data or avatar files are served to
visitors, put both licence texts and this table beside them, and have the
licences read by whoever signs off on third-party data.

## Build the data

Needs Python 3 with numpy and h5py.

```sh
mkdir -p inputs
# put the five files named above in inputs/
python3 build_person.py inputs/ data/
```

The build takes three to four minutes and writes `data/` (not committed).
It prints how closely the head fits the body's own head, how the arms were
turned into a T-pose, how many joints were kept, and the size of the
result.

What it does: lays the head over the body's head, cuts both at the neck and
closes the gap with a strip of triangles; records which neck vertices ride
on which body triangles so the join holds for any head on any body; turns
the body's arms out level; keeps 60 of the body's joints and names 55 of
them as humanoid bones; gives the head the body's skin weights; reads 12
named expressions and a head generator out of the head model's own small
networks; and lays every surface out in one picture.

## Make avatar files

```sh
pnpm install            # once, at the repository root (for three.js)
npm install             # once, here
npm run vrm             # everyone in people.json, into out/vrm/
npm run vrm -- kofi     # one person
```

`people.json` lists people: a kind of head (sex and ancestry), seeds,
weight, muscle, height, skin, eyes, hair style and outfit. Each file holds
one skinned mesh for body, face, eyes, mouth and lashes with three baked
pictures (colour, relief, shine), one mesh for hair (none when it is cut
close to the scalp, as the listed people's is: that is painted on the
skin), 55 humanoid bones, 13
expressions and a gaze set-up, as VRM 1.0. `PICTURES=1` also saves the
pictures; `PLAIN=1` writes plain floats for loaders that lack the glTF
mesh quantization extension (the files are then about twice the size).

Beside each goes `<name>.light.vrm`, to draw in numbers: the same
skeleton and pictures at half the side, the skin thinned to 7,000
triangles (`LIGHT=<triangles>`; `LIGHT=0` makes no light files), coarser
hair, and no expressions, teeth or lashes. The lobby's crowd only draws
files without expressions, so this is the one for other visitors; see
`docs/realistic-avatars.md`.

## The body in motion, for a cloth simulator

```sh
npm run frames -- kofi settle   # arms out, then down to the sides
npm run frames -- kofi walk     # then walking on the spot
```

Writes `out/frames/<name>/body.npz`: `vertices` (frames by vertices by 3,
metres), `body_triangles` and `timestamps`, the bare skin at 300 frames a
second (`RATE`, `SECONDS` change that). The first frame is the rest pose,
where nothing touches anything.

## Look

```sh
npm run serve              # the shader viewer: http://localhost:8123
npm run shots shots.json   # its pictures, into out/
npm run check              # avatar files, loaded as any viewer would
npm run lobby              # avatar files, through the lobby's own avatar code
npm run strands            # the listed people with hair, brows and lashes as strands
```

`serve` draws a person with the engine's own materials: drag to turn, and
the panel makes new heads and bodies, changes skin and eyes, and shows the
frame rate and which renderer the browser gave it (add `?renderer=webgl`
for the fallback). A spec with `hair` (a style's name) grows that style
as strands; brows and lashes are always strands. It shows no clothes yet.
`strands` draws the people of `people.json` that way, head and shoulders
(`strand-checks.json`). `check` loads each
`.vrm` with the common VRM loader and standard materials, poses it by its
humanoid bones, sets expressions by name and saves pictures into `out/`:
the proof that the files stand alone. `lobby` runs the lobby's avatar code on the
files outside the app: full files live, as a visitor's own avatar is
drawn, and light files through the crowd, standing, walking and seen from
the lobby's camera. All the picture tools draw with software
rendering, so they run on a machine with no graphics card; their pictures
show what is drawn, not how fast.
