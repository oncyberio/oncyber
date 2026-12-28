# %NAME%

A game for Oncyber, created with `npx oncyber new %ID%`. As created it is an
empty space to build on: a grid floor under a black sky, where visitors walk,
run and jump as their Oncyber avatars and see everyone else at the link. It
passes `npx oncyber check` as it is; make it yours from there.

```sh
npm install
npm install --save-dev playwright   # the check's browser (`npx playwright install chromium` only if none is installed)
npx oncyber dev        # the game alone: add ?arrive or ?party=3 to the address
npx oncyber look src/world.js createWorld   # one thing alone: six views and its numbers, in seconds
npm test               # the rules, without a browser
npx oncyber check      # every check a published game is held to; done is this exiting 0
npx oncyber check --portability  # scan imports and replay one rule without a browser
npx oncyber check --only party   # one stage again after a fix, in seconds
npx oncyber login      # once (add --code where no browser can reach you)
npx oncyber publish    # build, check, upload; prints the game's link
npx oncyber live --once --note "what changed"   # live drafts into your open ?live page (a development or preview site)
```

## What already works

Walking, running, a double jump and looking around, as in the lobby, with a
keyboard, a phone or a controller. First and third person (Q). Everyone's own
avatar with their name over it, and a guest avatar for those without one.
People see each other move: everyone who opens the link is in one room, and
the page carries their poses. Arriving from the lobby and going back to it.
Pausing, mute, the page's menu and the edges it keeps for itself.

## What to add

| You want                             | Start here                                                                                                        |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Things to see: ground, walls, light  | `src/world.js`: add to `group`. `npx oncyber docs shapes`, and `models` for your own .glb files                   |
| Places people can't walk             | `src/rules.js`: `keepOnFloor`                                                                                     |
| Something to do                      | `update()` in `src/game.js`, `runtime.input` in `game.json` for a new key or button. `npx oncyber docs good-game` |
| Rounds, scores, a winner             | `npx oncyber docs rounds`                                                                                         |
| Something everyone shares or changes | `npx oncyber docs multiplayer`                                                                                    |
| Words and buttons on the screen      | `src/ui.html`, `src/ui.css`, `src/ui.js`. `npx oncyber docs interface`, for a look of its own                     |
| Sounds                               | `src/sound.js`. `npx oncyber docs sound`                                                                          |

Read `npx oncyber docs` first (how a game fits Oncyber, what is required, the
helper for each thing). `npx oncyber docs --list` names every page.

Write `BRIEF.md` before the code: it says what the game is, and the check
holds the game to it. Then keep `game.json` and `bot.json` in step.

## What the check asks of the code

Keep `createUi` in `src/game.js`. Call its methods as statements
(`ui.screen(next)`) and take button presses through callbacks: the game owns
what is true, the interface shows it. `src/ui.js` imports `./ui.html?raw` and
`./ui.css?inline`, so a live draft replaces both. Keep HTML out of JavaScript.

Keep rules in files that import neither the interface nor the renderer, and
`test/gameplay.mjs` playing one of them: the check runs it without a browser,
presses one action from `game.json`, and compares the next step after a JSON
save. If you claim gamepad support, the scenario must play through the
controller. See `npx oncyber docs contract` and `npx oncyber docs devices`.

Keep the WebGPU renderer in `src/renderer.js` and write custom effects in
TSL. When bringing in WebGL code, `npx oncyber webgpu --dry-run` reviews the
conversion and `npx oncyber check --only renderer` tests it. Publishing needs
a full check with WebGPU drawing to the canvas.

When people share more than their poses, test with two independent visits,
one of them joining late and one dropping: the party check only simulates
membership.

## Where things are

| File              | What                                                                     |
| ----------------- | ------------------------------------------------------------------------ |
| `BRIEF.md`        | What the game is. Rewrite it first; the check reads it.                  |
| `game.json`       | The manifest: name, listing, devices, input, party, saved keys, credits. |
| `src/world.js`    | Everything a visitor sees, one function for each thing.                  |
| `src/rules.js`    | Where people arrive and may walk, and your game's rules. Pure, tested.   |
| `src/game.js`     | The game the page runs: arriving, walking, avatars, leaving.             |
| `src/ui.*`        | The interface: its parts, its look and its motion. Empty for now.        |
| `src/type.css`    | Its typeface.                                                            |
| `src/sound.js`    | Every sound.                                                             |
| `src/leaving.js`  | The fade around the avatar on the way back to the lobby.                 |
| `src/renderer.js` | The renderer.                                                            |
| `src/host.js`     | The browser host: the page bridge and every runtime helper. Leave it.    |
| `scenario.json`   | The lifecycle scenario the check plays.                                  |
| `bot.json`        | The bot that plays the game through declared input.                      |

The build goes to `dist/`, the check's report to `.oncyber/check.json`, its
screenshots to `.check/` and a look's sheet to `.oncyber/look/`. Look at the
pictures: a stage can pass with something drawn wrongly.

Live drafts work on a development server or a preview site (`--site local`,
or the preview's URL), not on oncyber.io: there, change the code and run
`npx oncyber publish` again.

The id the game is published under is `oncyber.id` in `package.json`, and the
site the commands talk to is `oncyber.site` (oncyber.io), so none of them
needs `--site`. `--site <url|oncyber|oo|local>` on a command talks to another
one (`oo` is https://oo.gg), and each site keeps its own login.
