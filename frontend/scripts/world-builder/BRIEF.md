# Brief for the shared world

## Game

A walkable place for friends to meet. The paths and landmarks in
`public/plan.json` define the setting. There are no rounds or scores.

## Players

One to eight visitors in a party. Each visitor sees nearby visitors as
their avatars. The same clock drives the scenery for everyone.

## Formats

One shared place for all party sizes. A late member joins in place.
A departed member disappears. Nobody waits for an open seat.

## Arrival

From the lobby, arrive in third person at the south entrance, looking
north along the main path. Walk as soon as the avatar stands. A direct
visitor chooses Step inside or presses E to begin.

## Devices

Walk with WASD, the left stick or the touch pad. Use Left and Right to
turn, drag or use the right stick to aim. Switch cameras with Q, the
right stick press or Switch camera in More. Run with Shift, Run or the
right trigger. Jump with Space, Jump or A. Jump again to flip.
Near a carousel or wheel, press E, the on-screen ride button or X to
ride or step off. Look around from the moving seat while riding.

## Interface

A golden entrance sign in Cinzel invites visitors in. The sign steps
aside for the view as they walk. Standalone builds include a View button.

## Kits

The avatar kit handles visitors, motion and arrival. The locomotion kit
moves the camera and walker, respecting the plan's collision boundaries.
The UI kit animates the title. The models kit decodes avatar textures.

## Sound and pausing

A quiet wind runs through the shared audio output. The host controls
mute and volume. A hidden tab or an open page menu pauses the visit
through sessionPausing.

## Leaving and results

The scene fades around the standing avatar on departure. No results.

## Saved data

None.

## Inspect

Check `screen`, `position`, `arrival`, `walked`, `worldReady`, and `onPath`.
The `ride` key names an active seat or returns an empty string.

## Bot

Walk in, turn across the path and jump. Verify that the scene is ready,
the avatar walked and the final position is reachable.
