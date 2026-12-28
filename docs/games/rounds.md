# Rounds: a start, a score and a winner

For coding agents building or changing a game. What `npx oncyber new` makes
is an empty space with nothing to win. This page adds rounds to it: a menu,
a score and a clock, a result, and a party playing the same round, with
people joining late and dropping out.

## The short version

In a game just made with `oncyber new`:

```sh
R=node_modules/oncyber/sdk/docs/games/examples/rounds
cp -r $R/src $R/test .
git apply $R/starter.patch
npm test && npx oncyber check
```

That is a small, whole game: a tile of the floor lights up and the first
player to stand on it scores. Now make it yours, `BRIEF.md` first: it still
describes the empty space.

| File                                     | What it does                                                     | You                            |
| ---------------------------------------- | ---------------------------------------------------------------- | ------------------------------ |
| `src/round.js`                           | The rules, as plain functions: what a round is and what scores   | Write your own, same names     |
| `src/match.js`                           | Who runs the round, joining, dropping, carrying it on            | Leave it                       |
| `src/play.js`                            | From the menu to the result: starting, reporting, the best score | Change where your rules differ |
| `src/world.js`, `src/ui.*`               | The lit tile; the menu, score and result, plain on purpose       | Draw your own                  |
| `game.json`, `bot.json`, `scenario.json` | What a party is offered, and how the check plays a round         | Keep them true                 |
| `test/`                                  | The rules and whole party rounds, played without a browser       | Change with your rules         |

`starter.patch` is every line that changes in the starter's own files. When
you have already changed those, it may not apply: read it and make the same
changes by hand. In a checkout of the repository the example is in
`docs/games/examples/rounds/`.

## How a round is played together

Alone, the visitor's own browser runs the round. In a party one member runs
it, the **authority**: it steps the rules and sends the whole round to the
others as a small snapshot, up to thirty times a second. The others send
what they did, a **claim** ("I stand on lit tile 12"), and draw what the
snapshots say. So everyone has the same score, and every member could carry
the round on.

| When                                             | What happens                                                                                  |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Someone comes while a round is on                | They are offered to join it, and start from zero                                              |
| A player drops or leaves                         | The round goes on. Their score stays on the board                                             |
| The one running it drops, or leaves              | The next member runs it on from the last snapshot, at once                                    |
| The one running it goes silent for three seconds | The same. If it was only slow, the two become one round again                                 |
| The one running it hides the tab                 | A hidden tab draws no frames, so it hands the round on and asks for its place when it is back |
| Two members start at the same moment             | One round goes on, the host's, and the other member joins it                                  |

A member who plays alone meanwhile is left alone. This works between the
members of a party, whose room has a match channel ([party.md](party.md)).
To let anybody who has your page open play each other, gather them at a
table first ([matchmaking.md](matchmaking.md)).

## Your own rules

`src/match.js` runs any rules with these eight functions, and knows nothing
else about your game:

| Function                       | What it does                                                           |
| ------------------------------ | ---------------------------------------------------------------------- |
| `create({ id, players, ... })` | A new round. What you pass to `match.start` comes in here              |
| `step(round, seconds)`         | Move it on. Set `round.over` when it ends                              |
| `claim(round, player, claim)`  | A player did something: count it if it is allowed. True when it counts |
| `join(round, player)`          | Someone joins, or comes back. False when there is no room              |
| `leave(round, player)`         | Someone left. Keep their score                                         |
| `playing(round)`               | The ids of who is playing now                                          |
| `snapshot(round)`              | The whole round as a short list of rounded numbers                     |
| `read(value, knows)`           | A snapshot back into a round, or null                                  |

-   **A round is data.** Plain numbers, lists and objects, with `id`,
    `elapsed`, `duration` and `over`. Nothing drawn, no timers and no
    `Math.random()`: whoever takes the round over must light the same tile
    next, so everything random comes from the round's `seed`.
-   **A claim names what it is about.** Lit tile 12, not "one more point".
    It is sent again until it is answered, so hearing it twice has to count
    once, and a late one has to count for nothing.
-   **The whole round, every time.** Any one snapshot may be the first
    somebody hears or the last one before they run the round. It has to fit
    1,200 characters.
-   **Trust nothing you read.** A snapshot and a claim come from another
    player's browser. Hold every number to its range and check every id.
-   **A claim is a player's word** for where they stand. Among friends that
    is fine; [trust.md](trust.md) says what it can't be used for.

When the thing people fight over moves by itself, a ball or a puck, let the
room step it instead ([physics.md](physics.md)). For a fast duel, every
screen can play the same inputs ([rollback.md](rollback.md)).

## What the check needs

-   `"format": "match"`, and `party` with one format for each way to play.
    `play` names the one two members start together: the check starts it,
    then drops first one member, then the other.
-   `late`, `dropped` and `extra` in plain words. The table above is what
    they say for the example.
-   `"results"` in `capabilities`, and `results.match`: the address at which
    the game plays a round by itself, short enough to wait for. `src/play.js`
    reads `?autoplay` and `?round=20`.
-   One result for each finished round and none for one that was left
    ([results.md](results.md)). A round alone is against somebody too: here
    the floor, which scores the tiles nobody reached.
-   The visitor's best is a saved key, `best` ([saved-data.md](saved-data.md)).
    It is read before it is written, and a best that only failed to load is
    never written over.

## Try it with somebody

`test/match.test.js` plays whole rounds through a room made of plain
objects, drops included. Then play it for real, with two browser profiles in
one party: start a round, join it, close the tab that runs it, and watch the
other one go on.
