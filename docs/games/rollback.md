# Deterministic multiplayer

Use rollback for small matches where both players should feel a press on
the next simulation tick. Every machine runs the same rules. Late buttons
can change a prediction, and the active host settles disagreements.

| When to use it              | SDK path                                                                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Automatic transport         | Use the existing party or table channel. The page handles routing, consent and fallback. See [direct delivery](direct.md).                 |
| Deterministic play          | Use `createTableRollback` for a table or `createRollback` for a party.                                                                     |
| Player-hosted rules         | Use [requests and snapshots](multiplayer.md#a-match-with-a-single-decision-maker) for turns, hidden hands or state too large for rollback. |
| Server-authoritative bodies | Use [party physics](physics.md#party-physics). The room steps the WebAssembly scene and checks pushes.                                     |

The host is a player. A matching checkpoint tells you two simulations
agree. It cannot establish that a player is honest. Keep valuable rewards
and competitive results behind a trusted service.

See [input delivery experiments](netbench.md) to test an optional
`schedule` against your own controls before changing transmission rates.

## A two-player table

This example counts distance in integer steps. The code belongs inside a
game that already receives updates from the runtime. Provide the game's
own controls and drawing function.

```js
import { createMatchmaker } from "@oncyber/game-runtime/matchmaking";
import { createTableRollback } from "@oncyber/game-runtime/rollback";

const table = createMatchmaker({ max: 2 });
let race;

function clearRace() {
    race?.dispose();
    race = undefined;
}

table.on("start", () => {
    race = createTableRollback(table, {
        initial: [0, 0],
        maxInput: 1,
        isState: (value) =>
            Array.isArray(value) &&
            value.length === 2 &&
            value.every((n) => Number.isInteger(n) && n >= 0 && n <= 1000),
        step: (lanes, buttons) =>
            lanes.map((x, i) => Math.min(1000, x + buttons[i])),
    });
});
table.on("end", clearRace);

// In the game's join action, call table.join().
function update(seconds) {
    if (race) {
        const lanes = race.update(seconds, () => Number(isRunning()));
        drawRace(lanes);
        const result = race.checkpoint;
        if (table.state.isHost && result?.state.includes(1000)) {
            clearRace();
            table.end(result);
        }
    }
    table.update();
}

function dispose() {
    clearRace();
    table.dispose();
}
```

The adapter reads the room's table ID, seed, local member, elapsed time
and current host. Leave the channel's single
`state()` slot to the simulation. Keep calling `table.update()` every frame.
Call `clearRace()` on a local leave too. The [matchmaker](matchmaking.md)
still owns joining, leaving and ending a table.

The example starts at tick zero, when the adapter can read the original
seat order from the room. To support rejoining, save
`table.state.members.map((m) => m.id)` at the start of the round, keyed
by table ID and seed. After tick zero, pass that saved list as
`createTableRollback(table, { ...rules, players })` or the adapter throws
`ROLLBACK_PLAYERS_REQUIRED`. The room removes departed members. Their
input columns must stay in place. The adapter checks that all remaining
members occur in the original order, but only the game can restore the
missing IDs. If the list is unavailable, wait for the next round.

## A party match

At an agreed start, choose a unique round ID of 1–96 letters, digits,
underscores, dots, colons or dashes. Share the same initial state and
ordered list of up to eight active member IDs, one per connection. Keep
the list fixed, even when a player drops. Spectators cannot submit input.

```js
import { createRollback } from "@oncyber/game-runtime/rollback";
import { matchAuthority } from "@oncyber/game-runtime/roster";

const game = createRollback({
    ...rules, // initial, maxInput, isState and step as above
    round,
    players,
    self: link.roster.self,
    channel: link.channel,
    authority: () => matchAuthority(link.roster, players),
});
const stop = link.on("match", (packet) => {
    const member = link.roster.members.find((m) => m.id === packet.from);
    if (member?.state === "here" && member.seat === "player")
        game.receive(packet);
});

// In update(seconds), while the party is online and the round is active.
game.update(seconds, readButtons);
link.channel.pump();
// Call stop() on leaving the round.
```

## Rules and limits

-   Use the same game build and fixed rate, 60 Hz by default. Set
    `hz: 120` on all clients only if collisions benefit and the slowest
    device can replay fast enough. Each update advances at most 100 ms.
    A rejoining party member needs a trusted `startTick` and the original
    seat order. Recreate the simulation after a long pause if clocks drift
    apart. A relay stores no game history.
-   `update(seconds, sample)` calls `sample(tick)` once per new tick.
    Return an integer from zero (idle) through `maxInput` (at most
    4294967295). Pack buttons as bits and quantize axes. Buffer a brief
    tap until sampled. Derive edges in the rules from previous buttons.
    Inputs repeat in packets for 200 ms. Missing input holds the last
    value for at most 250 ms before returning to idle.
-   `step(state, inputs, tick)` returns the next JSON position. The first
    step is tick 1. Use integer arithmetic, stable iteration order and a
    seeded generator whose state travels in the position. Keep clocks,
    rendering, sound, analytics and rewards outside this function. It can
    run again. Treat `game.state` and the value returned by `update` as
    read-only. Read `game.checkpoint` for the latest finalized tick and
    position, or `null` while none is available. Wait for the host's
    final result before awarding points.
-   Keep the entire position compact. Validate every field and range with
    `isState` before trusting it. The escaped JSON checkpoint and envelope
    must fit the 1200-character channel limit. Exceeding it throws
    `ROLLBACK_STATE_SIZE`. Try the largest position in a test.
-   The helper keeps two seconds of history. A delayed button can revise
    the last 250 ms. Twice a second the host sends a finalized checkpoint.
    Peers compare the exact JSON at that tick and replay newer inputs on
    disagreement. Watch `game.stats` for `rollbacks`, `replayed` ticks,
    `verified` checkpoints, `corrections` and `rejected` packets. Check
    `channel.stats` separately for rate limits and drops.
-   Test two browsers and record the transport used. Drop an input packet,
    disconnect the host and rejoin. Confirm both clients settle on the same
    position at the same tick without duplicating a finish or reward.
