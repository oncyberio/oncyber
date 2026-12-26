# Looking at the console home in a browser

Small tools for checking Home: pictures at any window size, two visitors in
a party, a pretend controller, the lobby going away. They are for looking
at a change, not for CI. The code they open is in
`frontend/features/landing-carousel/console/`.

They need the app running and Playwright with a Chromium
(`npx playwright install chromium`; `PLAYWRIGHT_FROM=<a folder that has it>`
if it is not installed here). They start Playwright's own Chromium, never an
installed Chrome, and they hide real controllers from it.

```sh
export BASE=http://localhost:13190      # the app; http://localhost:13000 when left out
export SHOTS=/tmp/console-home          # where pictures go; this folder when left out
export GPU=metal                        # a Mac's graphics chip; software drawing when left out

node scripts/console-home/home.mjs 390x844 1440x900@2 5120x1440
node scripts/console-home/chat.mjs 1440x900 closed,open,say,picker,direct,party
node scripts/console-home/chat-controller.mjs 1440x900
node scripts/console-home/chat-offline.mjs 390x844
node scripts/console-home/players.mjs 1440x900 party,plug0,plug1,tap1b0
node scripts/console-home/sign-in.mjs 1440x900 390x844
```

| Tool                  | What it does                                                                                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `home.mjs`            | Home at each size with its first three games in turn. Prints which picture the screen used. `--flat` is a browser without 3D graphics.                                                                             |
| `chat.mjs`            | Two visitors in a party, then any steps in order: `closed open say tile picker direct many party esc galleries create t enter tab lift`. `lift` stands in for a phone's keyboard.                                  |
| `party.mjs`           | A real party between two visitors, by link or by name: the invitation, avatars, Ready, Play together. `node party.mjs 1440x900@2 390x844@2 name`; `STOP=1` ends before Ready.                                      |
| `walk.mjs`            | Films the walk of Create, Game picture by picture (`held-clock.js` holds the page's clock). `AVATAR=/models/clayground/clay-pup.vrm` for a wide avatar, `AFTER=1.9` for a shorter one.                             |
| `chat-controller.mjs` | The chat from start to end with a pretend PS5 controller.                                                                                                                                                          |
| `chat-offline.mjs`    | The open chat when the lobby goes away, and its way back.                                                                                                                                                          |
| `players.mjs`         | Second controllers and Local players: `party`, `plug<n>`, `unplug<n>`, `tap<n>b<button>`, `key:<Key>`, `click:<words_with_underscores>`, `wait`.                                                                   |
| `sign-in.mjs`         | Every state of the sign-in sidebar and what has the focus in each.                                                                                                                                                 |
| `framing.py`          | Which part of a wide picture shows at nine window sizes, as one sheet: `python3 framing.py <picture> <sheet.jpg> 0.495 0.51 1.3`. The three numbers are the game's `focus` in `catalog.ts`. Needs Pillow.          |
| `picture.cjs`         | Makes both files of a game's wide picture from one 3456 x 960 original: `node picture.cjs <original> <game id>`. With `--card left,top,width,height <out.jpg>` it cuts the game's 1280 x 720 card from it instead. |
| `demo.cjs`            | Puts three games and seven galleries in the local emulators, so that Home has something to show. Only for the local copy of `pnpm dev:local`.                                                                      |

`local-dev/start-cloud.mjs` starts the same local copy in a small container
that can't run the database emulator: `node local-dev/start-cloud.mjs`, then
`node scripts/console-home/demo.cjs`. It answers on port 13000.

Run one browser at a time on a machine without a graphics chip.

`walk.mjs` leaves numbered JPEG files and `log.json` in `OUT`. As a film:

```sh
ffmpeg -framerate 60 -i "$OUT/%04d.jpg" -c:v libx264 -crf 16 -pix_fmt yuv420p walk.mp4
```
