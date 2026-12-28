# Can a shared ball replay from a physics snapshot?

**Keep the server authoritative for shared rigid bodies.** Two fresh worlds
matched at every tick in this drill. When a third world started from a
snapshot during a contested touch at 120 Hz, the ball's path diverged by
up to 1.28 m. For [rollback](rollback.md), the saved state must contain
everything the next step needs. The [party physics](physics.md#party-physics)
snapshot stores position, rotation, velocity and spin for each moving body.
It carries no solver history.

## Reproduce

From the checkout, with the multiplayer dependencies installed, run

```sh
cd multiplayer
node node_modules/ts-node/dist/bin.js scripts/tumble-bench.ts
```

The script loads the server's pinned Tumble WebAssembly engine through
`loadEngine()` and steps the shared world wrapper. Six kinematic capsules
converge at 4 m/s on three lanes. Two opponents contact the same dynamic
ball in one tick. A subsequent impulse sends it across the walled court.
The drill resets the ball every two seconds. Only the benchmark changes
the step duration. The live service still uses 60 Hz.

## Replay

Two fresh worlds receive the same inputs in the same order. The test
compares every moving body's 13 floats byte for byte and counts distinct
player contacts with the ball each tick. At the first simultaneous touch,
a third fresh world loads that tick's moving-body snapshot and follows the
same script through second four.

| Rate   | Fresh ticks matched | Restore tick | First differing tick | Peak ball error |
| ------ | ------------------: | -----------: | -------------------: | --------------: |
| 60 Hz  |             240/240 |           31 |     None through 240 |             0 m |
| 120 Hz |             480/480 |           60 |                   61 |          1.28 m |

The successful 60 Hz restore covers one contact and one input sequence.
A single process cannot establish equality across browsers or devices.

## Cost on one development machine

Node 24.22.1, Linux x64, AMD EPYC 7763, `tumble.js`
`0.0.0-canary-20261123-89d3af2b`. After a warm-up at each rate, nine
trials per rate each simulate 120 seconds, alternating which rate runs
first. Each timed loop includes movement, physics, contact callbacks,
timers and 20 Hz snapshot creation. The script checks that all nine final
world hashes agree within each rate.

| Rate   | Median CPU per tick (range) | CPU per simulated second | Median p95 elapsed per tick |
| ------ | --------------------------: | -----------------------: | --------------------------: |
| 60 Hz  |         5.60 µs (4.22–7.49) |                 0.336 ms |                     7.50 µs |
| 120 Hz |         4.46 µs (3.47–9.16) |                 0.535 ms |                     7.70 µs |

Process CPU includes user and system time divided by the tick count.
Elapsed time comes from a separate clock around each tick. Rates have
different contact timing and different numbers of snapshots per tick.
The ranges overlap. In this run, doubling the tick rate cost about 1.6×
as much CPU per simulated second. These numbers exclude world creation,
message encoding, network transit, room scheduling, rendering and other
matches. They cannot predict deployment capacity or input latency.

A second process reproduced the replay results, including the 120 Hz
divergence, and final hashes 3537488216 at 60 Hz and 2069991400 at 120 Hz.
Its median CPU costs were 0.306 and 0.513 ms per simulated second.
