# Brief: Tiles

## Game

One tile of a grid floor lights up. The first player to stand on it scores,
and another tile lights. A tile nobody reaches in six seconds is the floor's.
A round lasts 60 seconds. "format" is "match".

## Players

One to eight. A party plays the same round: one member's browser runs it and
sends the whole round to the others on the match channel, and they send back
the tiles they stand on.

## Formats

-   1 player: a round alone, against the floor.
-   2 players: head to head. 3 to 8: everyone plays. Both can also play alone.
-   Late, dropped and extra players: someone who arrives while a round is on
    can join it, from zero. When someone drops, the round goes on without them
    and their score stays; when it was the one running the round, the next
    member runs it on. A round seats eight, so nobody is left over.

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

Names, scores and the seconds left on top during a round, a Play button while
walking around, a card with the ways to play and one with the result. Plain on
purpose: this is a test of the SDK's rounds example.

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

Leaving a round, or for the lobby, ends it for this visitor and reports
nothing. A round that ends reports one result: everyone who played, or the
visitor against the floor.

## Saved data

The visitor's best round, in tiles, under the key `best`.

## Inspect

`screen`, `position` and `arrival` (the standard three), and `walked`
(whether the visitor has moved), `walkingCamera` (follow or first-person),
`partySize` and `options` (what a party this size is offered).
In a round: `format`, `role` (solo, authority or guest), `players`, `score`,
and `best`.

## Bot

bot.json walks, opens the menu, starts a round of 20 seconds, walks in squares
until the result shows and goes back to walking around. scenario.json does the
same up to the start of the round, through every device.
