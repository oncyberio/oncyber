# Brief: Empty Space

## Game

An empty space to build on. Visitors stand on a grid floor with the Oncyber
mark on every tile, under a black sky. They walk, run and jump around it as
their Oncyber avatars and see everyone else who is there. There is nothing to
win, no score and no round: "format" is "world".

## Players

One to eight at once, in one shared place: everyone at the link is in one
room and sees the others walk, run and jump where they do. Nobody waits for
anybody. The page announces who is there and where they stand (`peers`); the
game sends its own visitor's pose and draws the others.

## Formats

-   1 player: walk around alone.
-   2 to 8 players: walk around together.
-   Late, dropped and extra players: someone who arrives later stands on the
    same floor and sees everyone already there. Someone who drops is gone
    from it, and nothing waits for them. Everyone in a party is on the floor,
    so there are no extra players.

## Arrival

A visitor from the lobby stands near the middle of the floor in the lobby's
last view (the locomotion kit's arrival helper), crouched, and stands up when
the page reveals the game. They can walk the whole floor at once. A direct
visit starts in the same place, standing. Everyone gets a spot of their own,
so two people who arrive together don't stand inside each other. The floor is
100 metres across and people stop at its edge. game.json says "arrival" is
walkable.

## Devices

Desktop, phone and gamepad. Walk with W A S D or Up and Down and turn with
Left and Right; on a phone, the touch stick; on a gamepad, the left stick or
the d-pad. Run: Shift, the Run button, the right trigger or a left stick
press. Jump, twice for a flip: Space, the Jump button, A. Look: drag on the
view, or the right stick. Switch between third and first person: Q, a right
stick press, or Switch camera in the page's More menu.

## Interface

None of its own yet. What is on the screen is the Oncyber page's (the dock,
the chat, the menu) and, on a phone, the runtime's stick and buttons. The
game's own goes in `src/ui.html`, `src/ui.css` and `src/ui.js`.

## Kits

The avatar kit draws the visitor and everyone else as their Oncyber avatars,
with name tags and the arrival pose, moving on the lobby's own clips. A
visitor with no avatar wears Oncyber's guest avatar. The locomotion kit does
the walking, the jumping, the camera and the arrival view. The look kit moves
one small shadow map along with the visitor and picks how sharp to draw.

## Sound and pausing

No sounds yet: `src/sound.js` is where they go, into the SDK's one output.
The page owns volume and mute. One pause path (sessionPausing): a hidden tab
and the page's menu suspend the game, and the visitor is where they were when
it goes on.

## Leaving and results

Every way to the lobby goes through the departure: the visitor stands still
in third person and the floor fades to black around the avatar. Nothing is
finished here, so nothing is reported.

## Saved data

Nothing is saved.

## Inspect

`screen`, `position` and `arrival` (the standard three), and `walked`
(whether the visitor has moved), `walkingCamera` (follow or first-person),
`partySize` and `options` (what a party this size is offered).

## Bot

bot.json walks: up for a second after arriving, then left, up and right for a
second and a half each, and a jump, expecting to still be in the space.
scenario.json is the lifecycle half: a lobby arrival, standing up, and a walk.
