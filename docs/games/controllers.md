# Games: controllers and haptics

Rule for coding agents: **every game works with a controller as well as a
keyboard, and the game's developer agrees to the buttons.** Bind each action
in `game.json`; the SDK does the rest. If the game has no controller layout,
run `npx oncyber controller`, show the developer what it suggests, ask about
the actions it marks `ASK`, then run it again with `--write`.

## Give a game its layout

```sh
npx oncyber controller                  # prints a layout, changes nothing
npx oncyber controller --kind racing    # when the guess is wrong
npx oncyber controller --write          # after the developer agrees
npx oncyber check                       # plays the game with a controller too
```

The command reads the actions in `runtime.input`, works out the kind of game
from its name, tags and description, and gives each action the button
players expect there ([controls-sheet.md](controls-sheet.md)). Buttons the
game already has are never changed. `ASK` marks an action whose name says
nothing the sheet knows: the button beside it is only a free one, so ask
which the developer wants.

What to ask, in one message: the kind of game, the button for each `ASK`
action, and whether anything they already have on a controller should move.

### A game published before controllers

Nothing breaks: it keeps running as published. To add a controller, update
the SDK, run the same command and publish again:

```sh
npm install --save-dev oncyber@latest
npx oncyber controller
npx oncyber controller --write
npx oncyber publish
```

A game whose host already calls `bindDeviceControls` (every starter does)
needs no code. One that does not adds that one line
([devices.md](devices.md)). The check reports `CONTROLLER_MISSING` or
`CONTROLLER_PARTIAL` as advice until then, and `publish` repeats it. Advice
never stops a publish.

## Rumble

Name it on the binding when the press itself is the moment:

```json
"jump": { "keyboard": ["Space"], "gamepad": "button-a", "haptic": "jump" }
```

It plays only when a controller made the press. When the moment comes later
(a ball meets a foot, a shot lands), play it there:

```js
import { rumble, rumblePattern } from "@oncyber/game-runtime/rumble";

rumble("hit");
rumble({ weak: 0.4, strong: 0.8, ms: 90 });
const engine = rumblePattern([{ at: 0, weak: 0.12, ms: 60 }], { loop: 120 });
engine.stop(); // quiet at once
```

| Name     | For                                |
| -------- | ---------------------------------- |
| `tap`    | Focus moved to the next thing      |
| `select` | Pressed, opened, picked            |
| `back`   | Closed, went back                  |
| `deny`   | Not possible here                  |
| `jump`   | Feet leave the ground              |
| `land`   | Feet are back                      |
| `hit`    | A contact: a kick, a catch, a bump |
| `heavy`  | A big impact                       |
| `charge` | Building power; loop it            |
| `goal`   | A goal, a win                      |

Both calls are safe anywhere: with no controller, or in a browser without
rumble (Firefox, iPhone and iPad), nothing happens and nothing throws.
`leftTrigger` and `rightTrigger` in an effect reach the motors in Xbox
triggers and are left out elsewhere.

**Where it feels good.** On things the player caused or that happened to
them, short, and stronger for bigger moments. Never while idle, never on
every footstep, never for more than half a second without a reason, and
never as the only sign that something happened.

The page has one Vibration switch and sends it to the game as `haptics`
(`{ enabled }`). The SDK obeys it, and stops everything while the game is
paused, hidden or closed. Don't add a switch of your own.

## PlayStation 5 triggers and light

```js
import { padEffects } from "@oncyber/game-runtime/pad-effects";

padEffects({
    right: { kind: "click", from: 0.3, to: 0.6, strength: 0.8 }, // a shot
    left: { kind: "resist", from: 0.2, strength: 0.5 }, // a brake
    light: "#ff8800",
});
padEffects({ left: { kind: "off" }, right: { kind: "off" } });
```

`shake` (`from`, `strength`, `hz`) makes a trigger tremble. The game asks
with the message `pad-effects` and the page sends it to the controller over
WebHID, which a sandboxed game cannot use itself. The visitor allows it
once, in the page's Controller panel; it needs Chrome or Edge on a computer.
Treat it as a bonus: anyone else still gets rumble. Set an effect when the
state changes, not every frame, and turn it off when the state ends. The
page turns it off when the visitor leaves.

## Reading the controller

Read actions from `context.input` and `context.pressed`. A stick is a
binding too: `left-stick-x`, `right-stick-y`. For what a binding can't say:

```js
import {
    currentFamily,
    buttonLabel,
    lastDevice,
    onDeviceChange,
    readPad,
} from "@oncyber/game-runtime/pad";

buttonLabel("button-a", currentFamily()); // "Cross", "A", ...
onDeviceChange((device) => ui.prompts(device)); // "keyboard", "gamepad", ...
const pad = readPad(); // once a frame: sticks, triggers 0 to 1, buttons
```

Show the button of the device in the player's hands, and change it when
they pick up another. `readPad().right` is the raw right stick, for skill
moves and aiming. Don't call `navigator.getGamepads()`: `readPad` already
handles dead zones, unplugging and layouts.

`bindPadMenu(element)` from the same module lets the d-pad and left stick
move among a menu's buttons, A press one and B close it. Pass
`active: () => boolean` when the menu shares the screen with play.

## What the page keeps

**Start** opens Oncyber's menu in every game (message `pad`,
`{ button: "button-start" }`), so leave it free. A game that already binds
`button-start` keeps it, and the check suggests moving it
(`CONTROLLER_START`). While a page menu is open the controller works in the
menu and the game gets nothing.

On the site itself: the sticks walk and look in the lobby and in galleries,
A jumps, the right trigger runs, Y opens emotes, the d-pad steps onto the
bottom bar, and A and B press and go back in every panel. Travelling builds
a pulse up to the clap and lands softly on the other side.

## Findings

| Code                 | Meaning                                                     |
| -------------------- | ----------------------------------------------------------- |
| `CONTROLLER_MISSING` | No controller support claimed. Run `npx oncyber controller` |
| `CONTROLLER_PARTIAL` | Some keyboard actions have no button                        |
| `CONTROLLER_START`   | The game takes Start from the page's menu                   |

All three are advice. A game that claims `gamepad` must still pass the
controller visit ([devices.md](devices.md)).

## Where it lives

| Path                                    | What                                         |
| --------------------------------------- | -------------------------------------------- |
| `games/runtime/src/pad.ts`              | Sticks, buttons, labels, last device         |
| `games/runtime/src/rumble.ts`           | Presets, effects, patterns                   |
| `games/runtime/src/padMenu.ts`          | Focus by controller                          |
| `games/runtime/src/padEffects.ts`       | Trigger feel and light                       |
| `games/runtime/src/controlTemplates.ts` | The sheet as data, and the suggestions       |
| `games/cli/lib/controller.mjs`          | `oncyber controller`                         |
| `frontend/features/controller/`         | The site's own controller support and WebHID |
