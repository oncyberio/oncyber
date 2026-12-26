# Bodies that move like bodies

People see at once that a body moves wrong, and can seldom say why. They
say it twitches, or that the animation isn't right yet. Nearly always it is
one of two things. A joint is somewhere else from one picture to the next.
Or a body goes over the ground while no foot stands on it.

This page comes from a sports game of ours that was told so more than once.
Every clip and pose in it was fine by itself. What was wrong lay between
them: a pose set instead of reached, a body turned round in one picture, a
foot put down where the leg wasn't.

## What the kit does already

An avatar from `createAvatarKit` or `createAvatar` walks, runs, jumps and
stops on the lobby's own clips, and the kit takes it from one to the next
([avatar-kit.md](avatar-kit.md)). It needs two true things from you, every
frame:

-   **How fast it goes over the ground,** in `motion.speed` (m/s). The feet
    are fitted to that. With a speed of zero, or one twice too high, it
    slides as if on ice.
-   **Whether something takes it along:** `motion.carried` on a boat, a
    lift or a moving walkway. The check then asks for no steps.

The rest of this page is for games that pose bodies themselves
(`manual = true`), and for bodies that are not the kit's.

## Six rules

1. **Carry each movement into the next.** Nobody ends a run and begins a
   swing between two pictures. Give what the body was doing 0.1 to 0.2
   seconds to die down under the new movement, at the speed it had.
2. **Turn a body over several pictures.** The rules of a game may turn
   somebody round at once, and quick answers feel good. The body they are
   drawn with takes a sixth of a second for half a turn, and three pictures
   to get that fast.
3. **A foot that is down stays where it is** until it is lifted. Whoever is
   sent another way pushes off a foot that stands on the far side. A body
   that turns with both feet in the air was pushed by nobody.
4. **Weight takes time.** A shove, a dive or a stop doesn't set a speed. It
   adds to the one there is, and that runs out.
5. **A thing changes its way when something meets it.** A ball turns at the
   boot, the racket or the ground, in that picture and at that place. Get
   the foot to the ball in time, never the ball to the foot.
6. **Draw where the time of the picture is.** A game that counts in steps
   of a 60th, on a screen that asks 144 times a second, draws one step
   twice and then jumps by a whole one. Keep the last two steps and draw
   between them.

## One movement into the next

```js
import { createCarry } from "@oncyber/avatar-kit";

const avatar = kit.self;
const carry = createCarry(avatar); // one for each body you pose

// Every picture, after `kit.update(seconds, camera)`:
if (swing) {
    if (!avatar.manual) carry.next(0.12); // out of the walk into the swing
    avatar.manual = true;
    avatar.rest();
    pose(avatar.vrm, swing); // your pose, on the normalized bones
    carry.update(seconds);
    avatar.vrm.update(seconds);
} else {
    avatar.manual = false; // the kit takes it back into the walk by itself
    carry.update(seconds); // only looks, to know what to go on from
}
```

It takes how far every bone was off the new pose and how fast it was going,
and lets both die down along one curve. The new movement keeps its own
timing, so a racket still meets the ball when it should: let the carry be
over by then. From one pose of yours into another, call `next` again. When
somebody is put somewhere else on purpose, call `carry.cut()`.

## The check

While the check's bot plays, every body of the kit's is looked at as it is
drawn. Two warnings come of it. They never fail the check, and they say
what the body was doing, which joint it was, how far it went and when:

| Warning       | What it means                                                                                         | What to change                                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `BODY_LEAPS`  | Three times or more, a joint was out of its way for a picture, or somewhere else from one to the next | `createCarry` between two poses, a turn over several pictures. "The whole body" means rule 6                     |
| `BODY_FOLDS`  | A runner bends beyond 58° from upright or leans over by more than 45° in a quarter second             | Blend velocity and direction with position. Check the turn at 120 and 144 Hz.                                    |
| `BODY_GLIDES` | For a second and a half or more, a body on the move had no foot that stood                            | `motion.speed` as fast as they really go (m/s), or `motion.carried`. In poses of your own, a foot that is pinned |

The bodies a game draws in its own way have to be shown to it, once a
picture, where their joints really are in the world:

```js
import { bodyWatch } from "@oncyber/avatar-kit/bodies";

const watch = bodyWatch(); // null unless the page was opened with ?check

function drawn(seconds) {
    if (!watch) return;
    for (const { id, doing, joints, onGround } of players)
        watch.see(id, joints(), seconds, { doing, carried: !onGround });
}
```

`joints()` gives points `{ x, y, z }` by their VRM names: `hips`, `chest`,
`head`, and of both sides `Hand`, `LowerLeg` (the knee), `Foot` (the ankle)
and `Toes`, as in `leftFoot`. The more there are, the more is seen. Add
`facing` (radians) if they may spin on the spot on purpose: a quick turn is
then no leap, unless it is made in one picture.

The check prints what it looked at: `bodies: 2 drawn, judged over 61 s`.
Under 48 pictures a second a quick move and a leap look the same, so a
machine without a graphics chip mostly says `not judged` instead. Run the
check on a real one before you call the movement done.

### Check a turn on a fast screen

Use the same fraction for the location and the speed you draw. When speed
changes on a simulation step and the location changes on every frame, the
back can fold on just the frames between steps. Keep the simulation at its
own rate. Supply a fresh snapshot each time, and reset after a teleport.

```js
import { between, createSteps } from "@oncyber/avatar-kit";
const steps = createSteps(snapshot(), 1 / 60);
function draw(seconds) {
    const { past, current, fraction } = steps.draw(seconds, (dt) => {
        simulate(dt);
        return snapshot();
    });
    const x = between(past.x, current.x, fraction);
    const vx = between(past.vx, current.vx, fraction);
    pose(x, vx, past.action);
}
```

The watch samples down to 6.5 ms. It measures from hips to neck (or upper
chest, chest or head), using feet to exclude low slides. It ignores carried
bodies, cuts, long frame gaps and speeds under 1.5 m/s at standard height.
It reports three incidents or 120 ms of folding. Include the neck when
reporting a custom skeleton. Run a turn at 60, 120 and 144 Hz in tests.

### How a leap is told from a quick move

A kick goes from nothing to 20 metres a second in a few pictures, and must.
So a limit on speed says nothing, and neither does one on how suddenly it
changes: a landing is as sudden as a mistake. What gives a mistake away is
that it is taken back. A joint that is put somewhere else gains a speed in
one picture and loses it in the next, and one that is out of its way for a
picture comes back. Two changes in a row, one against the other:

```js
// p0 to p3: one joint in four pictures; a and b: two changes in a row
const a = p2.clone().addScaledVector(p1, -2).add(p0);
const b = p3.clone().addScaledVector(p2, -2).add(p1);
const leap = Math.sqrt(Math.max(0, -a.dot(b))); // metres
```

A kick, a landing, a start and a stop give next to nothing, however hard
they are, and a cut of 10 cm gives 10 cm at any rate of pictures.

| So far (cm)       | trunk | knees and feet | hands |
| ----------------- | ----- | -------------- | ----- |
| the lobby's clips | 6     | 23             | 25    |
| the check says so | 10    | 26             | 30    |
| aim for           | 3     | 12             | 12    |

The last line is where the game above is now, in 999 of 1000 pictures of a
match.

`createBodyWatch()` from `@oncyber/avatar-kit/bodies` needs no page and no
renderer, so a test can ask the same of a pose: show it every picture of
the move and look at `report()`.

## Looking at it

Numbers find a leap. They don't say whether a movement is good.

-   **Look at a strip:** twelve pictures of one move side by side, 0.04
    seconds apart, from the side and from the front. Knees that knock
    together show only from the front, a foot behind its ball only from the
    side.
-   **Measure the plain things first:** one straight run at every speed. In
    our game a knee leapt 13 cm in every stride of every run, and turns,
    tricks and whole matches had hidden it.
-   **Then whole rounds,** with something that presses all the buttons at
    the wrong times. That finds what no single test does.
-   **When two ways are close, look at both side by side.** The better
    number once came from hips that hung too low.
