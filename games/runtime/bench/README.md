# Two-player rollback benchmark

From the repository root, run

```sh
node --experimental-strip-types games/runtime/bench/sports.ts
```

Two peers use the real match channel and rollback runtime. A synchronous
simulation records both players' controls for 60 seconds, then both peers
play that tape at 60 frames/s. Each simulation tick uses integer millimetres.
Both fixtures have pursuit, gravity, rebounds and scoring. Basketball adds
possession and descending rim crossings. Association football adds low
deflections and a goal mouth. Each rate has its own input tape and reference.

-   Local delivers packets the next frame.
-   Loss delays state by 1–5 frames (17–83 ms), allowing reordering, and
    drops 5% at random with seed 713. Events take three frames reliably.
-   Burst adds 400 ms of missing host-to-guest state at the start of every
    ten seconds. This tests checkpoint recovery beyond the rewind window.
    A guest-to-host outage could permanently lose a guest action.

## Sample run

Linux x64, Node 24.22.1, after two warm-up runs. CPU is process user plus
system time per peer frame including benchmark bookkeeping. Frame p95 is
elapsed time per peer for receive, update, replay, pump and simulated
transport. Both use microseconds. Timings vary with load. This measures
synthetic rules and in-memory JSON delivery. It excludes rendering, real
networking and device input.

| Sport      | Hz  | Link  | CPU µs | Frame p95 µs | Unequal frames % | Ball p95 mm | Repairs |
| ---------- | --- | ----- | ------ | ------------ | ---------------- | ----------- | ------- |
| Basketball | 60  | Local | 9.10   | 11.42        | 22.5             | 0           | 0       |
| Basketball | 60  | Loss  | 9.57   | 20.11        | 41.0             | 152         | 0       |
| Basketball | 60  | Burst | 9.49   | 20.70        | 43.4             | 238         | 4       |
| Basketball | 120 | Local | 19.77  | 33.62        | 32.4             | 0           | 0       |
| Basketball | 120 | Loss  | 17.72  | 38.83        | 54.3             | 114         | 0       |
| Basketball | 120 | Burst | 21.07  | 43.92        | 56.7             | 228         | 4       |
| Football   | 60  | Local | 9.04   | 12.63        | 56.6             | 115         | 0       |
| Football   | 60  | Loss  | 13.34  | 23.87        | 78.0             | 493         | 0       |
| Football   | 60  | Burst | 13.21  | 23.13        | 79.9             | 802         | 8       |
| Football   | 120 | Local | 18.64  | 26.54        | 60.0             | 105         | 0       |
| Football   | 120 | Loss  | 21.01  | 50.31        | 78.1             | 417         | 0       |
| Football   | 120 | Burst | 18.39  | 42.75        | 79.4             | 669         | 5       |

Unequal frames count any difference in predicted state, including player
positions. Ball p95 measures simultaneous 3D separation between the peers.
Repairs count guest checkpoint corrections. Loss discarded 181 packets
and burst discarded 243 in each measured minute. All 119 host checkpoints
per case matched the reference. Both peers reached the reference state
after another second with controls released. The script asserts these
agreement checks and prints replayed ticks and final scores.

The larger gaps in football show that even a correct final score can come
with visible disagreements during play. Test on target devices before
choosing 120 Hz. It roughly doubled frame cost in several cases here.
