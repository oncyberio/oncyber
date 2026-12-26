# Direct matches and prediction

These tests supported the opt-in trial that came before the
[default](direct.md). The two changes have separate controls.
Prediction affects the first frame a player sees. Routing changes the trip
to the referee, the cost of delivery and the time it takes to get a result
back. A fast prediction can still be wrong.

## Baseline and method

The pre-change platform was `dev` at `891b69b`. The game starting points
were `claude/hotfoot` at `3425df9` (including ACE) and `luna/latest` at
`3290ab1`. The baseline room bridge passed 103 tests. The relevant server
suites passed 70 and the SDK match, matchmaking and parity files passed.
A 15-packet burst from each seat through the original party handler gave
30, 180, 840, 1,800 and 3,720 deliveries at 2, 4, 8, 16 and 32 members.
The last two sizes include spectators. The existing caps are eight senders
and 32 total party members. No production traffic was sampled.

The party channel originally carried both controls and snapshots on the
same room transport. The page already owned connection lifecycle, seat
identity, iframe messaging and voice. The new channels live there too.
Voice retains its separate permissions and ICE policy. The roster, tables,
public poses, server physics, commerce and presence still depend on the room.
The player referee runs HOTFOOT's custom physics. The [SDK](rollback.md)
also supports compact deterministic games with independent state checking.

## What changed in HOTFOOT

All numbers below are **p95 in 60 Hz ticks** from paired matches running
the game controller and SDK with seeded, frame-quantized network delivery.
One case has 60 1v1 trials and 60 full 3v3 trials. Five guests in each
3v3 trial share a referee. Figures in pairs list 1v1 then 3v3.
The first input follows neutral controls. The full game report also
covers movement while already holding sprint and includes p50 and p99.

| RTT, one-way jitter, state loss | Original visual gap | Predicted visual gap | Absolute referee gap after replay | Predicted confirmation |
| ------------------------------- | ------------------: | -------------------: | --------------------------------: | ---------------------: |
| 33 ms, none                     |               7 / 7 |                0 / 0 |                             0 / 0 |                  4 / 4 |
| 67 ms, none                     |             10 / 10 |                0 / 0 |                             0 / 0 |                  6 / 6 |
| 80 ms, ±12 ms, 2%               |             12 / 12 |                0 / 0 |                             0 / 0 |                  9 / 9 |
| 180 ms, ±35 ms, 8%              |             19 / 19 |                0 / 0 |                             0 / 0 |                15 / 16 |

The visual gap measures the difference between first displacements over
1 mm in each player's local match view. The referee gap compares the
steps that consumed each player's change, including rewinds. Confirmation
is when the guest receives the resulting picture. At 80 ms it can take
150 ms at p95 despite immediate local movement. Neither test includes
controller polling, display scanout or the cost of drawing the scene.

**Asymmetry matters.** At 80 ms RTT, ±5 ms jitter and 2% loss, a 70 ms
guest uplink and 10 ms downlink left a two-tick p95 disadvantage. Reversing
the route gave a one-tick guest advantage. Both results held for neutral
and active controls. A midpoint estimate cannot distinguish clock offset
from unequal one-way delays. This misses the one-tick fairness goal.
Tests also cover mixed versions, two local controllers, substitution,
spectator isolation, referee change, lost batches, tackles, dribbling,
shooting, rebounds, saves and simultaneous contacts. The movement percentiles
cannot be generalized to all of those actions.

## Transport measurements

One Linux machine, Node 24.22.1 and Chromium 156. Connections join real
local Colyseus rooms. Native WebRTC ran in one Node process. Browser
clients share one parent page. Chromium here required a relay for a working
peer connection. Both ends used a local TURN fixture over TCP. The native
run reported host/host UDP for every selected ICE path. The two environments
have different runtimes and scheduling. Compare each against its own room
control. Each row is one run and setup includes sequential room joins.

| Environment | Players | Path     | Setup ms | Delivery p50 / p95 / p99 ms | Room gameplay sends | Deliveries |
| ----------- | ------: | -------- | -------: | --------------------------- | ------------------: | ---------: |
| Node        |       2 | Room     |      191 | 0.8 / 3.2 / 4.2             |                  60 |         60 |
| Node        |       2 | UDP      |      455 | 0.7 / 7.4 / 19.4            |                   0 |         60 |
| Node        |       4 | Room     |      113 | 1.4 / 9.7 / 10.0            |                 120 |        360 |
| Node        |       4 | UDP      |      494 | 2.2 / 17.5 / 38.4           |                   0 |        360 |
| Node        |       8 | Room     |       79 | 2.3 / 12.3 / 19.4           |                 240 |       1680 |
| Node        |       8 | UDP      |     1172 | 10.0 / 34.0 / 47.4          |                   0 |       1680 |
| Chromium    |       2 | Room     |      182 | 1.7 / 4.6 / 5.2             |                  60 |         60 |
| Chromium    |       2 | TCP TURN |      512 | 2.7 / 9.5 / 35.6            |                   0 |         60 |
| Chromium    |       4 | Room     |      130 | 4.0 / 28.7 / 55.7           |                 120 |        360 |
| Chromium    |       4 | TCP TURN |      993 | 3.8 / 10.5 / 12.6           |                   0 |        360 |
| Chromium    |       8 | Room     |      233 | 7.4 / 13.7 / 19.1           |                 240 |       1680 |
| Chromium    |       8 | TCP TURN |     1304 | 6.5 / 12.9 / 22.8           |                   0 |       1680 |

Each sender emitted 30 packets at 35 ms intervals, every tenth a reliable
event. Each row delivered every expected message once. At eight players
the UDP run used 28 connections and 120 outgoing signaling messages. The
WebRTC counters recorded 45,306 channel bytes and 233,141 transport bytes
sent after setup across both ends of all pairs. Setup itself used 91,721
transport bytes. The Chromium TURN run used 43,352 and 185,190 bytes after
setup with a 6.49 MB JavaScript heap sample. Browser counters exclude parts
of the network stack. They are unsuitable for calculating a provider bill.

UDP removed this workload from the room and had **higher** p95 on this
machine. TURN also removed room sends while consuming centralized bandwidth.
Neither establishes a general latency win. Eight remains the existing
seat limit. These samples do not establish an optimal density threshold.
See the [projected cost and host upload](direct-cost.md).

In the four- and eight-player runs a link was deliberately closed.
A broadcast 400 ms later delivered 12/12 and 56/56 messages respectively.
Two simultaneous two-seat tables had two links and delivered 120/120
messages to the correct participants. Both two-player bridges detached
from signaling and exchanged 4/4 state and event deliveries. The test
kept the underlying sockets open. A fake-clock test exercises the
20-second expiry, as well as ending grace on a failed link. An individual
disconnect can still cause an away notice and host migration.

Chromium touch and mobile viewport emulation covered mixed support,
blocked ICE, TURN and parallel tables. Mixed and blocked pairs delivered
60/60 messages via the room. The emulated TURN pair delivered 60/60 with
a 62.2 ms p95. No physical phone was tested.

## HOTFOOT in sandboxed browser frames

The browser lab ran one real match controller and installed SDK per
opaque-origin, script-only iframe. A local parent drove 390 steps of
1/60 s each and routed the SDK messages through the page bridges. Players
stood still until step 350, then moved together. This isolates first
movement and the cost of waiting at kickoff. No 3D renderer ran in these
frames. Each row is a single trial. The baseline used the original
interpolation path and the new SDK with the flags off.

| Match | Prediction | Path     | Host / guest onset ticks | Room deliveries | Room JSON bytes | Host update p50 / p95 / p99 ms |
| ----- | ---------- | -------- | ------------------------ | --------------: | --------------: | ------------------------------ |
| 1v1   | Off        | Room     | 1 / 7                    |             346 |         102,247 | 0.2 / 0.8 / 2.4                |
| 1v1   | On         | Room     | 0 / 0                    |             276 |         102,249 | 0.2 / 2.2 / 9.5                |
| 1v1   | On         | TCP TURN | 0 / 0                    |               0 |               0 | 0.2 / 1.0 / 3.2                |
| 3v3   | Off        | Room     | 1 / 7                    |           5,195 |         838,205 | 0.1 / 0.9 / 2.0                |
| 3v3   | On         | Room     | 0 / 0                    |           1,370 |         613,561 | 0.2 / 1.3 / 3.1                |
| 3v3   | On         | TCP TURN | 0 / 0                    |               0 |               0 | 0.2 / 1.0 / 2.5                |

The guest column covers all five guests in 3v3. Both predicted routes
showed input-frame movement. The referee rewound once in each predicted
match. The guest correction hook ran 32–33 times per guest over the
390 steps, including estimates with sub-centimetre error. The maximum
pre-smoothing distance was 5.76 cm. No local SDK packets were dropped.

With the room path, directing input to the referee, lowering neutral
cadence and compressing repeated samples together cut 3v3 deliveries
by 74% and JSON payload by 27%. The 1v1 JSON total stayed essentially
flat. Before run-length compression the predicted 1v1 trial used
118,257 bytes. All 56 seeded benchmark rows retained the same timing
and replay metrics after compression. Room JSON is the UTF-8 size of
reserialized received envelopes. It excludes protocol framing and differs
from Colyseus wire encoding. High-activity matches can cost more.

The final TURN trials sent 97,988 and 631,616 WebRTC transport bytes
after setup. A separate 3v3 run concurrent with CPU-intensive benchmarks
sent 41 messages via the room in addition to TURN. All players still
moved on the input frame. The room must remain available for fallback.

## Other games and physics

-   In ACE, a predicted guest serve slide reduced p95 first movement from
    300 to 16.7 ms in the 180 ms, ±35 ms, 8% profile. The rally ball
    discrepancy stayed at 1.726 m p95. The improvement is specific to the
    serve. See the ACE README and paired duel runner in the games checkout.
-   Luna Luna's in-memory park exercised simultaneous boat races, Balloon
    Dodge, chess, checkers, gallery shooting, riders and spectators. The
    original boat logic allowed one race and an unrelated session could
    affect Balloon Dodge. The new opt-in race mode and scoped contact lists
    isolate groups. One incoming update now invokes one matchmaker callback
    instead of nine. The park study covers 2, 4, 8, 16, 32, 64, 100, 200 and
    500 simulated visitors. With 16 tables and 200 visitors, aggregate tick
    p50/p95/p99 was 2.248/8.839/17.065 ms. At 500 it was
    3.911/21.832/43.504 ms. The last p99 exceeds the 33.33 ms budget.
    Neither case establishes concurrent browser or server capacity.
-   In the [1v1 basketball and football fixtures](../../games/runtime/bench/README.md),
    119 host checkpoints per case matched a synchronous reference. Both
    peers converged in all 12 cases. At 60 Hz under burst loss, simultaneous
    predicted ball positions still differed by 238 mm and 802 mm at p95.
-   In [Tumble](tumble-bench.md), full reruns matched at 60 and 120 Hz.
    Restoring only moving-body data at a simultaneous touch diverged by
    1.28 m at 120 Hz. Keep server physics at 60 Hz and preserve the game's
    existing custom rules. Snapshot-only rollback of an arbitrary solver
    needs additional evidence.

## Reproduce the measurements

Install the platform, multiplayer and game dependencies from their lockfiles.
Use a separate tool folder to keep browser and native test dependencies
out of the deployed service. Run these from the multiplayer package in a
trusted local checkout. Use a Chromium executable and a private, short-lived
test TURN configuration. Keep TURN credentials out of logs and source control.

```sh
LAB_TOOLS=$(mktemp -d)
npm install --prefix "$LAB_TOOLS" playwright@1.63.0 esbuild@0.25.12 @roamhq/wrtc@0.10.0
export NODE_PATH="$LAB_TOOLS/node_modules"
export CHROMIUM=/usr/bin/chromium
LAB_NODE=1 node scripts/direct-lab.cjs
LAB_BLOCKED=1 node scripts/direct-lab.cjs
# Set LAB_TURN to a JSON RTCIceServer in the shell for relay-only tests.
# With no LAB_TURN the browser must be able to use local host candidates.
node scripts/direct-lab.cjs
# HOTFOOT_DIR points at the absolute game package folder containing src/.
LAB_HOTFOOT="$HOTFOOT_DIR" LAB_PINNED=1 node scripts/direct-lab.cjs
node -r ts-node/register scripts/direct-cost.ts
node -r ts-node/register scripts/tumble-bench.ts
node --experimental-strip-types ../games/runtime/bench/sports.ts
```

The lab binds Colyseus to loopback on port 2597. Override with `LAB_PORT`.
Its synthetic test fails on a missing or duplicate message, wrong sender,
cross-table delivery or failed fallback. The game test fails on missing
seats, a local drop or predicted onset above one tick. Treat `mode=direct`
as the requested data-channel route. Check `turn` and `usage.paths` for
the selected route. Inspect `sent` separately for room fallback.

In the games checkout run `npm run bench:netplay -- 60` in HOTFOOT,
repeat with `--asymmetric`, then repeat both with `--active`.
Run `npm run bench:duel` in ACE. In the Luna checkout use
`npm run bench:park`, then compare `-- --single` and `-- --legacy`.
The individual game reports document the seeds, controls and limits.

## Release decision

Since 26 December 2026 links are [on by default](direct.md) for builds
whose runtime keeps packets in order, and strangers connect only through
TURN. What follows is the decision these measurements supported at the
time, and what they still do not show. [Telemetry](../telemetry.md) now
collects some of it from real visits.

Keep the [flags](direct.md) off by default. Prioritize an opt-in test of
prediction over the existing room, then measure whether each region
benefits from direct ICE. Test separate devices on independent access
networks with synchronized visual timing, long sessions, background tabs,
NAT changes and real signaling outages. Measure TURN incidence, battery,
GPU time, frame pacing and resource cost with provider meters. The
mobile viewport test cannot substitute for hardware.

The public world retains the existing server-managed proximity and
capacity controls. The direct layer groups active seats by table.
General overlapping proximity meshes, device-aware peer assignment and
an empirically optimal mesh cutoff remain open. There is no new independent
dispute or payout authority. A peer signature binds a session to a negotiated
endpoint. The referee can still lie about simulation. Do not accept peer
scores for financial settlement or valuable rewards. Require trusted
replay or existing server authority and deny disputed awards.
