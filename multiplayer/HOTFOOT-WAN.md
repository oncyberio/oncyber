# HOTFOOT across three regions

## Decision

Keep the priority input sender opt-in for private, unranked matches. It
reduced guest dispatch time, acknowledgement time and guest bytes in
all eight pairs of real browser trials. The referee did more work and
visual correction distances increased on some paths. Keep the current
four-tick checkpoint spacing. Test the optional one-use checkpoint on
phones before enabling it broadly.

For HOTFOOT, use `?prediction=1&phaseClock=1&wan=1` on both clients.
The parent transport separately required, before links became the default,
`GAME_DIRECT=1` on the service,
`NEXT_PUBLIC_GAME_DIRECT=direct` on the frontend and, at the time, explicit per-browser
consent. Direct peers can learn each other's IP addresses. See
[operator setup](../docs/games/direct.md) for consent and relay settings.
Removing `wan` restores
the earlier prediction protocol. Disabling prediction restores the legacy
game path. No network access was added to the game iframe.

## Regional 1v1 results

The independent Fly runner supplied 16 paired-condition trials on 25
December 2026. The runner verified MATCH1, SHA-256
`5480e961f5a78c069258c545f245e285e698ed75d23427b06cb6295bed2f5dff`,
built from HOTFOOT b7c2230 and Oncyber 04be6cdf. It bundled real game rules,
the pinned match channel and the frontend codec. A scripted match ran for
about 14 seconds. There was no 3D rendering, account service, deployed
matchmaker or live iframe in these WAN trials. The room and isolated
frame are tested separately below.

Chromium 151.0.7922.34 ran on shared CPU machines with 1 GB each.
The first run used Ashburn (iad), Frankfurt (fra) and Singapore (sin),
with one referee page and one guest page on each machine and three
simultaneous matches per round from 18:15 to 18:17 UTC. The second run
from 18:18 to 18:20 UTC used only Ashburn and Singapore, one page per
machine. Both ran baseline then improved with seed 7001, then reversed
the offerer and ran improved then baseline with seed 7002. The offerer
was the referee. Baseline used the previous prediction and phase timing.
Improved added the negotiated priority sender. Both used WebRTC.

Private signaling exchanged only STUN-discovered server-reflexive UDP
candidates. All reports showed direct UDP at both ends on entry and exit.
The runner verified every sender's application packet and byte count
against its peer, no invalid messages, no excess button counts, all 16
score comparisons and all 16 serial referee replay checks. It confirmed
deletion of the test apps. These measurements cover inter-region data
centers. They cannot establish consumer NAT success rates, cellular
performance, transport overhead, a cloud invoice or physical phone speed.

| Metric across eight matches per mode          |    Baseline |    Priority |
| --------------------------------------------- | ----------: | ----------: |
| Median of guest p95 sample to dispatch        |    33.50 ms |     3.65 ms |
| Median of guest p95 sample to cumulative ACK  |   246.10 ms |   224.45 ms |
| Guest first movement after sample             |     0 ticks |     0 ticks |
| Guest button edges counted in referee history |   182 / 192 |   192 / 192 |
| Guest gameplay payload                        |   251,962 B |   146,787 B |
| Referee gameplay payload                      | 1,224,065 B | 1,230,075 B |
| Combined gameplay payload                     | 1,476,027 B | 1,376,862 B |
| Replayed ticks, excluding checkpoint prefixes |       5,281 |       6,437 |
| Median of referee p95 update                  |     3.65 ms |     3.85 ms |
| Median of referee p95 rewind with tracing     |     4.80 ms |     4.45 ms |
| Median of guest p95 correction estimate       |     1.002 m |     1.090 m |

Guest payload fell 41.74%. Combined payload fell 6.72% because referee
snapshots dominate the traffic. Replayed ticks rose 21.89%. The measured
direct game payload traveled peer to peer. Signaling, probes, IP,
SCTP/DTLS and the test control channel are outside these payload counts.
Lower payload is not an equal percentage reduction in a hosting bill.

Each client sampled three one-tick presses for each of eight buttons.
MATCH1 counts rising edges per button in the final referee tape. Its ACK
is the first picture acknowledging at least that sequence. A count can
hide a miss and a duplicate of the same button. An ACK or a matched score
alone cannot establish execution. The zero-tick motion measurement means
a position changed in the same update as a sampled control. It excludes
physical input polling, rendering and scanout. The referee replay rebuilds
the accepted tape and checks serialized state in the same engine. It
does not prove peer determinism or independently verify a prize.

### Missing presses and phase changes

-   In the concurrent run, the baseline Singapore referee with an Ashburn
    guest counted seven fewer edges. Its score was 1–0 with 264 ticks
    outside play. Each other match ended 0–0 with seven non-play ticks.
    The guest counts in that match were shoot 3, pass 2, tackle 2, through
    2, jump 3, lob 1, slide 3 and swap 1. The goal prevents attributing
    all seven deficits to the sender. Match phases differed between arms.
-   In the isolated run all four matches had seven non-play ticks, no goals
    and no delivery deficit. With an Ashburn referee and Singapore guest,
    baseline seed 7002 lacked one shoot, tackle and swap. The paired priority
    run recorded all 24. The other two matches also recorded all 24.
    A perfect delivery count therefore does not ensure input preservation.
-   For the concurrent subset the dispatch medians were 33.35 and 3.65 ms,
    ACK medians 217.10 and 189.85 ms. The isolated values were 33.70 and
    4.10 ms for dispatch and 303.70 and 271.40 ms for ACK. These are
    medians of per-match nearest-rank p95s from 24 taps each. They are
    sensitive to frame scheduling and are not pooled packet percentiles.

The recorded CSVs are [concurrent](scripts/field/match-fly.csv) and
[isolated](scripts/field/match-isolated.csv). The first has no score or
phase columns. The phase qualification above came from the runner.
Columns dispatch, ack, updates and rewind are p95 milliseconds. Correction
is p95 metres, ticks counts replayed steps, sent and refBytes count
application bytes and gaps records delivery deficits. Run
`node scripts/field/match-summary.cjs` from multiplayer to recompute totals.
The [field guide](scripts/field/README.md) documents setup and review.

## Transport controls

These are separate echo trials. Each row starts with the echo initiator.
An RTT does not identify either one-way delay. The original 64-byte probe
ran at 60 Hz for 20 seconds over unordered, zero-retry DataChannels on
three simultaneous pairs. Every public direction received 1,200 echoes.
The private control missed two iad to sin and three sin to iad echoes.

| Direction | Public RTT p50 / p95 / p99 ms | Private p95 ms | Repeat public / private p95 ms | Repeat public p95 minus min ms |
| --------- | ----------------------------- | -------------: | ------------------------------ | -----------------------------: |
| iad → fra | 85.8 / 86.4 / 88.1            |           88.1 | 88.6 / 86.8                    |                            1.0 |
| fra → iad | 86.3 / 87.3 / 89.3            |           88.4 | 88.1 / 86.7                    |                            0.6 |
| fra → sin | 157 / 157.3 / 157.7           |          160.8 | 156.7 / 162.5                  |                            1.1 |
| sin → fra | 157.1 / 157.6 / 158.2         |          160.6 | 157.1 / 162.8                  |                            1.4 |
| iad → sin | 219 / 220 / 222               |          228.6 | 231.3 / 251.0                  |                            1.0 |
| sin → iad | 218.8 / 219.7 / 221.8         |          228.5 | 231.4 / 251.3                  |                            1.3 |

The repeat received 14,400 of 14,400 echoes. In an independent browser
timer exercise, eight blocks in ABBA BAAB order gave 150 samples per
block per direction. Rounding and feedback bias reduced the median of
six public p95 absolute dispatch errors from 0.83 to 0.53 ms. All six
private directions also improved. This result concerns a periodic probe.
Game inputs are sent only after sampling and simulation boundaries stay
fixed.

The [FIELD1 control](scripts/field/fly-results.json) ran at 18:04:57 to
18:06:19 UTC. Three simultaneous pairs selected server-reflexive UDP over
IPv6. The HOTFOOT codec probe delivered and echoed 1,260 input frames,
1,260 pictures and 180 reliable events with no skipped or echo-dropped
slots. Per direction it sent 36,960 B of inputs, 87,780 B of pictures and
4,320 B of events. Input RTT p95 ranged from 89.3 to 235.3 ms. The linked
record contains all six directions and their p50, p95, p99 and maximum.

## Simulation and changes after MATCH1

The following tests ran locally. The regional page and its checksum were
kept unchanged. The follow-up requests dispatch before preview simulation,
waits for a real sample instead of sending a legacy packet between high
refresh frames, and recovers only the required changed samples from a late
batch. It adds per-press schedule and game phase diagnostics. No regional
result above is attributed to these subsequent revisions.

The game harness in HOTFOOT's `tools/wan.mjs` loads its actual rules, the
pinned SDK and the frontend codec. The reference tree is c77c0ff with
prediction and phase timing. Trials pair the same inputs, network draws
and random seeds. A counter-based generator indexes network draws by
sender, receiver, time slot and lane. A different schedule can therefore
encounter different losses. Nine reserved seeds 7001–7009 were used after
three pilot seeds. The final recovery adjustment was informed by the
reserved set, so its rerun is a regression check. There are 31 profiles,
two match sizes and nine runs, or 558 matches per arm. Several guests
share a referee and their samples are correlated.

The first six profiles per mode use the initial public RTT quantiles.
The model interpolates between the median and p95, caps the upper tail at
p99 and mirrors the central spread below the median. Private rows shift
that curve to the reported private p95 and inject the observed missing
fraction as synthetic loss per leg. Each echo direction defines a whole
link scenario. It does not measure a one-way transit time.

The asymmetric profiles allocate 64% of modeled RTT upstream and 36%
downstream, or the reverse. They add independent ±9 ms upstream and ±3 ms
downstream jitter plus 2% state loss. Outage adds a 320 ms two-way
blackout of the first guest. Long uses a synthetic 250 ms path with the
64% uplink split, jitter and loss. Displays run independently at 60, 90
or 120 Hz with clock offsets up to 3 ms and a timestamp wrap near onset.
All physics runs at 60 Hz.

| Mode          | Players | Attempts | Missing baseline / MATCH1 / follow-up | Baseline → follow-up p95 age ms | Follow-up p95 gap ticks |
| ------------- | ------: | -------: | ------------------------------------- | ------------------------------- | ----------------------: |
| Direct        |       2 |      432 | 16 / 0 / 0                            | 146.2 → 120.3                   |                       1 |
| Direct        |       6 |    2,160 | 85 / 10 / 10                          | 142.5 → 123.8                   |                       1 |
| Private       |       2 |      432 | 14 / 0 / 0                            | 149.6 → 130.1                   |                       1 |
| Private       |       6 |    2,160 | 90 / 2 / 2                            | 146.2 → 129.6                   |                       1 |
| Slow uplink   |       2 |      432 | 73 / 0 / 0                            | 158.3 → 153.7                   |                       1 |
| Slow uplink   |       6 |    2,160 | 349 / 1 / 0                           | 160.1 → 157.1                   |                       1 |
| Slow downlink |       2 |      432 | 8 / 0 / 0                             | 116.4 → 96.8                    |                       1 |
| Slow downlink |       6 |    2,160 | 28 / 0 / 0                            | 120.5 → 96.8                    |                       1 |
| Outage        |       2 |      432 | 133 / 78 / 78                         | 158.3 → 153.7                   |                       1 |
| Outage        |       6 |    2,160 | 409 / 79 / 78                         | 160.2 → 157.1                   |                       1 |
| Long          |       2 |       72 | 33 / 0 / 0                            | 183.1 → 183.1                   |                       2 |
| Long          |       6 |      360 | 167 / 0 / 0                           | 187.2 → 183.0                   |                       2 |

Each guest attempts eight different single-tick controls. Age measures
virtual time from sampling to the first referee step containing that
button, including replay. Gap measures absolute distance between the
intended sample boundary on the referee timeline and the first rising
edge in final history. These nearest-rank percentiles pool surviving
presses per mode and size. The counts are essential because a missing
press never contributes latency. Gap is distinct from simultaneous
host-versus-guest movement and physical input latency. The 250 ms case
misses the one-tick goal. Simulated movement onset was zero additional
ticks at p95 in all follow-up groups.

Of 13,392 attempts per arm, the baseline lacked 1,405, MATCH1 lacked 170
and the follow-up lacked 168. In the last arm, 108 were sampled during
the blackout, 48 were pending when it began and 12 overlapped a pause
or a phase boundary near the intended tick. These categories describe
timing overlap, not proof of cause. All 108 simulated drop, return and
authority replacement sequences per arm passed. They check seat return
and agreement on the successor. They do not establish seamless rendering
through a real network change.

In the reproducible six-player loss case, seed 7004 on iad–sin, a
one-tick swap in sample 466 disappeared when only sample 467 reached
the referee in time. The packet still contained both samples. The old
recovery attempted to shift five samples, exceeding its four-tick limit.
The follow-up keeps the swap and release by shifting one tick. It also
repairs the same guest's failure in the outage variant. The nine-tick
window, accepted inputs and committed goals stay protected.

The serial oracle starts 500 ms before controls begin so a legal rewind
can precede the first active sample. It reconstructs the final tape
with the reference rules and checks the complete state. Neither normal
nor rolling follow-up showed duplicate edges, serial divergence, missing
initial motion or settled score disagreement. Guest payload over the
scored windows changed from 15,940,861 B to 9,162,529 B. All payload
changed from 87,238,292 B to 80,920,726 B.

### Fresh-seed confirmation

The next 186 follow-up matches used seeds 18521–18523 with no further
game tuning. Of 4,464 presses, 185 were missing. Of these, 56 fell in
the blackout and 129 near non-play phases. There were no duplicates,
serial divergences, missing first motions or settled score disputes.
The 36 drop, return and authority replacement tests passed. A rerun
with additional diagnostics reproduced every non-CPU result.

The inclusive 3v3 timing gap **exceeded one tick** in every group.
The referee closes its rollback window at a committed goal or cinematic
transition. For diagnosis, we split the 4,279 observed presses into
429 with a non-play step from one tick before to ten ticks after the
intended boundary, and 3,850 outside that interval. The partition uses
the same overlap test as the missing-press count. No phase was excluded
from the main timing column. These are p95 tick gaps for surviving presses.

| Mode          | 1v1 all | 3v3 all | 3v3 outside phase window | 3v3 near phase change or pause |
| ------------- | ------: | ------: | -----------------------: | -----------------------------: |
| Direct        |       0 |       5 |                        1 |                              7 |
| Private       |       0 |       5 |                        1 |                              8 |
| Slow uplink   |       0 |       6 |                        1 |                              9 |
| Slow downlink |       0 |       3 |                        1 |                              5 |
| Outage        |       0 |       6 |                        1 |                              9 |
| Long          |       1 |      10 |                        2 |                             10 |

The broad one-tick target remains open. Phase overlap does not establish
whether the action was legal or would have changed play. Reopening
committed goals to improve a timing statistic would risk inconsistent
outcomes. Reproduce with `--seed=18521 --runs=3 --variant=candidate` on
the game harness described in NETPLAY.md.

## CPU and checkpoints

The standalone browser test changes every remote input eight ticks late,
replaying the real rules with all eight bodies. It includes decoder,
restore, replay, checkpoint and effect costs. It excludes rendering,
network and device input. Each cell is a median of three Chromium 156
Linux x64 run percentiles. The normal six-strategy study warms up with
256 corrections then measures 640 per case. The separate four-strategy
checkpoint comparison uses 128 and 384. Each 4× run uses 64 and 128.
Compare strategies within one study. Scheduling and warmup differences
make cross-study rankings unreliable.

| Study                 | Regular spacing | Extra checkpoint | 1v1 p95 ms | 3v3 p95 ms | 4× 1v1 p95 ms | 4× 3v3 p95 ms |
| --------------------- | --------------: | ---------------- | ---------: | ---------: | ------------: | ------------: |
| MATCH1 strategy       |               4 | No               |      1.090 |      0.720 |         6.165 |         8.375 |
| Checkpoint comparison |               4 | No               |      1.480 |      1.520 |         7.990 |         5.415 |
| Checkpoint comparison |               4 | One-use          |      1.170 |      1.460 |         5.850 |         4.560 |
| Checkpoint comparison |               8 | One-use          |      1.170 |      1.275 |         5.075 |         3.780 |
| Checkpoint comparison |              16 | One-use          |      1.255 |      1.300 |         5.440 |         4.160 |

The standard runs checked 23,040 normal and 4,608 throttled corrections.
The one-use comparison checked another 9,216 normal and 3,072 throttled
corrections. State and ordered effects agreed throughout. These are
repeated strategy checks. The independent parity test also checked 9,600
steps, 623 events and 3,600 corrections containing 3,309 actual rewinds
against the frozen game.

With a long correction, the experimental referee saves an additional
checkpoint just after the first changed tick. If the next rewind starts
there, it can consume that checkpoint and still fall back to the fixed
ones. Eight-tick spacing performed well under constant corrections but
required 88,117 extra unchanged prefix steps in the varied network suite.
The default fixed four used 62,788. One-use with regular spacing four
used 47,358, saving 24.57% of prefix steps or 4.71% of all repeated
physics steps. All three strategies replayed the same 264,773 changed
steps. They agreed on input and result checks. Extra saves have a cost.
For example, the 4× six-player p99 increased from 7.455 to 10.475 ms with
one-use at four. The option remains off by default. Add `&rolling=1`
to measure it locally.

The shorter field worker on desktop Chromium recorded 2.0 ms in 1v1
and 1.1 ms in 3v3 at p95 over 256 corrections each with no mismatches.
The first result is exactly on the cutoff and fails a strict under-2 ms
test. Its paired local transport probe also completed on both clients.
The physical-phone p95 target remains unverified. The desktop stress
test exceeds 2 ms. A real mobile run needs foreground devices, recorded
chipset and browser, thermal stabilization, main-thread frame timings and
an input-to-display check. The private field worker provides a CPU test
but is insufficient by itself. No device lab was connected to this
workspace.

## Local parent and iframe integration

The subsequent revision ran with the pinned SDK, the real parent bridges,
a local Colyseus room and sandboxed Chromium frames with only scripts
allowed. The runner forced TURN over TCP locally because this environment
cannot provide ordinary cross-network host candidates to those browsers.
The table counts application messages at the room. TURN relay bandwidth
is separate. The field guide includes the commands to repeat each case.

| Players | Route and game mode  | Compact packets | Room sends / deliveries | Guest movement onset |
| ------: | -------------------- | --------------: | ----------------------: | -------------------: |
|       2 | Legacy room          |               0 |               346 / 346 |              7 ticks |
|       2 | Priority via room    |              97 |               270 / 270 |              0 ticks |
|       2 | Priority over WebRTC |              97 |                   0 / 0 |              0 ticks |
|       6 | Legacy room          |               0 |           1,048 / 5,200 |              7 ticks |
|       6 | Priority via room    |             485 |             667 / 1,335 |              0 ticks |
|       6 | Priority over WebRTC |             475 |                   0 / 0 |              0 ticks |

The WebRTC trials had no room gameplay messages. The separate rolling
trials suppressed 7 snapshots for two players and 35 for six players.
Both retained same-update local movement with no room gameplay messages.
Legacy versus priority also changes prediction, so this comparison cannot
isolate the effect of the compact sender. The tests cover configured
fallback and a short interruption of pictures, not an internet outage.

The follow-up standalone 1v1 trial passed its local TURN checks for all
three modes. Its guest p95 dispatch was 34.4 ms for baseline, 1.3 ms for
priority and 0.2 ms with rolling. These are single, same-machine runs.
No regional comparison has yet exercised the follow-up implementation.
The 31 HOTFOOT test files and build passed. The build still warns about
the VRM dependency importing UniformsLib from the WebGPU Three build.
The previous build logged the same warnings.
