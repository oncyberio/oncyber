# Oncyber multiplayer optimization study

The changes are local and opt-in. The page owns WebRTC. HOTFOOT keeps its
custom rules and separate prediction switch. The generic SDK supports a
schedule selected with the [creator command](../docs/games/netbench.md).
Neither the experiments nor the proposed settings run during publishing.
No setting was applied automatically. Keep valuable outcomes independently
verified. Prediction, transport encryption and agreement between peers
cannot establish honest play.

The reference trees are Oncyber `e5fc4e7` and HOTFOOT `47aaff8`. The earlier
[direct match study](../docs/games/direct-results.md) covers the original
platform, flags, load limits and fallback. The tests below ran on Linux x64
with Node 24.22.1 and headless Chromium 156. All traffic stayed local.

## HOTFOOT

Three fresh browser processes each executed 7,680 measured corrections
after warming up. A sample includes ingestion from every guest and eight
steps of replay in an actual contested match, with all eight bodies on
the field. Every case checks state and ordered events against synchronous
rules, then emitted effects against the complete-history referee.
**All 23,040 comparisons passed.** Capturing the expected result, drawing
and network transit are outside the measured interval.

Each cell is p50 / p95 / p99 in milliseconds, taking the median of each
percentile across processes. The clone control uses the same optimized
rules and history ring as the other rows.

| Copy and spacing in ticks | Two humans                | Six humans                |
| ------------------------- | ------------------------- | ------------------------- |
| structuredClone 1         | 1.835 / 3.300 / 5.750     | 1.670 / 2.890 / 4.125     |
| Graph 1                   | 0.945 / 1.985 / 2.655     | 0.815 / 1.595 / 2.855     |
| Graph 2                   | 0.800 / 1.775 / 2.720     | 0.630 / 1.225 / 2.130     |
| **Graph 4**               | **0.750 / 1.735 / 2.465** | **0.570 / 1.240 / 2.280** |
| Graph 8                   | 0.810 / 1.755 / 2.715     | 0.605 / 1.325 / 2.455     |
| Graph 16                  | 1.000 / 2.280 / 3.565     | 0.755 / 1.800 / 2.905     |

Four ticks gave the lowest median correction cost at both sizes. Two ticks
gave a slightly lower p95 for six humans. Four was retained for one common
implementation and lower regular save cost. The three p95 measurements
were 1.845, 1.580 and 1.735 ms for two and 1.240, 1.085 and 1.360 ms for
six. Before optimizing off-ball decisions, the corresponding two-person
p95s were 2.395, 1.910 and 1.890 ms. CPU contention can still push a run
over budget.

The **4× CPU slowdown failed the 2 ms target**. With 128 corrections per
case and 64 warm-up steps, p95 rose to 10.265 / 8.230 ms. p99 reached
22.130 / 26.475 ms. This is an emulation on one machine. Physical phones,
WebKit, WAN paths, input hardware and GPU frame pacing still need testing.

An independent comparison with the previous game covered 9,600 steps,
623 events and 3,600 correction cycles including 3,309 actual rewinds.
There were no differences. Repeating the 60-trial controller runs from
rest and during sprint produced identical rows to the previous prediction
branch across symmetric and asymmetric paths. For the simulated 80 ms RTT,
±12 ms jitter and 2% loss case, the original movement gap of 12 ticks p95
became zero with prediction in both sizes. First changed picture took
nine ticks p95. On the 70 ms up and 10 ms down path the referee disadvantage
remained two ticks. Local response, referee assignment and receipt of a
changed picture are distinct measurements.

## Learning schedules for other games

This reproducible workflow runs offline from the Oncyber repository root.
Use a fresh output directory for each command.

```sh
node multiplayer/scripts/optimizer-study.mjs ./football-study football
node multiplayer/scripts/optimizer-study.mjs ./basketball-study basketball
```

Training compares seven schedules per generation with shared controls and
link impairments. Winners are selected using delivery and byte counts.
The winner then faces a second cohort through two real SDK instances
and an independent offline simulation. Verification freezes the policy and
uses a third seed range. Failure seeds from the two challenge runs enter a
new search. All seeds from those runs are excluded from its final test.
The method learns transmission parameters. It does not generate or load
untrusted code. The two sports are SDK fixtures, separate from HOTFOOT.

| Stage                  | Seeds and work                                                                                                             |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Initial search         | 42,424,242. Four generations on 4,096 tapes plus 512 two-peer validation pairs per sport                                   |
| First verification     | 99,999,989. 2,000 fresh pairs per sport                                                                                    |
| Challenges             | 77,000,011 and 88,888,889. 2,000 pairs each per sport                                                                      |
| Second search          | 61,000,013. New training, validation and eight football or three basketball regression tapes                               |
| Locked test            | 190,000,113. 2,000 unseen pairs per sport with the choice already made                                                     |
| Separate 120 Hz search | 51,000,031. Four generations, 1,024 tapes and 128 validation pairs per sport. Basketball also had 1,024 verification pairs |

A pair consists of one default and one candidate match. Each match runs
both peers. The full workflow evaluates **516,404 transport trials and
38,667 two-peer matches**, including the 11 regression matches. Training
trials reuse tapes across candidates. They measure input coverage through
the real channel without running two physics instances for every candidate.
All matches are short, with three seconds of input and a neutral flush.
Each search includes four generations of mutation and crossover. The 60 Hz study repeats the search with the earlier failure cases.

### Locked 60 Hz test

| Game       | Heartbeat / burst / tail | Default → selected payload             | Packet reduction | p95 / p99 delivery in ticks |
| ---------- | ------------------------ | -------------------------------------- | ---------------: | --------------------------- |
| Football   | 4 / 1 / 1                | 18,152,548 → 16,793,886 bytes (7.48%)  |            9.36% | 6 / 8 → 6 / 8               |
| Basketball | 4 / 3 / 4                | 17,990,676 → 15,364,861 bytes (14.60%) |            9.20% | 6 / 8 → 6 / 7               |

Both use the opt-in 250 ms history. The old receiver only accepts 200 ms.
Do not enable the longer history across mixed builds. Fast controls are
sampled every tick. A bit mask tracks changes and schedules a final send
opportunity for a one-tick tap. A timely packet can fill a gap up to 50 ms
further back, without replacing inputs or crossing a checkpoint. First-wins
still allows withheld input. An independent referee is needed for stakes.

Across the 4,000 locked candidate matches, 375,174 changes were delivered
with zero misses, no repairs and 28,000 confirmed checkpoint emissions.
Both arms finished with matching confirmed outcomes. The basketball control
needed one repair. Football replayed 577,733 ticks against 567,748 for its
control. These savings measure ASCII input payloads, excluding checkpoints,
binary framing and transport overhead. They do not measure server cost.

**The search also found unsafe settings.** One football control diverged
from offline rules in a challenge. A separate candidate missed a press.
Adding those traces to training led to a new football policy that passed
all eight regressions. The second basketball search saved about 27% but
diverged on seed 1,134,742,197. It was rejected before the locked test.
The first basketball policy was retained. At 120 Hz the football search
found no eligible byte reduction, and basketball saved 10.47% in separate
verification. No claim of universal zero divergence follows from a clean
test set. The CLI exits unsuccessfully on failed verification.

## Runtime and transport

A bounded, tick-tagged history replaces the SDK's growing and shrinking
maps. Small checkpoint states skip a redundant envelope serialization.
The history comparison matched 33,635 observations of packet acceptance,
outgoing data, positions, statistics and checkpoints. Median time per
scripted update across nine measured runs in Node went from 17.39 to
13.47 µs at two seats and 33.33 to 29.52 µs at eight seats, at 60 Hz.
At 120 Hz the corresponding figures were 21.49 to 16.40 and 61.48 to
52.13 µs. This includes input checks and replay with compact synthetic
rules. The eight-seat fixture combines seven inputs into one opponent.

The binary v1 codec keeps the prior encoding. 8,000 generated packets
matched the previous implementation and 25,124 mutated or truncated
frames had identical decoding behavior. Median Chromium batch means in
µs per packet were as follows, using 31 rounds of 512 operations per
process. The heap estimate uses a separate V8 GC trace in Node.

| Operation       | Before | After | JS heap bytes per operation, before → after |
| --------------- | -----: | ----: | ------------------------------------------- |
| Input encode    |  18.67 |  2.40 | 3283 → 97                                   |
| Input decode    |   5.99 |  2.29 | 3943 → 1977                                 |
| Snapshot encode |  24.93 |  3.54 | 6263 → 96                                   |
| Snapshot decode |  12.81 |  4.97 | 7666 → 3833                                 |

Returned buffers still own backing stores outside this estimate. Decodes
own their result arrays. This measures only the codec. The entire networking
stack has no demonstrated 0.5 ms frame bound or zero-allocation guarantee.

Native loopback WebRTC used host/host UDP and zero room gameplay sends
at 2, 4 and 8 clients. All 60, 360 and 1,680 expected deliveries arrived
exactly once. p95 was 3.31, 5.26 and 20.46 ms vs room 1.50, 5.37 and
6.17 ms on this machine. P2P did not consistently reduce transit time.
Real Chromium sandboxed HOTFOOT clients required local TURN over TCP.
Room gameplay deliveries fell from 346 to zero in 1v1 and 5,195 to zero
in 3v3. Those TURN tests still used centralized relay bandwidth. Setup,
presence and signaling also cost traffic. No production bill was sampled.

The [JS, Rust and C++ kernel study](../games/runtime/bench/kernels/README.md)
verified 2,583,168 browser outputs. JavaScript won for two checks per call.
For 4,096 checks, Chromium measured 2.15 ns per JS proximity check and
0.60 ns for copied C++ SIMD. Swept tests measured 4.01 vs 2.24 ns with
copied scalar C++. The benchmark covers individual contact predicates. A complete solver would need separate tests.
No WASM module is loaded in gameplay or shipped in the SDK.

## Reproduce the microbenchmarks

Use trusted local checkouts and the repository dependencies. Set `HOT` to
the absolute HOTFOOT package directory with Playwright and esbuild installed.
The two reference checkouts below need the specified revisions or equivalent
source from the earlier patch set. Set `CHROMIUM` to a local Chromium binary
if the Playwright browser is unavailable.

```sh
export NODE_PATH="$HOT/node_modules"
export LAB_HOTFOOT="$HOT"
export WIRE_BASELINE="$OLD_ONCYBER/frontend/features/games/room/matchWire.ts"
LAB_RUNS=3 LAB_ITERATIONS=640 LAB_WARMUP=256 node multiplayer/scripts/optimizer-lab.cjs
LAB_RUNS=1 LAB_THROTTLE=4 LAB_ITERATIONS=128 LAB_WARMUP=64 node multiplayer/scripts/optimizer-lab.cjs
node games/runtime/bench/history.mjs "$OLD_ONCYBER/games/runtime"
node multiplayer/scripts/direct-codec-parity.cjs "$WIRE_BASELINE"
(cd multiplayer && node -r ts-node/register/transpile-only scripts/direct-codec-run.ts "$WIRE_BASELINE")
(cd "$HOT" && node tools/rollback-parity.mjs "$OLD_HOT")
(cd "$HOT" && npm run bench:netplay -- --capture=response.html)
```

The HTML is a scrub-through of recorded positions in one paired simulation.
The accompanying MP4 renders the trace in slow motion. See the HOTFOOT
package's NETPLAY.md for the complete game test matrix. See the direct
match study for loopback setup and flags. Independent repeat runs can
change timing because of JIT, garbage collection and machine contention.
