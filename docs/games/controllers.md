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

## Players choose their own buttons

Every game gets this, with no code: Oncyber's menu has Controls, and there
"Change buttons". The controller in the player's hands is drawn large,
PlayStation, Xbox or Joy-Con, with every action beside its button. The player
picks an action and presses the button they want it on, and the two swap. It is
kept for that game. Two buttons always swap, so no action is ever left
without one. Start, the d-pad's page button and the sticks stay put.

The screen opens over the menu. Circle, B or the way back at the top left
returns to Controls, and Start goes straight back to the game. The lobby and
the spaces have the same screen for their own buttons, one layout for all of
them.

**Keep using game.json's names.** `button-a` in the game is always the
button you gave that action; the SDK reads it, and draws it, where the
player has put it. That covers bound actions, `readPad()`, `padGlyph`,
`buttonLabel`, `createPadHints`, `holdGlyph` and `data-control`. A menu's own
press and back never move: draw those as `menu-select` and `menu-back`, and
read them with `readPad({ exact: true })` or `bindPadMenu`.

Say what each action does, in the player's words, and give a part of the
game with buttons of its own a `group`. Each group is a page, and swaps in
one leave the others alone. An action with no group is on every page, and
moves on all of them at once.

```json
"shoot": { "gamepad": "button-b", "label": "Shoot", "group": "attack" },
"tackle": { "gamepad": "button-b", "label": "Tackle", "group": "defence" },
"finesse": { "gamepad": "right-bumper", "label": "Finesse", "group": "attack" },
"sprint": { "gamepad": "right-trigger", "label": "Sprint" }
```

`"note": "Twice: low and hard. With {finesse}: curled"` puts a line under the
row, with the button Finesse is on now in place of its name. `"fixed": true`
shows a button and keeps it where it is, and a stick with a `label` is shown
that way too.

A modifier or a double tap is an action like any other: bind the button that
is held or tapped, and read the timing yourself. A game that reads the
controller by hand asks for each group:

```js
import { readPad, remapReading } from "@oncyber/game-runtime/pad";

const exact = readPad({ exact: true }); // once a frame
const attack = remapReading(exact, "attack");
if (attack.buttons["button-b"].down) shoot(); // wherever Shoot is now
hints.set([{ button: "button-b", label: "Shoot", group: "attack" }]);
```

To offer ready-made layouts, name the buttons that differ; the other half of
each swap follows. The player flips through them with L2 and R2, LT and RT,
or the arrows beside the name. The one on the screen is in use, and what
differs is written under it, so two or three with a short name are enough.
One that moves nothing gives the game's own layout its name, "Default"
without it. "Custom" joins them once the player moves a single button:

```js
bindSessionKeys(session, {
    // ...
    padPresets: [
        { label: "Classic" },
        {
            label: "Alternate",
            buttons: { shoot: "button-x", tackle: "button-x" },
        },
    ],
});
```

Running needs no layout. An action named `run` or `sprint` on
`right-trigger` or `right-bumper`, on every page, has a switch beside those
buttons, and one press takes it to the other of the two. What was there
comes back in its place. The layout stays the one that was chosen, and
another layout leaves running on the side the player likes.

A game may open the screen from its own menu. On Oncyber the page shows it
over the paused game; opened on its own, the game shows the same one:

```js
import { openPadRemap } from "@oncyber/game-runtime/pad-remap";

controllerButton.addEventListener("click", () =>
    openPadRemap({ onClose: () => menu.focus() })
);
```

`padLayout()` from `/pad-layout` is the choice as plain data, and
`onPadLayout(listener)` tells of a change. Neither needs saving: that is done.

Outside Oncyber it takes the game's look from custom properties on
`.oncyber-pad-remap` (`--remap-shade`, `--remap-ink`, `--remap-soft`,
`--remap-line`, `--remap-hover`, `--remap-chosen`, `--remap-chosen-ink`,
`--remap-font`, `--remap-radius`). The message is `pad-layout`, both ways:
the game sends what can change (`map`), the page sends what the player chose
(`layout`)
and when they are done (`closed`).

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

**It always stops.** No game can leave a controller vibrating, whatever
its code does:

-   One effect is at most 2.5 s. The SDK sends its own stop when an effect
    ends, and once more a moment later, so a stop the browser loses
    doesn't keep the motors on.
-   Each pad has a budget of about 4 s of full-strength vibration (11 s of
    a light buzz), earned back while it is still. Spent, the pad rests:
    effects are refused until nobody has asked for 0.6 s. A game that
    calls `rumble()` every frame goes quiet after a few seconds and stays
    quiet. `rumbleState()` says `still`, `playing` or `resting`.
-   A looping `rumblePattern` ends after 10 s unless `maxMs` says otherwise
    (at most 60 s). Call `stop()` when the moment ends anyway.
-   Hiding or leaving the page stops every pad that played.

The limit is a pure state machine, `games/runtime/src/motorState.ts`.
Drive the motors only through `rumble` and `rumblePattern`: calling
`vibrationActuator` or `hapticActuators` yourself skips it
(`CONTROLLER_RUMBLE_RAW`).

The page has one Vibration switch and one Invert look switch, and sends them
to the game as `haptics` (`{ enabled, invertLook }`). The SDK obeys it, and stops everything while the game is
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

`shake` (`from`, `strength`, `hz`, `ms`) makes a trigger tremble, and
stops by itself after `ms` (2 s unless set, at most 5 s): keep calling
`padEffects` with it while it should go on, and the SDK renews it. The page
cuts a shake that runs 6 s without a 1 s break, ends it when the page is
hidden, and turns the triggers off when the page is left. The game asks
with the message `pad-effects` and the page sends it to the controller over
WebHID, which a sandboxed game cannot use itself. The visitor allows it
once, in the page's Controller panel; it needs Chrome or Edge on a computer.
Treat it as a bonus: anyone else still gets rumble. Set an effect when the
state changes, not every frame, and turn it off when the state ends. The
page turns it off when the visitor leaves.

## Joy-Cons

Two Joy-Cons are one controller, with every button, both sticks and rumble: a
game that works with a controller works with them, with no code. On these, A
sits on the right and B at the bottom. A confirms, as their owners expect, so
`button-a` is A and `button-b` is B; X and Y stay where they are printed. The
SDK does this for bindings, `readPad`, the names and the drawings. A game that
reads `navigator.getGamepads()` by itself passes each pad through
`nintendoButtons` from `/pad` first.

One Joy-Con alone is held sideways: one stick, four buttons, SL and SR. It has
no look stick and no d-pad, and its pictures show which of the four to press
instead of a letter. The page suggests connecting the other one.

### Their motion

A Joy-Con also knows how it moves. The browser tells only the page, over
WebHID (Chrome or Edge on a computer), after the visitor connects each one
once in the Controller panel. A game asks for it:

```js
import { watchPadMotion } from "@oncyber/game-runtime/pad-motion";

const motion = watchPadMotion(); // when the part that uses it begins
const hand = motion.read().right; // every frame; undefined without motion
if (hand) {
    aim.x += hand.turn.x * seconds; // radians, to the right
    aim.y += hand.turn.y * seconds; // radians, up
}
motion.stop(); // when it ends
```

`turn` is where the front end is going, in radians a second, however the
Joy-Con is rolled in the hand: add it up to point at things. `tilt` is how it
is held (`x` rolled to the right, `y` pointing up, in radians), and `swing` how
hard it is moved, in g. The message is `pad-motion`, both ways: the game sends
`{ on }`, the page sends `{ left, right }`.

Motion is a bonus. Most players won't have it, so a stick or a button always
does the same thing. Nothing drifts to a corner for good: point relative to
where the hand was, and let the stick move the same thing.

## Two people, two controllers

Someone picks up a second controller, anywhere on Oncyber, and is asked to
join. From then on they travel with the visitor and count as one more in the
party. The visitor keeps the keyboard and the first controller. A keyboard and
one controller work too: "Add a player on this computer" in the Controller
panel. Joining, choosing an avatar and leaving are the page's: a game has no
screen for them.

A game says how many it takes in `game.json`, 2 to 4:

```json
"party": { "sizes": [1, 8], "local": 2 }
```

Without `local` nothing changes for it: every controller drives the visitor.
With it, the second player is a member of the roster like any other, with
their own `id`, name, avatar, seat and state. Two things are different:

-   `with` is the id of the member whose computer they play on.
-   Their controls are read here. No packet of theirs ever comes.

```js
import { isLocal } from "@oncyber/game-runtime/roster";
import { rumble } from "@oncyber/game-runtime/rumble";

update(context) {
    for (const member of players) {
        if (!isLocal(roster, member.id)) continue; // over the match channel
        const { input, pressed } = context.player(member.id);
        move(member, input.moveX, input.moveY);
        if (pressed.shoot) shoot(member);
    }
}
rumble("hit", { player: member.id });
```

`context.player()` with no id, or with the visitor's own, is `context.input`
as ever. So is any name the game has for a visitor who is alone, such as
`"self"`. Play a round alone with a controller too: it is the case most
players start with. `readPad({ player: id })` and `currentFamily(id)` read their
controller directly. The buttons are the same for both, with whatever the
visitor changed.

-   **Your own menus** read the visitor's controller. To let the second
    player press too, give them a navigator of their own beside it:
    `createPadNavigator({ scope, player: id })`, disposed when they leave.
-   **A host of your own** between the controls and the session passes the
    player on: `action(name, value, player)`.
-   **No party needed.** A visitor who came alone and whose friend joins gets
    a trip of two with no room behind it (`trip.room` is empty). It can come
    in the middle of a visit: `party(trip)` runs, and `arrived` fires on the
    party link. Offer the match then.
-   **In a party** everyone's screen has the same roster. The one they are
    with sends for both: put both players' input in the packet.
    `matchAuthority` never picks a member who has `with`.
-   **Unplugged** is `away` for 20 seconds, then they have left, as for a
    dropped connection.
-   **One screen.** Frame both players, or split the view. Say who is who
    with names or colours, and show both players' buttons.
-   **Results** between two people on one computer are not counted as a match
    between two accounts.

Try it with two controllers, or with the keyboard and one.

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

### The camera

**Up looks up.** Pushing the right stick up raises the view; the camera
itself sinks behind the player. It is what players expect, and a game that
does the opposite feels broken. Pass the stick through `lookStick`, which
also turns gently for small pushes, keeps a sideways push level and applies
the visitor's "Invert look" setting:

```js
import { lookStick } from "@oncyber/game-runtime/pad";

const look = lookStick({ x: input.lookX, y: input.lookY });
yaw -= look.x * 2.6 * seconds; // radians a second at full tilt
pitch += look.y * 1.5 * seconds; // positive pitch looks up
```

A mouse is different: its handler gets pixels, with down positive. Don't send
the stick through it.

### Buttons on screen

While the player holds a controller, show the buttons that work now, bottom
right, and change them each time what the player can do changes: entering a
mini game, taking a seat, opening a menu. A mini game nobody explained is a
mini game nobody plays.

```js
import { createPadHints } from "@oncyber/game-runtime/pad-hints";

const hints = createPadHints(hud, { className: "my-hints" });
hints.set([
    { button: "right-trigger", label: "Fire" },
    { button: "right-stick", label: "Aim" },
    { button: "button-b", label: "Leave" },
]); // safe every frame; hidden for a keyboard, a mouse or a finger
```

It draws the shapes of a PlayStation pad or the letters of an Xbox or Nintendo
one in the text colour. `padGlyph("button-a")` from `/pad-glyphs` gives one picture, for
a prompt in the game's own look.

### Hold to leave

A tap should never end what the player is in the middle of. A button that
leaves a ride, a race or a match takes one second without letting go, and the
progress runs round the button's own border. Say so beside the button:

```json
"leave": { "keyboard": ["KeyE"], "gamepad": "button-b", "hold": 1000 }
```

`context.pressed.leave` then comes at the end of the second, once, and a
light rumble builds on the way. Letting go early does nothing. A key and a
finger still act at once. `data-control="leave"` buttons draw the border by
themselves; in the hints, name the action, and keep it to "Hold to leave"
(what is being left is on screen already, and the longer text doesn't fit):

```js
hints.set([{ button: "button-b", label: "Hold to leave", hold: "leave" }]);
```

Closing a page, a list or a card is not leaving: there a tap is right. When
one button does both, change it while the page is open:

```js
import { setHold } from "@oncyber/game-runtime/pad-hold";

setHold("leave", 0); // a tap closes the page
setHold("leave"); // game.json's second again
```

`holdGlyph(button, action)` from the same module gives the picture alone, and
`createHold()` the timing alone.

### Buttons a control presses

`E` to try again, ✕ to try again, or a tap: name the action on the button
and all three work. Declare the action in `game.json` like any other.

```html
<button data-control="restart">Try again</button>
```

```js
import { bindUiControls } from "@oncyber/game-runtime/ui-controls";

const controls = bindUiControls({ input: manifest.runtime.input, root: ui });
restartButton.addEventListener("click", restart); // the one place it happens
```

The key and the controller button bound to `restart` click the element while
it is shown and enabled, and the game does not get that press as well. An
open `<dialog>` keeps the others out; with two on screen, the one in focus or
the last one wins. So one action can serve many buttons: `interact` opens a
door while walking and tries again on the result card.

Each button wears its key or the picture of its controller button, and
changes when the player picks up the other device or moves the button; with a finger it wears
none. Put `<kbd data-control-key></kbd>` where it should stand (it goes first
otherwise) and style it with `className`; `data-control-key="off"` on the
button draws nothing. Never write a key into the interface: `<kbd>E</kbd>`
is wrong for everyone holding a controller. For a prompt that isn't a
button, `drawControl(element, input, "interact")` draws one cap.

Show the button of the device in the player's hands, and change it when
they pick up another. `readPad().right` is the raw right stick, for skill
moves and aiming. Don't call `navigator.getGamepads()`: `readPad` already
handles dead zones, unplugging and layouts.

`bindPadMenu(element)` from the same module lets the d-pad and left stick
move among a menu's buttons, A press one and B close it. Pass
`active: () => boolean` when the menu shares the screen with play.

## What the page keeps

**D-pad down** steps onto Oncyber's bottom panel in every game (message
`pad`, `{ button: "dpad-down" }`), and up or B goes back to the game. After a
match it steps onto the page's result card first (Rematch, Next game). Walking
belongs on the left stick: an action bound to both a stick and the d-pad
answers to the stick alone. The other three directions are free for actions
of their own (next item, emotes). A game with an action that has only d-pad
down keeps the whole d-pad, and so does a menu open in the game.

A second controller answers to the page only while it is asked to join; then
it is that player's alone, except Start, which opens the menu for anyone. The
page tells the game whose is whose (message `pad-players`), and the runtime
keeps them apart.

**Start** opens the Oncyber menu in every game (message `pad`,
`{ button: "button-start" }`) and pauses it: the page sends `pause` and, when
the last panel closes, `resume`. The menu has Resume, Back to Home, Party,
Friends and Settings, then More, where your game's own actions stand
([contract.md](contract.md#game-actions-in-more)). Its Settings hold the
game's own settings and lead to the Controller panel. In it A presses, B goes
back and Start closes it; Party, Friends and Settings also open with View (as
the party does on Home), X and Y. A match with someone on another computer
goes on under it, and so does a place visitors share; the rule is in
[controls-sheet.md](controls-sheet.md#the-same-in-every-game). So leave Start
free and give no other button a pause. A game that already binds
`button-start` keeps it, and the check suggests moving it
(`CONTROLLER_START`). While a page menu is open the controller works in the
menu and the game gets nothing.

On the site itself: the sticks walk and look in the lobby and in galleries,
A jumps, the right trigger runs, Y opens emotes, the d-pad steps onto the
bottom bar, and A and B press and go back in every panel. Travelling builds
a pulse up to the clap and lands softly on the other side.

## Findings

| Code                    | Meaning                                                     |
| ----------------------- | ----------------------------------------------------------- |
| `CONTROLLER_MISSING`    | No controller support claimed. Run `npx oncyber controller` |
| `CONTROLLER_PARTIAL`    | Some keyboard actions have no button                        |
| `CONTROLLER_START`      | The game takes Start from the page's menu                   |
| `CONTROLLER_PAUSE`      | A pause or menu of the game's own is on another button      |
| `CONTROLLER_LEAVE`      | A tap leaves: the action has no `hold`                      |
| `CONTROLLER_NAMES`      | An action's name would tell a player nothing: add `label`   |
| `CONTROLLER_TOGETHER`   | Two can play, but not on one computer: no `party.local`     |
| `CONTROLLER_RAW`        | The game reads the controller past the player's own buttons |
| `CONTROLLER_LOOK`       | The camera takes the right stick without `lookStick`        |
| `CONTROLLER_RUMBLE_RAW` | The game drives the motors itself, past the SDK's limit     |
| `UI_CONTROL_UNKNOWN`    | A `data-control` names an action `game.json` doesn't have   |
| `UI_KEY_FIXED`          | A key is written into the interface                         |

All are advice. A game that claims `gamepad` must still pass the
controller visit ([devices.md](devices.md)).

## Where it lives

| Path                                    | What                                          |
| --------------------------------------- | --------------------------------------------- |
| `games/runtime/src/pad.ts`              | Sticks, buttons, labels, last device          |
| `games/runtime/src/players.ts`          | Whose each controller is                      |
| `games/runtime/src/rumble.ts`           | Presets, effects, patterns                    |
| `games/runtime/src/padMenu.ts`          | Focus by controller                           |
| `games/runtime/src/padGlyphs.ts`        | Pictures of the buttons                       |
| `games/runtime/src/padHold.ts`          | Hold to leave, and the border that shows it   |
| `games/runtime/src/padLayout.ts`        | The player's own buttons: rows, swaps, checks |
| `games/runtime/src/padRemap.ts`         | The screen that changes them                  |
| `games/runtime/src/padLink.ts`          | Where they are kept, and the message          |
| `games/runtime/src/padHints.ts`         | The buttons that work now, on screen          |
| `games/runtime/src/uiControls.ts`       | Keys and buttons for things on screen         |
| `games/runtime/src/padEffects.ts`       | Trigger feel and light                        |
| `games/runtime/src/controlTemplates.ts` | The sheet as data, and the suggestions        |
| `games/cli/lib/controller.mjs`          | `oncyber controller`                          |
| `frontend/features/controller/`         | The site's own controller support and WebHID  |
| `frontend/features/oncyber-menu/`       | The menu that Start opens                     |
