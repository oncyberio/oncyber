# Leaving a game

Arrival from the lobby is frame-matched: the lobby hands the game its last
third-person view and the game opens on it. Leaving is the mirror. The game
hands the page the view of its last frame, the page waits for it, and the
lobby opens on that view, where the visitor left it.

## The short version: arriving and leaving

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

## The rule

**Exit always returns to the lobby, from the walkable arrival state, never
from a dead end.**

For a coding agent building or changing a game, that means:

1. **One way out.** Every exit (a Lobby button, a pause menu, a results
   screen, a game-over card, the page's own Lobby button, a party member
   leaving) ends in the same call: `departure.leave()`, or the page's
   `departure` message. Never navigate, reload or close from game code.
2. **Every screen has it.** No screen may be a dead end. If a visitor can
   reach a state, they can leave from it in one action.
3. **Leave from where they arrived.** Before the last frame, put the visitor
   back in the state they arrived in: standing, third person, able to walk
   (Ace: courtside). Not mid-match, not in a menu, not in first person, not
   in a cutscene camera.
4. **The last frame is the avatar alone on black.** Hide the interface, fade
   the world to black, keep the avatar lit and still. That is the lobby's
   first frame too, so nothing jumps.
5. **Hand over what is on screen.** Build the view from the camera and avatar
   you actually rendered (`departureView`), not from constants. The avatar's
   height is the height on screen.
6. **Be quick and hold still.** The page waits 1.5 s. After answering, keep
   drawing the same frame until the page disposes the game.
7. **The last frame is never where the visitor ends up.** Give
   `createDeparture` a `resume` that undoes the stage: the world lit, the
   interface and the controls back, the visitor where they stood. The
   runtime calls it when the page calls the trip off, or has not taken the
   game away 12 s after the answer. A trip that does not happen must not
   leave anyone alone on a black screen.
8. **Back goes one step.** A film, a river run, a room the visitor stepped
   into: a place inside the game with its own way out is a scene. Tell the
   page while the visitor is in one (`createScenes`), and the page's back
   arrow leaves the scene, not the game. A visitor who pressed back to get
   out of a film must not find themselves out of the world.

## In the game

```js
import { createDeparture } from "@oncyber/game-runtime/departure";

const departure = createDeparture({
    post: (kind, data) => page.post(kind, data), // connectPage: "oncyber:game:<kind>"
    async stage(reason) {
        // reason is "self" or "party"
        goToArrivalState(); // rule 3
        hideInterface();
        await fadeWorldToBlack(); // rule 4
        return {
            // rule 5, in the game's world coordinates
            camera: { position, target, fov },
            avatar: { feet, yaw, height }, // yaw 0 faces -z, or give `facing`
        };
    },
    resume() {
        // rule 7: the trip is off, undo the stage
        showWorld();
        showInterface();
    },
});
page.on("departure", (reason) => departure.receive("departure", { reason }));
page.on("departure-cancelled", () => departure.receive("departure-cancelled"));
page.on("dispose", () => departure.stop());
lobbyButton.onclick = () => departure.leave();
```

The runtime turns the shot into a view relative to the avatar's feet (the
same shape as the `arrival` view), refuses one the lobby can't frame (camera
inside the avatar, avatar off screen or behind the camera), waits two drawn
frames and answers. The starter is the worked example:
`games/empty-space/src/leaving.js` (the fade, shot and resume), `stageDeparture`
in `games/empty-space/src/game.js` and `createDeparture` in
`games/empty-space/src/host.js`. It fades in three steps (the scene, a black
veil, then the avatar alone on its own layer) and stages its last frame on
the avatar kit's arrival state (`kit.arrival`, `kit.pose`), the same state
its arrival uses, so the two can't drift apart
([avatar-kit.md](avatar-kit.md)).

## A trip that does not happen

The last frame is the avatar alone on black with every control hidden, the
game's and the page's. That is right for the second it takes the lobby to
open, and a trap if the lobby never does. Three things keep it from being
one:

-   The page forces the trip: a route change that has not left the game's
    page after 8 s is made by the browser itself (`LEAVE_FORCE_MS` in
    `useGameDeparture.tsx`).
-   The page calls a trip off when it knows there will be none (its route
    change was given up for one that keeps the page): it sends
    `departure-cancelled` and shows its own controls again.
-   The game takes the stage back by itself when nobody takes it away:
    `createDeparture` calls `resume` 12 s after `departure-ready`
    (`DEPARTURE_HOLD_MS`, longer than the page's 8 s) and sends
    `departure-resumed`, on which the page shows its controls again and a
    later exit starts afresh.

Games that supply `resume` announce `resumable: true` in `departure-ready`.
The check tests cancellation for those games. Older games keep their
original exit and get a `DEPARTURE_RESUME` warning.

## Inside a scene

A scene is a place inside the game with its own way out: a film that takes
over the screen, a river run, a room with a door. On a phone the control a
visitor reaches for to get out of one is the back arrow at the top of the
page, and that arrow used to mean "leave the game": a visitor left a film
and stood in the lobby, wondering where the world went.

```js
import { createScenes } from "@oncyber/game-runtime/scene";

const scenes = createScenes({
    post: (kind, data) => page.post(kind, data),
    exit: () => film.leave(), // exactly what the scene's own Exit does
});
page.on("scene-exit", () => scenes.receive("scene-exit"));
page.on("revealed", () => scenes.announce());
film.onStart = () => scenes.enter("Flower Dial"); // its name for a visitor
film.onEnd = () => scenes.leave();
```

While the game says the visitor is in a scene, the page's back arrow reads
"Leave Flower Dial", and a press sends `scene-exit` in place of starting
the trip back. The game ends the scene as its own Exit control would and
says so (`scene` with `inside: false`); the next press leaves the game. A
scene that has not ended 1.5 s after it was asked does not hold the visitor:
the next press leaves the game (`gameScene.ts`). The page's home button
still leaves at once. A scene keeps its own Exit control: the arrow is a
second way out, not the only one.

## Messages

| From | Kind                  | Meaning                                                                                        |
| ---- | --------------------- | ---------------------------------------------------------------------------------------------- |
| game | `exit`                | The visitor chose to leave (`departure.leave()`).                                              |
| page | `departure`           | `{ reason: "self" \| "party" }`: stage your last frame. Sent for every exit, however it began. |
| game | `departure-staging`   | At once: "I know this message, wait for me." Without it the page leaves after 0.6 s.           |
| game | `departure-ready`     | `{ view }`: the last frame is on screen. `{ view: null, problem }` when there is none.         |
| page | `departure-cancelled` | The trip is off: undo the stage (`resume`) and play on.                                        |
| game | `departure-resumed`   | The stage is undone, called off or held too long: the page shows its controls again.           |
| game | `scene`               | `{ inside, label }`: the visitor is in a place with its own way out, or back out of it.        |
| page | `scene-exit`          | The back arrow was pressed inside a scene: do what the scene's own Exit does.                  |

The page (`frontend/features/games/room/gameDeparture.ts`, `useGameDeparture.tsx`)
turns the view into the lobby's return view (planted, idle, third person) and
gives it to the lobby through the same bridge native spaces use
(`registerLobbyDestinationEntry`'s `depart`). A game that doesn't know the
messages still leaves; the lobby then opens without a matched frame.

## A party leaves together

When a member of a party starts the trip back, their page tells the party's
room, and every other member is offered to follow ("Ada is heading back to
the lobby. Follow / Stay"). Following is an ordinary exit with reason
`"party"`, so the game stages the same last frame. Staying keeps playing; the
offer lapses after 30 s. The notice travels between pages
(`gamePartyLeave.ts`); a game cannot send or forge one, and needs no code for
it beyond rule 1.

## The check

A game that declares `"departure": "matched"` in `game.json` gets a
`departure` stage in `pnpm games:check` (`scripts/games/departure-check.mjs`).
It plays the page's part and fails when:

| Code                      | What happened                                                      |
| ------------------------- | ------------------------------------------------------------------ |
| `DEPARTURE_NO_ANSWER`     | No `departure-ready`.                                              |
| `DEPARTURE_SLOW`          | The answer took longer than the page waits.                        |
| `DEPARTURE_NO_VIEW`       | No view, or one the lobby can't frame.                             |
| `DEPARTURE_BLACK_FRAME`   | A black, avatar-less frame at any point while leaving.             |
| `DEPARTURE_NO_AVATAR`     | The last frame shows no avatar.                                    |
| `DEPARTURE_WORLD_VISIBLE` | World or interface still lit in the last frame.                    |
| `DEPARTURE_MISMATCH`      | The avatar is not where, or not the size, the lobby will draw it.  |
| `DEPARTURE_NOT_HELD`      | The frame changed after the game answered.                         |
| `DEPARTURE_DEAD_END`      | The trip was called off and the game stayed on its last frame.     |
| `DEPARTURE_ONCE`          | Sent back into the game, it did not stage a second departure.      |
| `DEPARTURE_SCENE_NO_EXIT` | The scenario ended inside a scene and `scene-exit` did not end it. |
| `DEPARTURE_NO_SEAM`       | With `--lobby`: the trip through the running lobby failed.         |

It measures the avatar in the last game frame (the lit pixels) and compares
its centre, feet, head and height with the lobby's first frame. By default
the lobby's frame is projected from the view. With a running app the real
seam is recorded too, one animation frame at a time on a stepped clock:

```sh
pnpm dev                                    # and: npm --prefix multiplayer run lobby:dev
pnpm games:check ace --lobby http://localhost:13000
```

That travels lobby → game → lobby in headless Chromium and keeps the game's
last three frames and the lobby's first three; all six must show the avatar,
and the last and first must agree. Frames are written to
`games/<id>/.check/departure-*.png`, numbers to `check.json` under the
`departure` stage.

Tolerances: 4 % of the frame for position (6 % for the head), 15 % for size.

For resumable games the check calls the trip off after the last frame, as the page
does (`departure-cancelled`). The game has 1.5 s to say
`departure-resumed`; the frame after that must show more than the avatar
again (it is kept as `departure-resumed-frame.png`), and a second
`departure` must be answered, so a visitor sent back into the game can
still leave it. A game that is as dark while playing as its last frame is
taken at its word.

A scene is checked when the scenario ends inside one: the check then
sends `scene-exit` before anything else, as the back arrow would, and the
game has 1.5 s to say the visitor is out. To have a scene checked, end
`scenario.json` in it.

## Not built yet

-   The check does not walk into a scene by itself: it presses back only in
    the scene a scenario ends in, and a game with several scenes has one
    scenario. The starter has no scene.
-   The check does not wait the 12 s a game holds its last frame before it
    comes back by itself; the runtime's tests hold that timer
    (`games/runtime/test/departure.test.mjs`).
-   Bloom Garden still leaves with a cut: it needs the fade in its WebGPU
    post-processing chain and a stage in its game module.
-   The idle pose is not matched across the seam, only position and size.
-   Party members who follow return one by one, not as a formation.
