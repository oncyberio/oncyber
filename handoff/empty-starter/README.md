# Trying the empty starter

Scripts for trying a change to `games/empty-space`, the space every new game
starts from. They live on this branch only: `dev` doesn't have them, and the
commit below them (`TEMP`) must not go there either.

To use them on another branch:

```sh
git checkout origin/claude/project-thread-uhlpek -- handoff/empty-starter
```

| File               | What it does                                                                                                      |
| ------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `two-visitors.mjs` | Opens a game's page as two people, walks one of them, saves what each sees                                        |
| `party-round.mjs`  | Plays a round of a game made with the rounds example, between two people                                          |
| `make-games.sh`    | Packs the `oncyber` command from this checkout, makes a plain game, a rounds game and a furnished one, tests them |
| `rounds-brief.md`  | A filled-in brief for the rounds game, which the publish check asks for                                           |
| `try-page.mjs`     | Lists the starter at `/games/empty-space` on one branch's preview                                                 |
| `cloud/*.cjs`      | For a machine with no graphics card, or behind a network proxy (below)                                            |

The first two need `pnpm dev:local` running and Playwright installed
(`npm i -D playwright`). They draw with WebGL unless `WEBGPU=1`.

`party-round.mjs` was last run before its paths were made relative. The
others were run as they are here.

## On a machine with no graphics card

`npx oncyber check` can't pass whole there. Run it both ways: every stage
passes in one of the two.

```sh
export NODE_OPTIONS="--require $PWD/handoff/empty-starter/cloud/gpu-flags.cjs"
GPU_MODE=webgl npx oncyber check    # real pictures; the `renderer` stage fails
GPU_MODE=vulkan npx oncyber check   # WebGPU in software; its pictures are black, so `departure` fails
```

Behind a network proxy, `pnpm dev:local` stops with "database.rules.json ...
request bl", because the Firebase command sends its own local calls through
the proxy. Start it with `cloud/local-direct.cjs`:

```sh
NODE_OPTIONS="--require $PWD/handoff/empty-starter/cloud/local-direct.cjs" pnpm dev:local
```
