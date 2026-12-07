# avatar-human

Builds the data a realistic person is drawn from, and shows or photographs
the result. The drawing code is in `frontend/features/human-avatar/`; how it
works is in [docs/realistic-avatars.md](../../docs/realistic-avatars.md).

A person here is one mesh: a head and a body, each a statistical model made
from scans of real people, joined at the neck. Nothing is sculpted or
painted by hand, and there are no texture files.

## Sources and licences

The builder reads two published models. Neither is stored in this
repository; download them yourself.

| Part | Model                          | Licence    | File                                                                                            |
| ---- | ------------------------------ | ---------- | ----------------------------------------------------------------------------------------------- |
| Head | GNM Head v3 (Google)           | Apache-2.0 | `gnm_head.npz` from `huggingface.co/google/gnm-v3` (`v3_0/`)                                    |
| Body | Momentum Human Rig, MHR (Meta) | Apache-2.0 | `lod1.npz` from the `mhr-assets-v1-lod1.zip` release asset of `github.com/facebookresearch/MHR` |

Both licences allow commercial use and redistribution of derived data,
with their notices kept. Before the built data is served to visitors, put
both licence texts and this table beside it, and have the licences read by
whoever signs off on third-party data.

## Build

Needs Python 3 with numpy.

```sh
mkdir -p inputs
# put gnm_head.npz and lod1.npz in inputs/
python3 build_person.py inputs/gnm_head.npz inputs/lod1.npz data 80
```

The last number is how many of the head's shape modes to keep (up to 170).
The build takes about a minute and writes `data/` (about 34 MB with 80
modes; not committed). It prints how closely the head fits the body's own
head, how many vertices ride on the neck, and the size of the result.

What it does: lays the head over the body's head, cuts both at the neck,
closes the gap with a strip of triangles, and records which neck vertices
ride on which body triangles so the join holds for any head on any body.

## Look

```sh
pnpm install            # once, at the repository root (for three.js)
npm install             # once, here
npm run serve           # then open http://localhost:8123
npm run shots shots.json   # pictures into out/
```

`serve` is a viewer: drag to turn, and the panel makes new heads and
bodies, changes skin and eyes, and shows the frame rate and which renderer
the browser gave it (add `?renderer=webgl` for the fallback). `shots` draws
with software rendering, so it runs on a machine with no graphics card; its
pictures show what is drawn, not how fast.
