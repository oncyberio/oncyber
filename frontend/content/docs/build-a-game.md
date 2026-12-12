---
title: Build a game
description: Start here to make a game for Oncyber - what a game must do, what is optional (lobby arrival, avatars, animations, walking, parties, voice, results, saved data), how it gets an interface of its own, and the SDK helper for each.
order: 5.5
---

# Publishing a three.js experience on Oncyber

> For a coding agent asked to make a game, or any interactive 3D
> experience (a social place, a show, a toy), and publish it on Oncyber.
> On Oncyber all of them are "games": the same SDK, the same `oncyber`
> command, the same page. This file says what you write, what Oncyber
> already does for you, the commands from an empty folder to a link, and
> which helper does each thing. To change a space someone already has on
> Oncyber (its artworks, its layout, a game on top of it), read "Change a
> space you already have".

Read only what the task needs. Bringing a project the person already made:
"From an empty folder to a link", then "Bring an experience you already
made". Making one from nothing: "From an empty folder to a link", then the
section for what you make. Changing a space: "Change a space you already
have", nothing else. `docs/games/good-game.md` holds the rules behind each
check finding: open it when the check names one. Open the page for an area
only when you use that area.

Do every step yourself: the person you work for types nothing in a
terminal. Their one step is approving the sign-in on the page
`npx oncyber login` gives (they click Authorize, on any device; nothing
to copy back).
Some commands run long: the check and publish take 1 to 3 minutes (more on a
slow machine with no GPU), so give them a long timeout or run them in
the background and read `.oncyber/check.json` when they end. A page named
`docs/games/<name>.md` here is `npx oncyber docs <name>` in a terminal, and
https://github.com/oncyberio/oncyber/blob/main/docs/games/<name>.md on the
web.

## From an empty folder to a link

The `oncyber` command (npm package `oncyber`, Node 22.18 or newer) makes,
checks, publishes and live-edits an experience on your machine or in a
cloud sandbox. Run every command in the experience's folder, as written:

```sh
npx oncyber --version               # needs oncyber 0.2.1 or newer
npx oncyber@latest new <id> --name "Its Name"   # a working starter in ./<id> (add --experience for a place, not a game)
cd <id> && npm install
npm install --save-dev playwright   # the check's browser (`npx playwright install chromium` only if none is installed)
npx oncyber dev &                   # optional, to look at it yourself: it keeps running, so start it in the background
npx oncyber check                   # builds, then checks it in a real browser; done is exit 0
npx oncyber login                   # once: the person clicks Authorize (see 3. below)
npx oncyber publish                 # build, check, upload: prints its link on oncyber.io
npx oncyber live --once --note "what changed"   # into your open page, no reload (a development or preview site only)
```

1. **Start from the starter.** `new` writes a small, complete game
   (Lantern Tag, renamed) that passes the check as written: visitors walk a
   courtyard as their own avatars, with their party, and play a round.
   `new <id> --experience` writes a place instead (a rooftop at sunset with
   a model on it, no rounds): start there for a social place, a show or a
   toy ("An experience, not a game" below). Rewrite `BRIEF.md` (what it
   is, for whom) first, then change the code where the source says
   `STARTER:`: the world (`src/world.js`), the rules (`src/round.js`) and
   the party's match (`src/match.js`) in a game, and the interface
   (`src/ui.css`, `src/ui.js`). Keep `src/host.js`: it connects the
   experience to the page in the order the checks expect. The id is 3 to
   32 lowercase letters, digits or dashes, starting with a letter: the
   command's rule, stricter than the site's (3 to 41, starting with a
   letter or a digit).
2. **Check.** `npx oncyber check` takes a minute or two and names each
   stage as it ends. Findings come last, each with what to change. After a
   fix, `npx oncyber check --only <stage>` reruns that stage (about half a
   minute, the build and the first stages included);
   done is still the whole check exiting 0. On a machine with no GPU set
   `GAMES_CHECK_TIMEOUT_S=600`; on a small one `GAMES_CHECK_JOBS=1`.
3. **Publish.** Sign in once: `npx oncyber login`. It prints one link,
   opens it in the person's browser where it can, and waits for them to
   click Authorize. Always give the person that link too and say
   approving is all they do: it works on any device (they may be on
   their phone, not at this machine) and for a day. One run waits 100 s
   (`--wait <seconds>` for longer, up to an hour, when your shell allows
   it); "not approved yet" and exit code 3 mean only that the wait ran
   out, so run the same command again and it picks the same link back
   up, with an approval given in between (it waits a day too). Where no browser can be opened (a cloud machine, SSH, CI) the
   first run prints the link and returns at once; the command it names
   (`npx oncyber login --code`) then waits the same way. With no person
   to approve (CI), set `ONCYBER_SESSION_TOKEN` to a session token of
   the owner's instead.
   Then `npx oncyber publish` prints the link,
   `https://oncyber.io/games/<id>`. A new experience is a **draft**: it runs
   at its link with everything below, it shows under the owner's
   "My games" marked Draft, and nobody else is shown it. Oncyber's staff
   may later mark it Listed, and they pick the games the homepage shows.
   Nothing in the command does either. Page: `docs/games/publishing.md`.
4. **Change it live, where the site allows it.** Live drafts work on a
   development server or a preview site, not on oncyber.io: there you
   change the code and run `npx oncyber publish` again. On a site that
   allows them (`--site local`, or a preview's URL), publish once, open
   `<site>/games/<id>` signed in as the owner, then run
   `npx oncyber live --once --note "<what changed>"` after each change:
   the open page swaps the new code in within a second and keeps the
   visitor where they were. A draft that throws is rolled back, and the
   command prints the error with its file and line.
5. **After people play.** `npx oncyber health` says how it starts and runs
   on visitors' machines, by device.

Also: `npx oncyber look src/world.js createLantern` draws one thing alone
from six sides with its size and triangles (code cannot be seen, so look);
`npx oncyber games` lists what the account has published;
`npx oncyber link <id> <slug>` adds `oncyber.io/<slug>`;
`npx oncyber unpublish <id>` takes it down. Each command talks to the site
the experience's `package.json` names (`"oncyber": { "site": "oncyber" }`);
`--site <oncyber|local|URL>` on one command says otherwise, and each
site keeps its own sign-in.

## What Oncyber does, and what you write

Your experience runs in a sandboxed frame inside Oncyber's page. The page
is the same one every space and the lobby have, so a visitor arriving from
the lobby keeps everything they had:

| The page does this, for every experience                                                                 | You never build                          |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Oncyber's loading screen and cover, from the progress you report                                         | a splash, spinner or loading bar         |
| The visitor's identity, avatar and avatar picker                                                         | sign-in, an avatar picker, avatar saving |
| Their party (1 to 8 people who travelled together), its room, who arrived late or dropped                | sockets, WebRTC, a lobby or matchmaking  |
| The dock: voice, chat, avatar, sound, Search worlds, More (full screen, copy link, hide chat)             | a chat box, a microphone, a mute button  |
| The same dock and chat on phones, the touch stick and buttons for the actions you declare                | your own touch controls for movement     |
| Saved data per visitor, credits, the way back to the lobby (results: see below)                          | storage, a scoreboard server             |

Two of these are kept today only for a game of the site's own: a
published game's results are shown and passed to its party but not
recorded for a leaderboard, and its `page.media` (face, camera,
microphone) is not kept, so the page asks for none of them
(`docs/games/publishing.md`, "Not yet").

You write what is inside the frame: the world (three.js, or any renderer),
its rules, and an interface of its own (title, HUD, menus, round-over)
that looks like this experience and no other. You ask the page for
anything else through the SDK.

-   **The frame** is sandboxed (`allow-scripts allow-pointer-lock`, opaque
    origin, a Content-Security-Policy): no cookies, no storage, no forms,
    no popups, no microphone, no code built at runtime (`eval`,
    `new Function`), and only the network hosts you declare in
    `game.json` → `network`. Ship everything you load inside the build.
-   **The SDK** is the lifecycle runtime (`@oncyber/game-runtime/<module>`,
    source in `games/runtime/src/`) and optional kits (`games/kits/`):
    `avatar` (Oncyber avatars, name tags, emotes), `locomotion` (the
    lobby's walk, run, jump and camera), `models` (your own .glb files,
    KTX2), `physics`, `ui` (motion for your interface), `look` (the toon
    look). The `oncyber` package carries all of it; you import it by name
    and the build bundles it.

Paths on this page are the repository's. In an experience made with
`oncyber new` the same files are on your disk:

| A path on this page                            | In your folder                                  |
| ---------------------------------------------- | ----------------------------------------------- |
| `games/lantern-tag/<file>` (the starter)       | `<file>`: yours is the starter, renamed         |
| `games/runtime/`, `games/kits/`, `docs/games/` | the same path under `node_modules/oncyber/sdk/` |

Know before you start:

-   The starter's interface is Lantern Tag's own (night blue, lantern
    light). Yours is another experience: draw its interface from its own
    world ("An interface of its own" below). The check warns
    (`UI_STARTER`) while it still wears the starter's.
-   The report is `.oncyber/check.json` and its screenshots are in
    `.check/`: look at them. `in-page.png` and `in-page-phone.png` show
    the game inside Oncyber's page (header, dock, Credits), as visitors
    see it; `screenshot.png` is the game's frame alone. A passing check prints a scene profile; a
    number over budget is a `warning SCENE_...` line that says what to
    change (`docs/games/scene-profile.md`). Warnings do not block a
    publish.
-   `oncyber dev` and the check have no account, so they draw stand-in
    bodies, not real avatars: real ones show on the published page.
-   Every message kind, who sends it and the file on each side that
    handles it is one list: `games/runtime/messages.json`.
-   One larger world is written up with the code of its parts: a
    painterly flight through a valley, `docs/games/painterly-flight.md`.

## An experience, not a game

A place to be together (a hangout, a gallery, a show, a toy) is published
like a game and gets the same page: avatars, parties, voice, chat, the dock.
Start it with `npx oncyber new <id> --experience`, which passes the check as
created. What makes it an experience is in `game.json`:

```json
"format": "world",
"party": {
    "sizes": [1, 8],
    "formats": [
        { "id": "together", "label": "Hang out together", "sizes": [2, 3, 4, 5, 6, 7, 8] },
        { "id": "hangout", "label": "Hang out", "sizes": [1, 2, 3, 4, 5, 6, 7, 8] }
    ],
    "solo": "hangout",
    "shared": "The roof is one place for everyone who comes up.",
    "late": "A member who arrives later steps onto the same roof.",
    "dropped": "Their avatar goes; everyone else carries on.",
    "extra": "Everyone is on the roof together; nobody waits for a seat."
}
```

-   No `results`, no `saved` and no `play`: there is no round to finish.
    The check skips results and the live party match, and still runs the
    rest (arrival, walking, avatars, devices, leaving).
-   **Who sees whom.** With `"format": "world"` and `party.shared`, everyone
    at its link is in one room: each visitor sees the others as their
    avatars, moving where they walk, whether they came with a party or
    alone. You write no networking for it: send your visitor's pose
    (`bridge.pose` in the starter) and draw the `peers` the page sends
    (`kit.setPeers`). Between visitors who are not one party only poses
    travel: the `net` relay and the party's match channel exist only in a
    party's room.
-   **How friends get there.** A published experience has no card in the
    lobby yet, so it is reached by its link (and from the homepage, if
    Oncyber's staff pick it). Send your friends the link: everyone who
    opens it is in the one room above.
-   **What everyone should see the same** (the sun, a light show, a song on
    a loop) comes from the wall clock: `Date.now()` modulo the cycle. Clocks
    agree to within a second or so, and nothing is sent. Gameplay timing
    still counts `update(seconds)`.
-   **Your models**: put `.glb` files in `public/models/` and see "Your own
    model files" below. The starter loads one that way.
-   `bot.json` walks around and `scenario.json` checks the arrival: keep
    both true to what the place does (the starter's are examples).

## Bring an experience you already made

Most people arrive with something that already runs: a three.js scene, a
Vite or plain HTML project, maybe its own player, controls, UI or server.
Don't rewrite it. Move it into a starter that already fits Oncyber, and
keep everything that makes it theirs.

1. **Read their project first.** Find the entry, where the renderer is
   made, the animation loop, how files are loaded, the input listeners,
   the interface (HTML over the canvas), sound, and any networking. Note
   what Oncyber's page already does for them (the table above): a loading
   screen, sign-in, chat, a mute or full-screen button of their own go.
2. **Ask the person, once, only what you can't tell from the code.** One
   message, each question with the answer you'd pick and why:
    - **Game or experience?** Rounds, scores or a winner make it a game
      (`npx oncyber new <id>`); a place to be makes it an experience
      (`npx oncyber new <id> --experience`).
    - **Avatars.** Use Oncyber's (each visitor arrives as their own avatar,
      with a name tag and the avatar picker, the same as the lobby), or
      keep their own character? Default: Oncyber's, unless the character
      *is* the experience.
    - **Walking and camera.** The lobby's walk, run, jump and third-person
      camera (`@oncyber/kit-locomotion`), or their own controls? Default:
      the lobby's for a place you walk around; theirs for a vehicle, a
      flight, a puzzle.
    - **Other people.** Everyone at the link together, people who came as
      a party together, or alone? Default: everyone together for a place
      (`"format": "world"` with `party.shared`).
    - **Their own multiplayer, if they have one.** Replace it with
      Oncyber's (poses for everyone, the match channel inside a party),
      or keep their server? A server of their own stays possible: declare
      its host in `game.json` → `network` (https and wss only). Default:
      Oncyber's, so avatars, parties and voice line up.
    - **Things to collect or change** (pickups, doors, scores). Each
      visitor's own, or shared? Default: each visitor's own. Shared works
      only between people in one party (`net` or the match channel);
      between everyone at a link only poses travel.
    - **Their interface.** Keep it, as theirs, with its own typeface (even
      a system one: the "nobody's font" rule is for new interfaces). It
      stays inside the safe areas and loses whatever the page already
      shows.
    - **The name, a one-line tagline and a short description**, if the
      project doesn't say.
   Then go on with the answers; don't stop again for small choices. If no
   answer can come (you run unattended), take the defaults above and say
   which you took when you give them the link.
3. **Make the starter beside their project**: in the folder above
   theirs, `npx oncyber new <id> --experience` (or without the flag for
   a game). The id is usually their folder's name, which is taken there:
   pick `<their-folder>-oncyber` as the id. Then copy their assets
   (models, textures, sounds) into `<id>/public/` (models in
   `public/models/`) and `npx oncyber look` each model there, to see it
   is what they call it. Their code goes in `src/`, not `public/`. Then
   move it in:
    - Imports from a CDN (an importmap, `unpkg`, `esm.sh`) don't load in
      the sandbox: import `three` and the rest from npm, as the starter
      does (`import * as THREE from "three"`).
    - Their scene setup goes in `prepare()` (or `src/world.js`); make the
      renderer on `graphics.canvas` (WebGLRenderer or WebGPURenderer) and
      size it in `resize()` from `graphics.width`, `height`, `pixelRatio`.
    - The body of their animation loop goes in `update(seconds)`. Delete
      their `requestAnimationFrame`: the host owns the clock.
    - Their files go in `public/`, listed in `runtime.assets`, loaded with
      `services.asset(path)`; their `.glb` files with the models kit (made
      KTX2 at build). Credit each one.
    - Their key, mouse and touch listeners become actions in `game.json` →
      `runtime.input`, read from `context.input` and `context.pressed`.
      The starter already binds W A S D, Shift and Space (jump): read
      `runtime.input` first and give their actions other keys, or drop
      the starter's binding they replace.
    - The starter's rooftop (`createWorld` in `src/world.js`), its sky,
      its title card in `src/ui.js` ("A rooftop at sunset") and its
      `cyber.mypinata.cloud` network entry go when their world replaces
      it: keep only what their place uses.
    - Their sounds play into `context.audio.output` (`docs/games/sound.md`).
    - Their HTML interface moves into `index.html` and `src/ui.js`, with
      its own look kept (`src/ui.css`), inside `--oncyber-safe-*`.
    - With Oncyber's avatars and walking, keep the starter's player,
      camera and arrival code and put their world around it; their own
      character can stay as the figure shown for a visitor with no avatar
      (`createFigure` in `src/world.js`). Tell them their camera is now
      the lobby's. With their own avatars or controls, keep theirs and
      drop the starter's.
    - Where visitors arrive (the spawn in `src/game.js`) needs about 6 m
      of ground straight ahead that the walk is not stopped on (what
      `constrain` in `src/world.js` keeps visitors out of): the check walks
      the lobby's walk from there and compares the distance.
    - Their title: the page's header already shows the name, so keep
      their title as part of the place (a sign, a title card) rather than
      a second label at the top.
    - A silent place is fine: take `audio` out of `game.json`'s
      capabilities, and the starter's sound out where it is used
      (`connectGameAudio`, `sound.setTalking` and `audio: sound` in
      `src/host.js`, `createSound` in `src/game.js`, then `src/sound.js`);
      the check then skips its sound stage.
    - The rooftop's sculpture, if their place has none: its file
      (`public/models/sculpture.glb`), its entry in `runtime.assets` and
      its credit in `game.json`, its load in `src/game.js` and the
      `sculpture` that `inspect()`, `bot.json` and `scenario.json` check.
      Have those check something of theirs instead.
    - Drop what the starter has that their place doesn't (the rooftop's
      golden-hour sign and its Cinzel typeface: the host's font import,
      its credit and its licence file), and rewrite its `README.md`.
4. **Rewrite `BRIEF.md`** to say what it is, keeping every heading the
   starter's has (the check wants all of them filled in, and `## Inspect`
   to name every key `inspect()` returns, `position` and `arrival`
   included). Then make `bot.json` and
   `scenario.json` walk or play it, and run `npx oncyber check` until it
   exits 0. Open `.check/in-page.png` and `.check/in-page-phone.png`: the
   place as visitors see it, inside Oncyber's page, with its header and
   dock on top. Then sign in and `npx oncyber publish` (step 3 of "From an
   empty folder to a link"), and give the person the link it prints.

## Change a space you already have

Some people come with a space, not a project: a gallery or a world they
made in Oncyber's studio. If they own it or edit it, you can change it from
the terminal, as files, with the same `oncyber` command. It is not a game:
no check and no publish; a push is live.

```sh
npx oncyber login                        # once; its link works on any device, for a day
npx oncyber world spaces                 # theirs: name, link, id
npx oncyber world pull <space>           # -> <id>.world.json: info, artworks, kitbash
npx oncyber world push <space>           # sends what you changed
npx oncyber world script reference       # what a world script may use: read it first
npx oncyber world script pull <space>    # -> <id>.world-script.js
npx oncyber world script check <file>
npx oncyber world script push <space>    # open spaces take it without a reload
```

`<space>` is its link, its address or its id. The content file moves,
turns and resizes their artworks and edits the kitbash (terrain, meshes,
lights, water, arrival). The world script is code that runs on top of the
space for every visitor, sandboxed: a mini game, characters, things that
move, a HUD. Say what you will change before the first push, since
visitors see it at once. The whole page: `docs/games/spaces.md`
(`npx oncyber docs spaces`).

## Required of every game

| What                 | How                                                                                                                                                                                                                     | Page                                |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| The lifecycle        | The game module's default export returns `prepare`, `enter`, `update`, `suspend`, `restore`, `dispose`, `inspect`. The host owns the clock: no `requestAnimationFrame` or timers for gameplay; count `update(seconds)`. | `docs/games/contract.md`            |
| One message contract | Talk to the page only through `connectPage()` (`@oncyber/game-runtime/page`). Every message is `oncyber:game:<kind>`.                                                                                                   | `docs/games/contract.md`            |
| Declared input       | Every action is in `game.json` → `runtime.input` with its keyboard, touch and gamepad binding. Read `context.input`, `context.pressed`, `context.deltas`. No raw key, touch or gamepad listeners.                       | `docs/games/keys-focus.md`          |
| The page's keys      | Escape, Enter and NumpadEnter belong to the page; M is yours (the page takes it only with Cmd or Ctrl). Typing in chat must not move the player.                                                                                                                           | `docs/games/keys-focus.md`          |
| Devices              | `game.json` → `devices` lists what works: `desktop`, `phone`, `gamepad`. The site offers the game only on those. Claim a device only when it passes.                                                                    | `docs/games/devices.md`             |
| Loading and pausing  | Report progress; the page shows the loading. Never make a loading screen, splash, spinner or progress bar of your own unless your human explicitly asks for one. Signal the first frame before `ready`, redraw on resize. One pause path: a solo game suspends, a match between people never does.                                                                      | `docs/games/loading-and-pausing.md` |
| Sound                | All sound goes through the SDK's one output (`connectGameAudio`). The page owns volume, mute and the first gesture. No private mute.                                                                                    | `docs/games/sound.md`               |
| Screen space         | Keep the HUD inside the page's safe areas (`--oncyber-safe-*`).                                                                                                                                                         | `docs/games/safe-area.md`           |
| Chat and voice       | Never build your own. No `getUserMedia`, no `RTCPeerConnection`, no chat box.                                                                                                                                           | `docs/games/voice-chat.md`          |
| A party statement    | `game.json` → `party` says what a party of 1 to 8 is offered and what late, dropped and extra players get. A solo option at every size. A solo-only game states that; it still needs the statement.                     | `docs/games/party.md`               |
| A bot                | `scenario.json` and `bot.json` play the game with nobody at the keyboard, reading `inspect()`.                                                                                                                          | `docs/games/good-game.md` rule 5    |
| Credits              | Every bundled file is in `game.json` → `credits`: someone else's with its author and licence, one you made yourself (drawn, recorded, generated by your own code) as `{ "origin": "own", "files": [...] }`. A model from an AI generator trained on others' work is not own-made: credit where it came from. Things drawn in code need nothing. | `docs/games/credits.md`             |

Every message kind, who sends it and the file on each side that handles it
is one list: `games/runtime/messages.json`. A game never posts a kind that
is not in it; the SDK's helpers send them for you.

### The host, in order

The host is the small file that connects the lifecycle to the page. The
order matters and the checks depend on it:

1. `createPartyLink()` first, if the game uses parties, then
   `const page = connectPage()`.
2. Everything else that talks to the page, before `hello`:
   `watchSafeArea()`, `connectVoice()`, `connectGameAudio()`,
   `connectAvatar()`, `createDeparture()`, `connectSavedData()` and any
   other `connect*` the game uses.
3. `page.hello()`, then `await page.identity()`.
4. `session.prepare()`, draw one frame, then `page.ready()`.
5. `session.enter({ ...poses, ...(await page.enterData()) })`.
6. Draw two frames of the arrival, then `page.arrivalReady()`. Hold the
   visitor still until the page reveals the game: the page's message is
   `entered`, which `connectPage()` hands you as the `revealed` event
   (`page.on("revealed", ...)`, or `page.revealed` once it has come).
7. Pass later changes on: `page.on("party", (trip) => session.party(trip))`.

A visit opened with `?check=<stage>` is the check driving the game. Play
`scenario.json` (`runCheck`) on the plain check visit only; skip it for the
`avatars`, `party`, `results`, `locomotion`, `saved` and `process` visits.
See the starter's `src/host.js` (`games/lantern-tag/src/host.js`).

### What the game may ask its host

The game module (`src/game.js`) never talks to the page. It asks its host
through `context.services`, and `game.json` → `runtime.capabilities` lists
what it may ask for; the runtime refuses anything else with
`CAPABILITY_NOT_GRANTED` before the host hears it.

-   `assets`, `avatar` and `audio` are the runtime's names: files listed in
    `runtime.assets` (`services.asset(path)`), the visitor's avatar
    (`services.avatar(url)`), and "this game makes sound".
-   Every other name is the game's own. A call such as
    `services.call("travel", "lobby", null, signal)` reaches the
    `call(capability, operation, value)` in `src/host.js`, which answers it
    with the runtime helper for it. The starter has `travel`, `results` and
    `saved`.
-   To add one: list the name, answer it in the host's `call`, pass plain
    JSON both ways.

Page: `docs/games/contract.md`, "What the game may ask its host".

## Optional: fitting in with Oncyber

Each of these is opt-in or has a stated way to opt out. Use the ones the
game's idea calls for.

### Arrive from the lobby and leave back to it

A visitor from the lobby should land standing in the game's world, able to
walk, with "start" as a choice. `enter(continuity)` carries how they came:
`continuity.arrival` is `{ from: "lobby", view }` or
`{ from: "direct", view: null }`. `view` is the lobby's last camera relative
to the avatar's feet; open on the same picture.

-   Declare `"arrival": { "walkable": true }`.
-   Never hard-code the camera. The locomotion kit's
    `arrival(view, { at, facing, avatarHeight })` returns it in your space.
-   A title screen is for direct visits only.
-   Leaving is the mirror: declare `"departure": "matched"` and send every
    exit through `createDeparture(...).leave()`
    (`@oncyber/game-runtime/departure`). The last frame is the avatar alone
    on black.

Pages: `docs/games/good-game.md` rules 1 and 2, `docs/games/departure.md`.
A game with no body to stand (a board seen from above) opts out with
`"avatars": { "arrival": "none", "arrivalWhy": "<one sentence>" }`.

### Avatars

Draw the visitor and other players as the avatars they arrived with.

```js
import { createAvatarKit, loadVRM } from "@oncyber/avatar-kit";
import { createKTX2Loader } from "@oncyber/kit-models";

const ktx2 = createKTX2Loader(renderer); // avatars may carry KTX2 textures
const kit = createAvatarKit({
    services,
    motion, // the starter's src/motion.js: async () => createMotion()
    load: (bytes) => loadVRM(bytes, { ktx2 }),
    height: 1.75,
});
scene.add(kit.self.root, kit.group); // the visitor, and everyone else
await kit.loadSelf();
page.on("peers", (players) => kit.setPeers(players));
kit.arrival.stage(continuity.arrival.view); // crouched, hands empty
page.on("revealed", () => kit.arrival.enter()); // the page's `entered`: stand up
kit.update(seconds, camera); // every frame
```

-   Others see you move because the host sends your pose to the page each
    frame: `page.pose(kit.pose(position, heading))` (in the starter,
    `bridge.pose` in `src/host.js`); `page.on("peers")` brings theirs.
-   `oncyber dev` and the check have no account, so they draw stand-ins,
    not real avatars. Real ones show on the published game's page
    (`<site>/games/<id>`, or a live draft there).
-   Avatars load only through `services.avatar()`, so only ones the page
    vouches for. Declare the avatar host in `network`
    (`cyber.mypinata.cloud`).
-   A visitor with no avatar still appears. The kit's stand-in body is too
    dark for the departure check; draw your own simple figure for that case.
-   Name tags and talking indicators over other players come with the kit.
    They hide behind walls and scenery. A tag of your own keeps the depth
    test on (a DOM label tests line of sight first): a name seen through a
    wall gives away who is in the next room (`TAGS_THROUGH_WALLS`). A DOM
    label also hides when its player is off screen or behind the camera;
    if its CSS sets `display`, add `[hidden] { display: none }` or the
    `hidden` attribute does nothing and the label sticks to the screen edge.
-   To opt out: `"avatars": { "others": "other", "why": "<one sentence>" }`.

Changing avatar: never draw your own picker and never save an avatar. Ask
the page for its picker and wear what the visitor chose.

```js
import { connectAvatar } from "@oncyber/game-runtime/avatar";

const avatars = connectAvatar();
button.hidden = !avatars.available; // no page, no picker
button.onclick = () => avatars.ask(); // the page shows its picker
avatars.on((avatar) => kit.wear(avatar.url)); // swapped in place
```

-   Let `services.avatar()` serve `avatar.url` before you wear it (the host
    vouches for it, as for the visitor's first avatar).
-   Say so in `game.json`: `"avatars": { "change": true }`. The check then
    hands the game another avatar and fails if it is not worn
    (`AVATAR_CHANGE`).
-   Worked example: the Avatar button in `games/lantern-tag/src/host.js`.

Page: `docs/games/avatar-kit.md`.

### Animations

-   The kit plays idle, walk, run, jump, the double jump, the fall and
    wave on any Oncyber avatar. Feed it what the walker knows:
    `kit.self.motion = { speed, air, jumps: walker.state.jumpCount, vy }`.
    Sits and emotes blend in and out of the pose; never stop the mixer
    (`stopAllAction` drops the body to its T-pose for a frame).
    A game made with `oncyber new` gets them from the starter's
    `src/motion.js` (`games/lantern-tag/src/motion.js`), which makes
    those clips in code: keep it and pass it as the kit's `motion`.
-   What others see is the motion your pose carries, not your bones. The
    pose sends one code: idle, walk, run, in the air, wave, or one of the
    lobby's emote names (`EMOTE_ORDER` in
    `games/kits/avatar/src/motion.ts`: `HIPHOP`, `MOONWALK`, `SITTING`,
    ...). `kit.self.motion = { wave: true }` waves, and everyone sees it.
-   `kit.emote("<name>")` plays a lobby emote, and sends it, only when the
    kit was given clips for it through its `emotes` option. The lobby's own
    clip files are not in the package (their files have no recorded licence
    yet), so outside the repository it plays nothing unless you pass clips
    of your own under those names. In the repository, bundling the lobby's
    needs an exception in `games/licenses.json`, which is a person's
    decision, not yours.
-   The kit cannot play a game's own clip files on its rig. For a game
    motion (a swing, a throw) pose the bones yourself with
    `kit.self.manual = true`. Bones posed by hand are seen by nobody else:
    others still see the motion code your pose sends.
-   Clips must write every bone every frame, or the arrival crouch leaves
    the avatar sunk in the floor.

### Walking like the lobby

If the visitor walks, use the locomotion kit so it feels like the lobby
(W A S D, Shift to run, Space to jump, drag to look). Declare
`"locomotion": "lobby"`.

```js
import {
    arrival,
    createJumpInput,
    createWalker,
    dragLook,
    phoneView,
    updateCamera,
} from "@oncyber/kit-locomotion";

const phone = phoneView(); // the lobby's camera is 30% closer on a phone
const arrived = arrival(view, { at: spawn, facing: 0, avatarHeight: 1.75, phone });
const walker = createWalker(
    { ...spawn, rotation: arrived.avatarRotation },
    { scale: arrived.scale, constrain: keepInsideWalls }
);
const follow = arrived.camera; // the lobby's third-person camera, in your space
const jump = createJumpInput();

// In update(context, seconds): the actions game.json declares (up, down,
// left, right, run, jump, lookX, lookY), never key listeners of your own.
const { input, pressed, deltas } = context;
if (deltas.lookX || deltas.lookY)
    dragLook(follow, deltas.lookX * 100, deltas.lookY * 100);
if (pressed.jump) jump.queue();
const strafe = input.right - input.left;
const forward = input.down - input.up; // -1 walks ahead
updateCamera(follow, seconds, Math.abs(strafe) + Math.abs(forward) > 0.05);
const pose = walker.advance(seconds, {
    strafe,
    forward,
    yaw: follow.yaw,
    running: input.run > 0,
    jump: jump.read(seconds),
});
```

-   Don't write a walk controller or copy the speeds. The starter's
    `src/game.js` (`games/lantern-tag/src/game.js`) does all of this,
    with the touch stick and gamepad look; copy it from there.
-   Place the avatar and aim the camera from the same `pose` (also
    `walker.shown`), never `walker.state`: that one moves in whole steps
    and the avatar shakes against the view on a 120 Hz screen.
-   Stop the walker when input is paused (`walker.place({})`), or typing in
    chat slides the visitor.
-   A game about another way of moving (skating, driving, a fixed court)
    leaves `locomotion` out.

Page: `docs/games/locomotion.md`.

### Multiplayer and parties

People travel in groups of one to eight. The page puts a party in a room of
its own and tells the game who is there in one message, the trip:
`continuity.trip` in `enter()`, then `party(trip)` when it changes.

```js
import { createPartyLink } from "@oncyber/game-runtime/partyLink";

const link = createPartyLink();
link.on("arrived", ({ member, late }) => {});
link.on("dropped", ({ member }) => {}); // their seat is held 20 seconds
link.on("host", ({ self }) => {}); // one member simulates; it can change
```

-   `link.roster` lists members with a stable `id`; key scores and seats by
    it. Members play each other over the match channel through the link.
-   Don't open your own sockets or WebRTC. The slower `net` relay (about
    five packets a second) is for turn state only.
-   The match channel and `net` exist only in a party's room. Visitors who
    are not one party (everyone at a shared experience's link) share only
    their poses (`page.pose`, and the `peers` the page sends).
-   A published game has no lobby card yet, so visitors reach it by its
    link (and from the homepage, if Oncyber's staff pick it). Someone who
    opens the link plays alone, unless the game is one shared place
    (`"format": "world"` with `party.shared`, "An experience, not a game"
    above), where everyone at the link is in one room.
-   Decide and write down what a late, dropped and extra player gets.
-   A game that is one shared place for everyone declares `"shared"` with a
    sentence saying why.
-   There is no helper yet for handing a running match to a new host or for
    late joins; the starter's `src/match.js` (`games/lantern-tag/src/match.js`)
    is a worked example.

Page: `docs/games/party.md`.

### Physics

Things that fall, roll, stack and get knocked over: use the physics kit,
never an engine of your own. It is tumble (`tumble.js`, WebAssembly,
deterministic: the same steps give the same bits in every browser and on
the server). Pin the build Oncyber pins:
`npm install --save-exact tumble.js@0.0.0-canary-20261123-89d3af2b`.

```js
import * as tumble from "tumble.js";
import wasm from "tumble.js/tumble.wasm?url";
import { createPhysicsWorld, createBodySync } from "@oncyber/kit-physics";

await tumble.init({ wasm }); // in prepare()
const physics = createPhysicsWorld(tumble);
physics.add({
    shape: "box",
    size: [40, 1, 40],
    motion: "static",
    position: [0, -0.5, 0],
});
const ball = physics.add({
    id: "ball",
    shape: "sphere",
    radius: 0.3,
    position: [0, 4, 0],
});
const sync = createBodySync(physics);
sync.link(ball, ballMesh); // or sync.instances(handles, instancedMesh)
physics.advance(seconds); // in update(seconds), then:
sync.update();
```

-   Step only in `update(seconds)` through `advance`: fixed 60 Hz steps.
-   Many bodies of one shape: one `InstancedMesh` (`sync.instances`), not a
    mesh each.
-   In a party the room can step the world on the server, the authority
    for everyone: the host sends the scene and players push
    (`connectServerPhysics` from `@oncyber/kit-physics/link`);
    `followServer` keeps the frame's copy on the room's state.
-   `physics.dispose()` in `dispose()`.

Page: `docs/games/physics.md`.

### Voice and chat

They already work: the visitor's lobby chat and microphone carry on in the
game with no code. Optionally place voices in space and show who is talking:

```js
import { connectVoice } from "@oncyber/game-runtime/voice";
import { GAME_MESSAGE_PREFIX } from "@oncyber/game-runtime/contract";

const voice = connectVoice(GAME_MESSAGE_PREFIX.slice(0, -1));
voice.setPoses(listener, players); // where voices come from
voice.onTalking((ids, self) => {}); // who is talking
```

Page: `docs/games/voice-chat.md`.

### Camera and microphone

The frame can't open either; the page owns them. Declare `page.media`
(`"face"`, `"camera"`, `"microphone"`) in `game.json`, then ask from a
button and read what the page hands over. For a face, ask for `face`: the
page tracks it and the game gets expression weights and head pose, never
the picture.

```js
import { connectMedia } from "@oncyber/game-runtime/media";

const media = connectMedia();
media.onFace((face, at) => {}); // { shapes: { jawOpen, ... }, matrix } or null
media.onCameraFrame((frame, at) => {}); // ImageBitmap, closed after the call
media.onMicrophone((samples, rate, at) => {}); // mono Float32Array
button.onclick = () => media.ask({ face: true });
```

-   Not yet for a game you publish: the page keeps `page.media` only for a
    game of the site's own, so for yours `media.ask()` answers
    `unavailable`. Design the game to work without it.

Page: `docs/games/media.md`.

### Live editing

Run the factory through `LiveSession` (`@oncyber/game-runtime/live`) and
call `connectLive(session)` in the host, as the starter does. Live drafts
work on a development server or a preview site (`--site local`, or the
preview's URL), never on oncyber.io: there, publish again. On such a site,
once the game is published there, open `<site>/games/<id>` signed in
as its owner and run `npx oncyber live --once --note "<what changed>"`: each
saved version is swapped into that page without reloading, and the page
shows the note and the changed files to whoever is watching.

A swap makes a new instance of the game and hands it the old one's state:
`suspend()` saves it, `restore(saved, how)` takes it. `how.handed` is true
when another version saved the state (a swap, or a rollback) and false
after a pause, when everything is still in memory. On a handed state, put
the visitor back where they were, in the screen and the round they were
in: a draft must never send them to the start again. `kept(key, make)`
holds what every version reuses (the renderer, loaded models).

```js
function restore(saved, how) {
    if (!how.handed) return; // a pause: nothing was lost
    if (saved.screen === "play") startRound(saved.round); // not the title
    walker.moveTo(saved.at);
}
```

In this repository: `pnpm games:live <id> --push --site <url>`.
Page: `docs/games/live.md`.

### Results and the leaderboard

A game with matches (`"format": "match"`) reports exactly one result per
finished match and none for a match left early.

```js
import { createResults } from "@oncyber/game-runtime/results";

const results = createResults((result) => page.post("result", { result }));
results.begin(); // a match starts
results.report({ format: "solo", teams, winner: 0 }); // once, when it ends
results.abandon(); // left unfinished
```

A result needs at least two sides. A solo score game reports the visitor
against a named CPU side. Only results a whole party agrees on count for the
leaderboard. For a game you publish, results are not recorded yet: the
page shows the result card and passes it to the party, and the game hears
`result-status` `unrecorded` (`docs/games/publishing.md`, "Not yet").
Page: `docs/games/results.md`.

### Saved data

The frame has no storage: the page keeps what a game saves. Declare each
key in `game.json` → `saved` with a scope, a `stateVersion`, a size limit
and a `sample`, then read and write it in the host with `connectSavedData`
(`@oncyber/game-runtime/saved`). The starter keeps one key, the visitor's
best round:

```json
"saved": {
    "best": { "scope": "visitor", "stateVersion": 1, "maxBytes": 64, "sample": { "caught": 12 } }
}
```

```js
// src/host.js, before page.hello()
const saved = connectSavedData({ namespace: "<id>", declared: manifest.saved });
// ...and in the host's call(), so the game can ask by name:
if (capability === "saved" && operation === "get") {
    const read = await saved.get(value?.key); // never throws
    return { value: read.value, outcome: read.outcome };
}
if (capability === "saved" && operation === "set")
    return (await saved.set(value?.key, value?.value)).ok;

// src/game.js, with "saved" in runtime.capabilities
const answer = await services.call("saved", "get", { key: "best" }, signal);
```

-   Read a key before you write it, and treat what comes back as input: a
    save can be missing, from an older version, or `unavailable`. Never
    write over a value that only failed to load.
-   A published game keeps each visitor's own values and nothing shared:
    `visitor` keys only, 8 at most, 16 KiB each. Signed in, they follow the
    account to every device; a guest's stay in that browser. The check
    fails any other key (`SAVED_NOT_KEPT`).
-   The page learns a game's keys when it is published. A new key works
    after the next `npx oncyber publish`, not in a live draft.
-   Never save sound settings or results.

Page: `docs/games/saved-data.md`.

### The toon look

A toon game (stylised, flat colours, outlines) uses the look kit, so every
Oncyber toon game has the same crisp colours: the colours you pick appear
as picked, the shadow side is a cooler version of the surface instead of a
grey one, ink lines are drawn on silhouettes and creases and fade with
distance, a light bloom, SMAA, at the screen's own pixel density.

```js
import * as THREE from "three";
import {
    LOOK_RENDERER_OPTIONS,
    addLookLights,
    createLook,
    toonMaterial,
} from "@oncyber/kit-look/three";

const renderer = new THREE.WebGLRenderer({ canvas, ...LOOK_RENDERER_OPTIONS });
const look = createLook({ renderer, scene, camera });
const { sun } = addLookLights(scene); // aim it, give it a shadow
const grass = toonMaterial(0x3fbf5a); // MeshToonMaterial on the look's ramp
look.setSize(width, height, phone); // where the game resizes
look.render(); // in place of renderer.render(scene, camera)
```

-   Pick colours as you want them seen: there is no tone mapping, so a
    colour is not dimmed or shifted on screen.
-   Light with `addLookLights` (or `applyLookLights` on your own sun and
    sky) and nothing else bright: extra light washes colours out. Aim the
    sun at about 45 degrees from the side and let toon meshes cast and
    receive shadows: big shadow shapes are much of the look.
-   The look is half the pipeline and half the art: light base colours for
    large surfaces with saturated accents, surface detail (stripes, checks,
    grain), a sky with shapes in it.
-   Don't add outline shells or an outline pass: the look draws the ink.
-   Don't turn on the renderer's antialias, set a pixel ratio or a tone
    mapping yourself: `createLook` and `look.setSize` do.

Page: `docs/games/look.md`.

## An interface of its own

The page around the game is Oncyber's and plain on purpose. Everything
inside the frame is the game's: its title, menus, HUD and round-over screen
look and move like this game and no other. A visitor should know which game
they are in from one button.

-   **Draw it from the game's world.** A palette from the world's colours,
    one icon that is a thing in the world, one typeface with character.
    Not the starter's look, not another game's, not Oncyber's plain one.
-   **Everything answers.** A button goes down under the finger, a number
    that changes pops, something won flies to its counter, a card lands on
    a spring. Nothing just appears.
-   **Values drive the art.** The game says what is true (a count, the
    share of time left, a state); the interface draws it as a bar, a ring,
    a colour. Bind a value once and write it every frame; never build HTML
    in the game loop.
-   **Move like the world.** Two or three motions from the game's fiction,
    used everywhere: a lantern sways, a racing panel skews, a slime
    wobbles. The helpers stop for a visitor who asked for less motion.
-   **Draw every state**: pressed, in focus, chosen, running out, won.

```js
// src/host.js: one of the kit's eight open display faces. Credit it.
import "@oncyber/game-ui/type/fredoka.css";

// src/ui.js: the interface, a module of its own
import { bindNumber, burst, fly, meter } from "@oncyber/game-ui/juice";

const showCount = bindNumber(countEl, {
    onRise: () => burst(iconEl, { shape: "spark" }), // pops, then sparks
});
const setTime = meter(clockEl); // writes --value, 0 to 1, for CSS to draw

showCount(round.score); // every frame: writes only when it changes
setTime(round.left / round.total);
await fly(caughtAt, iconEl); // what was won flies to its counter
```

| To do this                              | `@oncyber/game-ui/juice`                              |
| --------------------------------------- | ----------------------------------------------------- |
| A value changed; no, or danger          | `pop(el)`, `shake(el)`                                |
| A card or rows arrive; something leaves | `enter(el)`, `stagger(list)`, `await leave(el)`       |
| A number, a bar or ring, a named state  | `bindNumber(el)`, `meter(el)`, `setState(el, "low")`  |
| A total counts itself up                | `roll(el, total, { onStep })`                         |
| A reward here; a won thing flies there  | `burst(el)`, `await fly(from, to)`                    |
| The same springs in CSS                 | `installSprings(root)`: `--juice-pop`, `--juice-enter` |

-   Keep the interface in a module of its own that the live entry imports
    (the starter's `src/ui.js` and `src/ui.css`): `oncyber live` then
    restyles it in the open page. The game calls it with values; it never
    reaches into the game. Import the typeface from the host module.
-   Menus are driven by the actions `game.json` declares, not by key
    listeners of their own. Every piece is marked `data-hud` and stays in
    the safe areas. The loading is the page's: no splash in the game's
    look.
-   A typeface is someone's work: paste the face's
    `games/kits/ui/type/fredoka/credit.json` into `credits` and copy its
    `OFL.txt` to the game's `public/licenses/`. The check's finding for an
    uncredited face says exactly this.
-   `@oncyber/game-ui/oncyber-ui.css` is Oncyber's own plain look. It is
    for a tool or a first sketch; a game's screens built from it get
    `UI_PLAIN` (`docs/games/ui-kit.md`).

Page: `docs/games/interface.md` (the rules, every helper, the typefaces,
the two warnings).

## The world: shape it in code, and look at it

A game's things are three.js code: one function for each thing, which
builds it and returns it. That is the whole pipeline for most things: no
modelling tool, nothing to download, and a change is one edit (a model
file of your own works too: "Your own model files" below). What code does not give is
a view of what it made. So look, each time a shape changes:

```sh
npx oncyber look src/world.js createLantern     # the starter's lantern, alone
npx oncyber look src/world.js createLantern --args '{ "level": 1 }' --paper dark
npx oncyber look src/world.js createWorld --span 30   # the yard, not the fields round it
npx oncyber look public/models/statue.glb       # a model file, as it is
```

In about two seconds it writes `.oncyber/look/<name>.png`: one sheet of six
views (three-quarter, front, right, three-quarter from behind, back, top)
with a 1.75 m visitor beside the thing, a grid on the ground, and its
origin and its front marked. It prints what it measured:

```
  size       0.59 m wide, 2.52 m tall, 0.68 m deep
  stands     on the ground (its lowest point is at y = 0)
  origin     under its middle
  triangles  74 in 4 meshes, 1 sprite, 5 draw calls (under 0.1% of the 100,000 a phone's frame carries)
  faults     none measured
```

-   **Open the picture, every time.** The lines are what can be measured.
    Whether it looks like a lantern is only in the picture.
-   **One function for each thing.** It returns a `Group` or a `Mesh`, or
    an object that keeps it under `root`, and every argument has a
    default. Metres, y up, standing on y = 0 with its origin under its
    middle, its front to +z. It builds and nothing else: the game places
    what it returns. The starter's `createLantern` and `createBearer` in
    `games/lantern-tag/src/world.js` are two.
-   **`faults` are what will draw wrong**: the back of one-sided faces
    (the game draws nothing there, a hole: close the shape, or give that
    material `side: THREE.DoubleSide`), positions that are not numbers, a
    file it asked for that did not come (a texture's path), an error it
    logged (a shader that did not compile), more triangles than a phone's
    whole frame.
-   **`notes` are facts to weigh**, right in one thing and a mistake in
    another: a part that touches no other part, metal with no environment
    to show, forty meshes that could be one `InstancedMesh`.
-   **`heaviest`** names the geometry that costs most, with the segment
    numbers that set it: a pole needs 8 sides, not the default 32.
-   **When it cannot draw, it says why and exits 1**, with the place in
    your source: the line of a syntax error or of an import that does not
    resolve, the error your function threw, the exports a file has.
-   A model file is right for a thing made somewhere else (an avatar, a
    scan). `look` says what the file does not: its size in metres, which
    way it faces, where its origin is, its triangles, textures and bytes.

Page: `docs/games/shapes.md` (the conventions, every line and note, the
flags, and the shapes worth knowing: lathe, extrude, tube, merge,
instances).

### Your own model files

A thing made elsewhere (a scan, a generated model, an exported scene) is a
`.glb` in `public/` and is loaded through the host, never fetched by the
game:

1. Put it in `public/models/<name>.glb`. List `"models/<name>.glb"` in
   `game.json` → `runtime.assets` and add `"assets"` to
   `runtime.capabilities`.
2. Credit it: `{ "origin": "own", "files": ["models/<name>.glb"] }` in
   `credits` if you made it yourself, else its author and licence. A model
   from an AI generator trained on other people's work is not own-made:
   credit where it came from (`docs/games/credits.md`).
3. Load it with the models kit, once the renderer exists:

```js
import { createModelLoader } from "@oncyber/kit-models";

const models = createModelLoader(renderer); // in prepare()
const bytes = await services.asset("models/fountain.glb", signal);
const { scene: fountain } = await models.parse(bytes);
world.add(fountain);
models.dispose(); // in dispose()
```

-   **The build makes it light.** `oncyber build` (so `check` and
    `publish` too) rewrites every `.glb` in the build in place: colour
    textures become KTX2 ETC1S, data maps (normal, roughness, occlusion)
    KTX2 UASTC, sizes padded to a multiple of 4; meshes are quantized and
    compressed with meshopt. Node names and attributes are kept. It
    prints a line per model (`models: models/fountain.glb 139 KB -> 24 KB
    (1 texture to KTX2, meshes compressed)`). Only the models kit (or a
    GLTFLoader with the same KTX2 loader and meshopt decoder) can read
    the result.
-   Export `.glb`, uncompressed: a `.gltf` is kept as it is with a
    warning, and a Draco model fails the build (the frame cannot run a
    Draco decoder). Textures over 4096 on a side get a warning.
-   The starter's `src/host.js` already answers `services.asset()` from
    the build; the runtime refuses a path not in `runtime.assets`.
-   `npx oncyber look public/models/<name>.glb` shows it before you
    place it.

Page: `docs/games/models.md`.

## Make it good, not only correct

The checks prove a game works. They do not look at it. Before calling a game
done:

-   Give the world a look of its own: lighting, colour, something to see on
    arrival. Flat primitives on a plain floor pass every check and impress
    nobody. Shape each thing until its sheet (`npx oncyber look`) reads as
    what it is from every side, at the size a visitor meets it.
-   Give the interface the same care: its own colours, type, icon and
    motion. A game that still looks like the starter is not finished.
-   Give a round a reason to be played twice: rising pace, a risk, a score
    worth beating.
-   Look at the check's screenshots in `.check/` in the game's folder
    (`games/<id>/.check/` in this repository) and fix what looks wrong. A stage can pass with the avatar drawn wrongly.
-   Say in your report what no person has looked at or played.

## In this repository

The repository keeps the SDK, the kits, the checks and one game: the
starter, `games/lantern-tag/`. It is a template and a worked example, not
a game the site serves: the catalog has no entry for it and no build is
committed. Oncyber's own games are published like yours, from a repository
of their own. Work on the starter, or on the SDK through it, with `pnpm`:

```sh
npm --prefix games/lantern-tag install
npm --prefix games/lantern-tag run dev   # the starter alone, on its own port
pnpm games:look lantern-tag src/world.js createLantern   # one thing alone, as `oncyber look`
pnpm games:publish lantern-tag           # build, check, write frontend/public/game-builds/lantern-tag/
pnpm games:check lantern-tag             # the checks again, on that build
pnpm games:score lantern-tag             # each stage, pass or fail
```

-   The starter aliases the SDK and the kits in its `vite.config.js`. A
    game made with `oncyber new` gets them from the package instead.
-   A game's address is `/games/<id>`, and also `/<slug>` once it has one
    (3 to 40 lowercase letters and digits, words joined by single dashes):
    claim it with `oncyber link <id> <slug>`. Use relative URLs
    (`base: "./"`): a release is loaded from an address of its own.
-   A build made here is not committed (`.gitignore`). It can still fall
    behind its source: the `build.json` beside it records what it was built
    from, and `pnpm games:test` fails when the runtime, a kit the game
    uses or the game's own files changed after a build that is on your
    disk (`scripts/games/build-record.mjs`). Run
    `pnpm games:publish lantern-tag` again.
-   The repository's tooling can still hold games in `games/<id>/`
    (`pnpm games:new <id>`, the catalog, a committed pointer to a hosted
    release): the site serves what the catalog lists, and today it lists
    none.

## Done

`npx oncyber check` exits 0, `npx oncyber publish` has printed the game's
link, and you have told your person what nobody has looked at or
played yet. For the starter in the repository: `pnpm games:publish
lantern-tag` exits 0.
Where every rule and finding code is explained: `docs/games/good-game.md`.
