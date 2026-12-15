# Game SDK recipes

Use the starter’s `src/host.js` for the page connection and `src/game.js` for
the lifecycle. These snippets show where the optional helpers fit. Variables
such as `scene`, `camera` and `services` come from your game.

## The host, in order

The host is the small file that connects the lifecycle to the page. The
order matters and the checks depend on it:

1. `createPartyLink()` first, if the game uses parties, then
   `const page = connectPage()`.
2. `page.hello()`, `await page.identity()`.
3. `session.prepare()`, draw one frame, then `page.ready()`.
4. `session.enter({ ...poses, ...(await page.enterData()) })`.
5. Draw two frames of the arrival, then `page.arrivalReady()`. Hold the
   visitor still until the page says `revealed`.
6. Pass later changes on: `page.on("party", (trip) => session.party(trip))`.

A visit opened with `?check=<stage>` is the check driving the game. Play
`scenario.json` (`runCheck`) on the plain check visit only; skip it for the
`avatars`, `party`, `results`, `locomotion`, `saved` and `process` visits.
See `games/lantern-tag/src/host.js`.

## Optional features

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
    on black. `games/ace/src/departure.js` shows the fade.

Pages: `docs/games/good-game.md` rules 1 and 2, `docs/games/departure.md`.
A game with no body to stand (a board seen from above) opts out with
`"avatars": { "arrival": "none", "arrivalWhy": "<one sentence>" }`.

### Avatars

Draw the visitor and other players as the avatars they arrived with.

```js
import { createAvatarKit } from "@oncyber/avatar-kit";

const kit = createAvatarKit({ services, motion, height: 1.75 });
scene.add(kit.self.root, kit.group); // the visitor, and everyone else
await kit.loadSelf();
page.on("peers", (players) => kit.setPeers(players));
kit.arrival.stage(continuity.arrival.view); // crouched, hands empty
page.on("revealed", () => kit.arrival.enter()); // stand up
kit.update(seconds, camera); // every frame
```

-   Avatars load only through `services.avatar()`, so only ones the page
    vouches for. Declare the avatar host in `network`
    (`cyber.mypinata.cloud`).
-   A visitor with no avatar still appears. The kit's stand-in body is too
    dark for the departure check; draw your own simple figure for that case.
-   Name tags and talking indicators over other players come with the kit.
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

-   The kit plays the lobby's idle, walk, run, jump and wave, and lobby
    emotes with `kit.emote("<name>")`, from clip files under
    `games/kits/avatar/motion/`. The installed SDK omits those files.
-   **Those clip files have no recorded licence yet.** Bundling them needs
    an exception in `games/licenses.json`, which is a person's decision, not
    yours. Until one is granted for your game, generate the clips in code
    (`games/lantern-tag/src/motion.js`) or ask.
-   The kit cannot play a game's own clip files on its rig. For a game
    motion (a swing, a throw) pose the bones yourself with
    `kit.self.manual = true`, as Ace does.
-   Clips must write every bone every frame, or the arrival crouch leaves
    the avatar sunk in the floor.

### Walking like the lobby

If the visitor walks, use the locomotion kit so it feels like the lobby
(W A S D, Shift to run, Space to jump, drag to look). Declare
`"locomotion": "lobby"`.

```js
import { arrival, bindControls, createWalker } from "@oncyber/kit-locomotion";

const arrived = arrival(view, { at: spawn, facing: 0, avatarHeight: 1.75 });
const walker = createWalker(
    { ...spawn, rotation: arrived.avatarRotation },
    { scale: arrived.scale, constrain: keepInsideWalls }
);
const pose = walker.advance(seconds, controls.read(seconds)); // each frame
```

-   Don't write a walk controller or copy the speeds.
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
-   Decide and write down what a late, dropped and extra player gets.
-   A game that is one shared place for everyone declares `"shared"` with a
    sentence saying why.
-   There is no helper yet for handing a running match to a new host or for
    late joins; `games/lantern-tag/src/match.js` is a worked example.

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

Page: `docs/games/media.md`.

### Live editing

Run the factory through `LiveSession` (`@oncyber/game-runtime/live`) and
call `connectLive(session)` in the host; then `pnpm games:live <id> --push
--site <url>` sends each saved version to your open `/games/<id>?live`
page, which swaps it in without reloading. `kept(key, make)` holds what
every version reuses. Page: `docs/games/live.md`.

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
leaderboard. Page: `docs/games/results.md`.

### Game purchases

For testnet consumables, declare a receiving address and whole-cent products
in `game.json` under `commerce`. Use `connectCommerce(manifest.commerce)`
from `@oncyber/game-runtime/commerce`. Show `store.price(id)` beside the
item. On a fresh interaction call `await store.buy(id)` once. Grant only
when `bought` is true. The Oncyber page handles funding and the visit’s
world allowance. See `docs/games/commerce.md` for the lemonade example.

### Saved data

The frame has no storage. Declare each key in `game.json` → `saved` with a
scope, a `stateVersion` and a size limit, then use `connectSavedData`
(`@oncyber/game-runtime/saved`). Never save sound settings or results.
Page: `docs/games/saved-data.md`.

### Menus that look like Oncyber

The world keeps its own look; menus, settings and result screens use the UI
kit, which carries Oncyber's design tokens into the frame.

```js
import "@oncyber/game-ui/fonts.css";
import "@oncyber/game-ui/oncyber-ui.css";
```

Use the `oui-` classes and `--oui-*` variables; never copy a colour, radius
or duration out of the kit. One white button per screen for the main action.
Drive menus from declared actions, not the kit's own key listeners.
Page: `docs/games/ui-kit.md`.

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

See `docs/games/look.md` and `docs/games/painterly-flight.md` for the
valley flight example.
