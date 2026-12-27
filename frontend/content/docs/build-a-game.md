---
title: Build a game
description: Start here to make a game for Oncyber - what a game must do, what is optional (lobby arrival, avatars, animations, walking, parties, voice, results, saved data), how it gets an interface of its own, and the SDK helper for each.
order: 5.5
---

# Publishing a three.js experience on Oncyber

> For a coding agent asked to make a game, or any interactive 3D
> experience (a social place, a show, a toy), and publish it on Oncyber.
> On Oncyber all of them are "games": the same SDK, the same `oncyber`
> command, the same page. This file is short on purpose: the commands
> from an empty folder to a link, what Oncyber already does for you, what
> every game must do, and one line for each area with the page that has
> the rest. Open a page only when you use its area.

## Start with the folder

Read the request, brief, manifests and entry point before changing files.
If several projects fit, ask which one. Use the folder to tailor one
short message. Ask up to three questions, skip known answers, suggest
defaults and wait if you asked. Here are two sample openings.

-   **Starting fresh.** “What should players do first? Would you like solo
    play, multiplayer with friends or a shared world? Which devices should
    work? I'd start with a short solo round on desktop and phone.”
-   **Existing game.** “I found a keyboard racing game. I'd keep the
    handling and tracks. Keep time trials or let friends race together?
    Add touch or gamepad controls? I'd try a phone steering pad first.”

Offer features that fit the idea. A shared park can have avatars and
voice. A race with friends needs shared starts and results. Describe
the plan in one sentence. Handle the commands, test each chosen device,
guide the person through sign-in if needed and share the published link.
New games start as unlisted drafts that anyone with the link can play.
For an update, identify the game and site before publishing. If the folder
and the request point to different sites, ask which one to use.

A page named `docs/games/<name>.md` here is `npx oncyber docs <name>` in a
project. Before installation use `npx oncyber@latest docs <name>` or
https://github.com/oncyberio/oncyber/blob/main/docs/games/<name>.md.
If the site is ahead of npm, look for the topic's Markdown link in
`/llms.txt` and check installed exports before using its examples.
In a project made with `oncyber new`, `games/empty-space/<file>` (the
starter) is your own `<file>`, and `games/runtime/`, `games/kits/` and
`docs/games/` are under `node_modules/oncyber/sdk/`.

## Pick your path

-   **Existing Oncyber project** (`game.json`, SDK and host already in
    place). Work in its folder. Keep the ID, site, controls and networking
    unless asked to change them. Skip `new` and start with its own scripts.
-   **Something new**: the steps below. `new` makes an empty space, a grid
    floor under a black sky, where everyone at the link walks as their own
    avatar and sees the others. Build in it.
-   **A game with rounds** (a start, a score, a winner): the same, then add
    a working round to it in one step and change that into yours. A party
    plays it together. Page: `docs/games/rounds.md`.
-   **A place** (a hangout, a gallery, a show, a toy): the same. The empty
    space already is one. `npx oncyber new <id> --experience` starts from a
    furnished one, a rooftop at sunset. Page: `docs/games/experience.md`.
-   **Bring an experience you already made** (a three.js scene, a Vite or
    plain HTML project): don't rewrite it, move it into a starter and
    keep the original intact. Read `docs/games/bring.md` before asking
    questions so the person only has to answer once.
-   **Change a space you already have** (a gallery or world made in
    Oncyber's studio): not a game, no check, a push is live.
    `npx oncyber world spaces`, then `world pull` / `world push` for its
    content and `world script pull` / `check` / `push` for code that runs
    on it. Read `docs/games/spaces.md` first, nothing else.

## From an empty folder to a link

The `oncyber` command (npm package `oncyber`, Node 22.18 or newer) makes,
checks, publishes and live-edits an experience on your machine or in a
cloud sandbox. Publishing needs oncyber 0.3.0 or newer. Check the version
with `npx oncyber --version` in the game, and its pages with
`npx oncyber docs --list`. If npm still has an older
version, use the [SDK archive instructions](https://github.com/oncyberio/oncyber/blob/main/games/cli/README.md#install).
Keep the game's lockfile. The portable contract introduced in 0.3.0 stays
supported. New checks should warn by default or apply to a feature the
game explicitly enables.

Run the first command in the folder the project goes in, then work in
the project's own folder.

```sh
npx oncyber@latest new <id> --name "Its Name"   # an empty space to build on, in ./<id>
cd <id> && npm install
npm install --save-dev playwright   # the check's browser (`npx playwright install chromium` only if none is installed)
npx oncyber dev &                   # optional, to look at it yourself: it keeps running, so start it in the background
npx oncyber check                   # builds, then checks it in a real browser; done is exit 0
npx oncyber login                   # once: the person clicks Authorize (see 3. below)
npx oncyber publish                 # build, check, upload: prints its link on oncyber.io
npx oncyber live --once --note "what changed"   # into your open page, no reload (a development or preview site only)
```

1. **Start from the starter.** `new` writes an empty space that passes
   the check as written: arriving, walking, avatars, other people, phone
   and controller already work, and nothing else is in it. Rewrite
   `BRIEF.md` first. Then build the world in `src/world.js`, where people
   may walk and your rules in `src/rules.js`, what happens in `src/game.js`
   and the interface in `src/ui.*`. Keep `src/host.js`: it connects the
   game to the page. The id is 3 to 32 lowercase letters, digits or dashes,
   starting with a letter. Keep rules in plain functions you can test without
   a browser (`src/rules.js`, `src/round.js` or `src/logic/`). In the game
   entry use `update(seconds)`, declared actions, `context.graphics` and
   host services. Wire the renderer, platform, world, sound and UI adapters
   in the game entry. Keep these imports out of gameplay helpers.
   **Separate the interface.** Put static HTML in `src/ui.html`, styles
   in `src/ui.css` and controls in `src/ui.js`. Both starters import
   `./ui.html?raw` and `./ui.css?inline` there. The host can also mount
   the files at startup. Keep inline HTML out of JavaScript. Import
   `createUi` directly in the game entry. Call methods as statements,
   like `ui.view(firstPerson)`, and receive actions through callbacks.
   Store the camera choice in game state so buttons and controllers
   share one rule. See `docs/games/interface.md`.
   **Test a rule.** In `test/gameplay.mjs` import a real rule used by
   the game. Export a declared `action` and a default
   `step(state, input, seconds)`. Run `npx oncyber check --portability`
   while editing. Publishing requires both the source scan
   (`uiSeparation`) and the rule replay (`gameplay`) to pass. The action
   must change state without a browser and the next step must match
   after JSON restore. See `docs/games/contract.md`. Games claiming
   gamepad support must play the scenario through the controller. Include
   a nonzero action and bind every scenario action in `runtime.input`.
   **Write WebGPU.** Keep the starter's `WebGPURenderer` from `three/webgpu`,
   await `renderer.init()` in `prepare` and use node materials or `three/tsl`
   for custom shaders. For an existing WebGL game run `npx oncyber webgpu --dry-run`,
   then `npx oncyber webgpu`. Port any remaining GL calls and effects, compare
   the views and run `npx oncyber check --only renderer`. Publishing requires
   a full check with WebGPU drawing to the visible canvas. A fallback on
   older devices is fine. If the check loses the GPU, try `PW_CHANNEL=chrome`.
   **Device loss.** Use `LiveSession`, set `renderer.onDeviceLost` to
   `graphics.deviceLost` and pass `forceWebGL: graphics.webgl === true`.
   Recover on the new canvas without reloading the frame. Save the whole
   round in `suspend()` or keep the simulation running with the optional
   `rebuildGraphics()` hook. See `docs/games/contract.md` and run
   `npx oncyber check --only devices`.
   **Controller.** Every game plays on a controller as well as a keyboard.
   Run `npx oncyber controller`: it suggests the buttons players expect in
   this kind of game. Show the developer the layout, ask which button they
   want for each action marked `ASK`, then run it with `--write`. Add a
   `label` in plain words beside each button: players can move them. Do the
   same before republishing an older game that has no controller. See
   `docs/games/controllers.md` and `docs/games/controls-sheet.md`.
   Some buttons mean the same in every game, and the page answers them:
   Start opens the Oncyber menu and pauses (a match with people elsewhere
   goes on under it: `pauseMode`), A confirms, B goes back, B held a second
   leaves. Bind nothing to Start, and put no pause of your own on another
   button. On a keyboard O opens the same menu, unless your game binds
   `KeyO`. See `docs/games/keys-focus.md`.
2. **Check.** `npx oncyber check` takes 1 to 3 minutes (more with no
   GPU: set `GAMES_CHECK_TIMEOUT_S=600`), so give it a long timeout or
   run it in the background and read `.oncyber/check.json`. Each finding
   says what to change and names its page.
   `npx oncyber check --only <stage>` reruns one stage; done is still
   the whole check exiting 0. Look at the screenshots it leaves in
   `.check/` (`games/<id>/.check/` in the repository).
   Before publishing, also open the production build on a direct visit
   and refresh it. Time the first drawn frame and the first response to
   input separately. Delay full-size textures and the avatar. Check that
   the visitor can start playing and the final assets appear in place
   when the downloads resume. Keep the SDK's `connectPage` handshake so
   the game can still greet the page after a guest fallback.
   For public release files, `releaseAsset(url, signal)` from
   `@oncyber/game-runtime/release-assets` can reuse the page’s HTTP cache.
   Fall back to the original loader on `null` (see `docs/games/contract.md`).
3. **Publish.** `npx oncyber login` prints one link and waits for the
   person to click Authorize. Always give them that link: it works on
   any device and for a day. In the cloud (no browser of the person's
   on your machine; a browser opened there is not signed in as them)
   it prints the link and stops: ask the person to paste back the code
   the page shows after Authorize, and run
   `npx oncyber login --code <code>`. "Not approved yet" and exit code 3 mean
   only that the wait ran out: run the same command again, it picks up
   the same link and an approval given in between. On a machine that is
   already signed in it says so and asks nothing. Then
   `npx oncyber publish` prints the link, `https://oncyber.io/games/<id>`.
   A new experience is a **draft**: it runs at its link and shows under
   the owner's "My games"; nobody else is shown it.
4. **Change it live** on a development or preview site:
   `npx oncyber live --once --note "<what changed>"` swaps the new code
   into the open page. On oncyber.io, publish again.
5. **After people play**, `npx oncyber health` says how it runs on
   visitors' machines. Read an aggregate dev multiplayer export offline with
   `node games/cli/bin/oncyber.mjs health <id> --from report.csv --json`.
   Check the sample size and reproduce with two clients before tuning.
   See `docs/games/field-health.md`.

Every detail of these steps (the sign-in with no browser or no person,
`--site`, `look`, `games`, `link`, `unpublish`): `docs/games/start.md`,
`docs/games/publishing.md`. For private version previews and shared
source history in the dev checkout, see `docs/games/versions.md`.

## Multiplayer decisions

Read `npx oncyber docs multiplayer` (`docs/games/multiplayer.md`) before
building shared play. Keep
`createPoseSender` and `kit.setPeers` from the starter. A social world
shares nearby poses. A party adds a roster and match channel. To let
whoever is in the room start a match together (the game, or one part of
it such as a race), use `createMatchmaker` (`docs/games/matchmaking.md`):
it gathers players, counts down and gives the table its own channel. For a
match against strangers pass `wait: true`, keep the visitor in a practice or
social state while `state.looking` is true, and start the match only in
`start`: never put a waiting screen over the world. Set
`"matchmaking": true` in `party` so the site offers "Find match", which the
matchmaker answers by itself (`docs/games/discovery.md` says how the site
picks and orders games for a party). The page's result card offers a rematch, the
way to stay together and the next game: reset the round in `start`, because a
rematch arrives there too. Pick one
authority for seats and scores, send complete snapshots for rejoin, and
use `followPartyPhysics` for bodies stepped by the party room. Start a
physics scene once per round. A host change continues it. Verify turns,
stops, a late join and a disconnect with two independent clients. Report
simulated party checks separately from real network tests. Check installed
exports first, since earlier SDK builds may lack these helpers.

The page connects players directly where it may, through a relay between
strangers, and falls back to the room (`docs/games/direct.md`). Do nothing
for it. The party link and the matchmaker keep each sender's events and
states in the order they were sent, and repeat a quiet sender's last state.
Netcode that numbers its own samples opts a state out with
`channel.state(value, to, { loose: true })`. For small deterministic
matches use `createTableRollback` or `createRollback` to predict local
input and replay corrections. Tune a game’s input delivery locally with
`npx oncyber netbench football` (`docs/games/netbench.md`).
A player host settles disagreements. For
server-authoritative physics keep using the party room. For a late join,
restore the original ordered seat IDs for that table and seed in
`rules.players`. Send controls to just the referee with
`link.channel.state(controls, refereeId)`. One pending state is shared
across all recipients. A newer state replaces it before the next pump.
For field transport quality, route usage and release comparisons, see
`docs/games/transport-health.md`.

For measured limits, see `docs/games/direct-results.md` for game and
network trials, `docs/games/direct-cost.md` for room and relay traffic,
and `docs/games/tumble-bench.md` for the 60 and 120 Hz replay comparison.

A version preview opens an isolated session. Anyone with the link can play
while the game is published and the build is retained. Only the game owner
can retrieve the source or manage versions. See `docs/games/versions.md`.

### Responsive sports matches (Joga3000 and Hoop3000)

-   Step rules at 60 Hz. One player referees possession, contact and goals.
    Send numbered controls to that player with `link.channel.state(inputs, refereeId)`.
    Include recent taps and releases so a lost update cannot swallow a shot.
    Echo the last **applied** input per seat in the next full picture.
-   Draw your own movement immediately. Replay only unacknowledged inputs
    from the confirmed picture on a private copy. Hoop previews grounded
    running for up to 18 ticks. Joga also lets the referee revisit up to
    nine ticks of late input. Keep scores, effects and handoffs on confirmed
    state. Stop replay at a seat, possession or phase change.
-   If installed, import `createPicturePacer` and `createSportsMotion` from
    `@oncyber/game-runtime/sports-motion`. Create both once per match.
    Call `pacer.send(frame, dt)` once per frame on the referee. When true,
    send a full picture. Always send final results separately.
    Use seconds and metres. A frame has `phase`, `ball { x, z, owner }`
    (negative owner when loose) and `players [{ i, x, z, vx, vz, act }]`.
    During `"play"`, the helper coasts only free runners (`act === "run"`).
-   Create `motion = createSportsMotion(distanceToWall)`, where the callback
    takes a player and returns clear metres. Render
    `motion.draw(frame, dt, Math.max(0, displayTime - newestTime), alreadySmoothed, localRunner)`.
    The last two optional functions take a player index and return a boolean.
    Skip players already smoothed by your predictor. Mark other local runners
    to avoid projecting them twice. Keep this output out of the rules.
    Reset both helpers on a new round or referee change.
-   Let the page choose direct or fallback delivery. Test each weak uplink
    separately, including lost releases, a 350 ms outage and a handoff.
    Measure input response, visible corrections and relay bytes separately.

## Walking experiences

-   For a shared world, set `"format": "world"` and describe what visitors
    share in `party.shared`. Send poses with `bridge.pose` and pass incoming
    peers to `kit.setPeers` even when visiting alone. Everyone is
    a real avatar: the kit puts Oncyber's guest avatar on whoever has none,
    or whose own will not load. Never draw a made-up figure in a person's
    place (`AVATAR_STAND_IN`). Before publishing, test with two independent visitors and block one avatar download.
-   Start in third person. Use `playerView` and bind Q to switch the
    view. A seat may start in first person. Preserve the walking choice
    when dismounting. See `docs/games/experience.md`.
-   Request lobby motion through `services.motion` and drive the local
    and remote rigs with the avatar kit. The page supplies the complete
    default movement library, including `IDLE_CC0`, `IDLE_ONCYBER`,
    `IDLE`, `SPRINT`, `DOUBLE_JUMP`, landings and falls. Emotes load
    separately. Use `avatarMotion` with the actual jump count. A custom
    movement controller supporting a second jump declares
    `avatars.doubleJump: true`. Verify `avatarMotion` is `page`, check
    `avatarClips` and observe `avatarPlaying`. See `docs/games/avatar-kit.md`.
-   Keep the three voice bars inside the right end of the name pill.
    The avatar kit animates them. A custom tag renderer can use
    `nameTagMode: "custom"` and read `tag.wave` after the kit updates.
-   For private character chat, declare `npcs` in `game.json` and import
    `npc` or `npcs` from `@oncyber/game-runtime/townsfolk`. Call
    `talk.update({distance, facing, x, y})` for a visible character and
    `talk.leave()` when hidden. Supply written lines for guests. The host
    handles private replies, optional voice and usage limits on published
    games. Keep character cards public and free of credentials.
-   For a custom label, use `createCharacterTag` from
    `@oncyber/avatar-kit` with `inWorldTag: true`. The portrait and name
    share a pill with a T icon beside it on desktop. Draw the smaller
    character labels at `tag.size(pixelsPerMetre)` and keep visitor name
    tags at their usual size. The page handles
    clicks and taps through one target covering the pill and the T icon
    when shown. For the physical T key, bind `KeyT` to a talk action in
    your game and call `talk.open()` on press.
    See `docs/games/voice-chat.md` for the position and visibility contract.
-   Apply page avatar choices with `kit.wear(ref)`. The picker holds input
    through `bindSessionKeys` with reason `avatar`. Keep sound, the game clock
    and the current camera running. Use `onWear` for an immediate redraw
    without moving the visitor or resetting the camera. See `docs/games/avatar-kit.md`.
-   Match the lobby on desktop. Bind Left and Right arrows to `turnLeft`
    and `turnRight`. Before walking, turn the camera by
    `(input.turnLeft - input.turnRight) * CAMERA.keyTurnRate * seconds`. A and D strafe.
    Up and Down arrows share forward and back with W and S. The avatar
    kit grounds the ready and relaxed idles relative to the avatar root.
    Place the root at the walking surface.
-   For phones, declare the four `stick-*` directions and `button:Jump`,
    `button:Run` in `runtime.input`. Keep the starter's `bindDeviceControls`
    and `bridge.touchTurn` for the lobby thumbpad and camera steering.
    The runtime supplies the Run and Jump icons and accessible names, and
    keeps the controls low, where thumbs rest. When a button means something
    else for a while (Shoot with the ball, Tackle without it), name the ones
    that count now with `showButtons([...])`, the big one first.
    Reserve space for ride prompts by moving the button group as needed.
    Dragging the view takes priority. Never draw a second stick or reset
    the SDK buttons with global CSS. See `docs/games/devices.md`.
-   Use `graphics.pixelRatio` once, without another automatic scale.
    For a close player shadow, use `avatarShadowFrame` from
    `@oncyber/kit-look` to fit a separate projection to the local avatar. Keep distant objects on a shared map.
-   Profile the widest view as well as the entrance. At Luna Luna’s wheel
    we update transforms once per frame, bake fixed supports, keep moving
    cabin shadows live and draw only visible shells in the camera pass.
    Keep offscreen casters and seat IDs intact. On dense screens try
    `pixelRatioFor({ width, height, devicePixelRatio, pixelBudget: 2560 * 1440 })`
    from `@oncyber/kit-look` in the host. Compare at fixed quality first,
    then test Auto and zoom. Time a full ride and a flight. Record draw
    intervals and GPU time separately. While flying, skip low casters
    only when they cannot shadow any surface using the close map, even
    as the rider moves between updates. See `docs/games/world-design.md`.
-   Offer up to five secondary actions in More with `connectGameMenu`
    from `@oncyber/game-runtime/game-menu`. Keep a local fallback until
    `onReady`. Leave the dock controls and credits to the page.
    Give an item an `image` (a landscape file of the game's own) and a
    short `note`, and it becomes a picture card. Oncyber's Controller and
    Settings always come first: don't repeat them among the items.
    See `docs/games/contract.md` for a working example.
-   Put what a visitor can set (graphics, sensitivity, effects) in the
    page's Settings, the first row of More, with `connectGameSettings`
    from `@oncyber/game-runtime/game-settings`: name each one as a
    toggle, a choice or a range and apply `onChange`. The page draws the
    controls in the site's interface. Don't build a settings panel of
    your own; keep one only as the fallback until `onReady`.

## What Oncyber does, so you never build it

Your experience runs in a sandboxed frame inside Oncyber's page, the same
page every space and the lobby have. The page already gives every
experience:

-   the loading screen and cover, from the progress you report;
-   the visitor's identity, avatar and avatar picker;
-   the lobby's own walk, run, jump, wave and emotes for that avatar,
    handed to your game when it starts and shared by every game;
-   their party (1 to 8 people who travelled together) and its room;
-   the dock: voice, chat, sound, full screen, the way back to the lobby;
-   the Oncyber menu over every game (Start, O or its button): Resume, Back
    to Home, the party, friends and settings;
-   on phones, the lobby thumbpad and buttons for the actions you declare;
-   saved data per visitor, and credits.

So never build a splash or loading bar, sign-in, an avatar picker, walk
or run clips for an avatar, a chat box, a microphone or mute button,
sockets or matchmaking, or storage.
You write the world inside the frame, its WebGPU renderer, its rules and
an interface of its own.

The frame has no cookies, storage, popups or code built at runtime, and
reaches only the network hosts `game.json` declares: ship everything you
load inside the build. The build makes models light by itself (textures
to KTX2, meshes compressed, a line printed for each); loose images, video
and sound ship as they are, so keep them small (`docs/games/models.md`).

## Required of every game

The starter already does each of these and the check enforces them. Keep
them true as you change it (the full table: `docs/games/contract.md`).

| What                 | In one line                                                                                                                                                                                                                                              | Page                                |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| The lifecycle        | The host owns the clock: no `requestAnimationFrame` or timers for gameplay, count `update(seconds)`                                                                                                                                                      | `docs/games/contract.md`            |
| One message contract | Talk to the page only through `connectPage()` (`@oncyber/game-runtime/page`)                                                                                                                                                                             | `docs/games/contract.md`            |
| Declared input       | `game.json` → `runtime.input`. Use the SDK. Escape only unlocks the cursor. Enter focuses chat. Use `keys.unlockPointer()` for in-game tools.                                                                                                            | `docs/games/keys-focus.md`          |
| Devices              | `game.json` → `devices` lists only what passes: `desktop`, `phone`, `gamepad`                                                                                                                                                                            | `docs/games/devices.md`             |
| Loading and pausing  | Report progress; never draw a loading screen. A solo game suspends, a match never does                                                                                                                                                                   | `docs/games/loading-and-pausing.md` |
| Sound                | All sound through the SDK's one output, by `audio.bus("music")`, `"effects"`, `"ambience"` or `"dialogue"`: the page owns volume, mute and a slider for each, and plays every game equally loud (-24 LUFS). Quiet is fine, noise that never stops is not | `docs/games/sound.md`               |
| Screen space         | Keep the HUD inside `--oncyber-safe-*`                                                                                                                                                                                                                   | `docs/games/safe-area.md`           |
| Chat and voice       | The host provides lobby chat (Global and direct messages) and voice. Leave Enter to the SDK.                                                                                                                                                             | `docs/games/voice-chat.md`          |
| A party statement    | `game.json` → `party`: what 1 to 8 people are offered, and late, dropped and extra players                                                                                                                                                               | `docs/games/party.md`               |
| A bot                | `scenario.json` and `bot.json` play it with nobody at the keyboard, reading `inspect()`                                                                                                                                                                  | `docs/games/good-game.md`           |
| Credits              | Every bundled file is in `game.json` → `credits`, yours or someone else's                                                                                                                                                                                | `docs/games/credits.md`             |

## Areas: open the page when you use one

Each is opt-in. The starter already arrives, leaves, walks and shows
everyone's avatar: read its source before those pages.

| Area                       | What you get                                                                                                                                                                                                                                                                       | Import                                                                | Page                                                     |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------- |
| Arriving and leaving       | Land standing from the lobby's view; one matched exit, undone if the trip is called off                                                                                                                                                                                            | `@oncyber/game-runtime/departure`                                     | `docs/games/departure.md`                                |
| Scenes                     | A film, a ride, a room with its own way out: the page's back arrow leaves it before the game                                                                                                                                                                                       | `@oncyber/game-runtime/scene`                                         | `docs/games/departure.md`                                |
| Avatars and animations     | Each visitor's own Oncyber avatar, name tags, idle, walk, run, jump, emotes                                                                                                                                                                                                        | `@oncyber/avatar-kit`                                                 | `docs/games/avatar-kit.md`                               |
| Poses of your own          | A swing or a kick carried into the next without a jump (`createCarry`), fixed steps at any screen rate (`createSteps`, `between`), and checks for leaps, gliding and folding                                                                                                       | `@oncyber/avatar-kit`, `@oncyber/avatar-kit/bodies`                   | `docs/games/bodies.md`                                   |
| Procedural avatars         | Style and pose an NPC from a reusable base model                                                                                                                                                                                                                                   | `@oncyber/figure/actors`                                              | `docs/games/procedural-avatars.md`                       |
| Animated crowds            | Batch NPCs with shared poses, per-character timing and levels of detail. Player name tags batch separately.                                                                                                                                                                        | `@oncyber/figure/actors`                                              | `docs/games/animated-crowds.md`                          |
| Commerce (sandbox)         | Buy, gift, collect and read inventory. Call `prepare(id)` when a player reaches the counter and start serving in `buy(id, { onPaying })`, so a purchase feels instant. Test with `npx oncyber dev --commerce --players 4`. Oncyber confirms payments.                              | `@oncyber/game-runtime/commerce`                                      | `docs/games/social-sdk.md`, `docs/games/commerce.md`     |
| Photos (park pilot)        | Offer the player's photo as an NFT, only while `available`. Show `price` on the button when there is one; the page sells it and answers `"collected"`. Without a price it is a trial.                                                                                              | `@oncyber/game-runtime/moments`                                       | `docs/games/moments.md`, `docs/games/moments-sepolia.md` |
| First-use keys             | `page.movementHint("walk", playerWalked)` or `"flight"` for altitude controls                                                                                                                                                                                                      | `@oncyber/game-runtime/page`                                          | `docs/games/keys-focus.md`                               |
| Controllers and rumble     | Rumble presets and patterns that always stop, menus by d-pad, button names for the controller in hand                                                                                                                                                                              | `@oncyber/game-runtime/rumble`, `@oncyber/game-runtime/pad`           | `docs/games/controllers.md`                              |
| Buttons on screen          | The buttons that work now, drawn for the pad in hand, hidden for a keyboard; set them on entering each mini game                                                                                                                                                                   | `@oncyber/game-runtime/pad-hints`, `@oncyber/game-runtime/pad-glyphs` | `docs/games/controllers.md`                              |
| Controls on buttons        | `<button data-control="restart">`: the key and the controller button of that action press it, and it shows the one in hand                                                                                                                                                         | `@oncyber/game-runtime/ui-controls`                                   | `docs/games/controllers.md`                              |
| Hold to leave              | `"hold": 1000` beside a controller button in `game.json`: leaving takes a second without letting go, shown round the button's border; keys still act at once                                                                                                                       | `@oncyber/game-runtime/pad-hold`                                      | `docs/games/controllers.md`                              |
| Players change buttons     | Nothing: every game gets the screen, by controller, mouse or touch. Give each action a `label` in `game.json`, and a `group` where a part of the game has its own buttons (without one it is on every page); `padPresets` offers layouts; `openPadRemap()` opens it from your menu | `@oncyber/game-runtime/pad-remap`                                     | `docs/games/controllers.md`                              |
| Controller camera          | `lookStick`: stick up looks up, gentle near the middle, obeys the visitor's Invert look                                                                                                                                                                                            | `@oncyber/game-runtime/pad`                                           | `docs/games/controllers.md`                              |
| Two on one computer        | `"local": 2` in `game.json` → `party`: a friend with a second controller is a roster member with `with`; read each with `context.player(id)`. Without it every controller drives the visitor                                                                                       | `@oncyber/game-runtime/players`, `@oncyber/game-runtime/roster`       | `docs/games/controllers.md`                              |
| Trigger feel and light     | PlayStation 5 triggers that push back, and the light bar, when the visitor allows it                                                                                                                                                                                               | `@oncyber/game-runtime/pad-effects`                                   | `docs/games/controllers.md`                              |
| Joy-Cons                   | Two Joy-Cons are one controller, with no code. Their motion (`turn`, `tilt`, `swing`), for pointing and swinging, when the visitor allows it                                                                                                                                       | `@oncyber/game-runtime/pad-motion`                                    | `docs/games/controllers.md`                              |
| Walking                    | The lobby's walk, run, jump and camera. Draw and aim the camera from one pose                                                                                                                                                                                                      | `@oncyber/kit-locomotion`                                             | `docs/games/locomotion.md`                               |
| Rounds and a winner        | A whole small round to add to the starter: menu, clock, score, result, a party playing it together                                                                                                                                                                                 | copied into your game                                                 | `docs/games/rounds.md`                                   |
| Parties and matches        | Who came together, a match between them, messages inside a party                                                                                                                                                                                                                   | `@oncyber/game-runtime/partyLink`                                     | `docs/games/party.md`                                    |
| Input delivery experiments | Local trials, independent replay and optional input schedules                                                                                                                                                                                                                      | `npx oncyber netbench`                                                | `docs/games/netbench.md`                                 |
| Deterministic matches      | Fixed steps, local prediction, late inputs and host checkpoints                                                                                                                                                                                                                    | `@oncyber/game-runtime/rollback`                                      | `docs/games/rollback.md`                                 |
| Matchmaking                | Gather whoever is in the room for the game or one part of it, wait while they practise, start together, rematch                                                                                                                                                                    | `@oncyber/game-runtime/matchmaking`                                   | `docs/games/matchmaking.md`                              |
| Physics                    | Things that fall, roll and stack, the same in every browser; never an engine of your own                                                                                                                                                                                           | `@oncyber/kit-physics`                                                | `docs/games/physics.md`                                  |
| Talking to a character     | Declare a cast in game.json, offer nearby characters and animate the acting cues                                                                                                                                                                                                   | `@oncyber/game-runtime/townsfolk`                                     | `docs/games/voice-chat.md`                               |
| Voice and chat             | They already work with no code; optionally place voices, mark voice areas (`setAreas`), join a group (`joinGroup`), show who talks                                                                                                                                                 | `@oncyber/game-runtime/voice`                                         | `docs/games/voice-chat.md`                               |
| Chat lines over avatars    | What a visitor writes stands over their avatar as in the lobby, their own too: give the avatar kit `speech` (`connectSpeech`) plus `selfId`; the game never sees the text                                                                                                          | `@oncyber/game-runtime/speech`                                        | `docs/games/voice-chat.md`                               |
| Camera and microphone      | A visitor's face, camera or microphone, asked through the page (not yet for a published game)                                                                                                                                                                                      | `@oncyber/game-runtime/media`                                         | `docs/games/media.md`                                    |
| Live editing               | Keep state across a live swap                                                                                                                                                                                                                                                      | `@oncyber/game-runtime/live`                                          | `docs/games/live.md`                                     |
| Results                    | One result per finished match; the page shows the card and passes it to the party                                                                                                                                                                                                  | `@oncyber/game-runtime/results`                                       | `docs/games/results.md`                                  |
| Saved data                 | A few values kept per visitor                                                                                                                                                                                                                                                      | `@oncyber/game-runtime/saved`                                         | `docs/games/saved-data.md`                               |
| World design               | Six Luna Luna guides plus web performance, instancing, textures and procedural scenery                                                                                                                                                                                             |                                                                       | `docs/games/world-design.md`                             |
| Procedural 3D art          | Build a recognizable prop with code, vary it and instance repeated parts                                                                                                                                                                                                           |                                                                       | `docs/games/procedural-art.md`                           |
| The toon look              | Oncyber's toon shading, ink lines and bloom                                                                                                                                                                                                                                        | `@oncyber/kit-look/three`                                             | `docs/games/look.md`                                     |
| An interface of its own    | Title, HUD and menus drawn from the game's world, with motion helpers and typefaces                                                                                                                                                                                                | `@oncyber/game-ui/juice`                                              | `docs/games/interface.md`, `docs/games/ui-kit.md`        |
| The world in code          | One function for each thing; `npx oncyber look` draws it from six sides with its numbers                                                                                                                                                                                           |                                                                       | `docs/games/shapes.md`                                   |
| Your own model files       | `.glb` files in `public/models/`, made light at build, loaded through the host                                                                                                                                                                                                     | `@oncyber/kit-models`                                                 | `docs/games/models.md`                                   |
| How heavy it is            | Bytes and time to a first frame, with budgets                                                                                                                                                                                                                                      |                                                                       | `docs/games/scene-profile.md`                            |
| Fast, even and cool        | When to draw a picture, and what heats a machine without showing in it                                                                                                                                                                                                             | `@oncyber/game-runtime/pace`                                          | `docs/games/performance.md`                              |
| A worked example           | A painterly flight through a valley, with the code of its parts                                                                                                                                                                                                                    |                                                                       | `docs/games/painterly-flight.md`                         |

Every message kind between a game and the page is one list:
`games/runtime/messages.json`.

## Make it good, not only correct

The checks prove a game works. They do not look at it. Give the world a
look of its own and something to see on arrival (the starter's grid floor
is where you start, not a look), give the interface the same care, and
give a round a reason to be played twice. Open the check's screenshots
and fix what looks wrong. Every rule and finding code:
`docs/games/good-game.md`.

## Done

`npx oncyber check` exits 0, `npx oncyber publish` has printed the game's
link, and you have told your person what nobody has looked at or
played yet. Working on the starter inside the Oncyber repository instead:
`docs/games.md`, "Working on the starter in this repository".
