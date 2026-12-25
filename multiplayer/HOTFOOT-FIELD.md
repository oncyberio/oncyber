# HOTFOOT multiplayer validation

The current experiment meets the eight-tick CPU budget in desktop Chromium. The physical-phone and two-network gates remain open. Keep phase timing opt-in for unranked play. No deployment, publication or external rental was performed.

## Eight-tick rollback

Headless Chromium 156 on Linux x64, 60 Hz game rules, all eight bodies and both keepers. Every guest supplies a changed input eight ticks late. Timing includes decoding, history checks, restore, replay, replacement saves and effect collection. It excludes validation, graphics, device polling and network transit. Each normal run warms up for 256 corrections per configuration then times 640. The throttled trials use 64 warmups and 128 timed samples. All figures are medians of three run percentiles, in milliseconds.

| Configuration                        | Players |   p50 |   p95 |    p99 |
| ------------------------------------ | ------- | ----: | ----: | -----: |
| Prior production strategy at 61f9478 | 2       | 0.750 | 1.735 |  2.465 |
| Revised production strategy          | 2       | 0.450 | 1.140 |  1.855 |
| Prior production strategy at 61f9478 | 6       | 0.570 | 1.240 |  2.280 |
| Revised production strategy          | 6       | 0.355 | 0.705 |  1.520 |
| Revised, 4× CPU slowdown             | 2       | 2.635 | 5.385 |  7.965 |
| Revised, 4× CPU slowdown             | 6       | 2.255 | 8.595 | 12.785 |

The normal p95 decreased 34% and 43% relative to the earlier study on this workspace. Run-to-run scheduling varies. The final single-run p95 ranges were 1.085–1.160 ms for 1v1 and 0.655–0.780 ms for 3v3. Three 4× runs ranged from 5.105 to 7.090 ms and 7.970 to 8.855 ms. The earlier six-human slowdown observation was 8.230 ms in a single run. The newer stress data do not show a clear six-player improvement. CPU throttling cannot predict a specific phone.

All 23,040 normal and 4,608 throttled **strategy checks** matched state and ordered effects. They cover six strategies on shared inputs, including structured cloning. They are not independent matches. The production strategy keeps full-precision checkpoints every four ticks. At normal speed its median p50 for a standalone advance was 0.050 / 0.035 ms. Input prediction, drawing and browser rendering have separate costs.

The changes specialize record copies, reduce controller work and skip unreachable loose-ball predictions, idle steering work and keeper paths beyond the decision horizon. Prior rules were separately replayed on 9,600 steps, 623 events and 3,600 correction checks including 3,309 rewinds with zero mismatches. No result establishes deterministic bit parity across different engines.

### Shorter worker measurements

The standalone phone kit was exercised on the same desktop with a narrow viewport. It uses a fresh worker with 128 warmup and 256 measured corrections for each of two strategies. Three desktop 1v1 p95 measurements were 2.00, 2.10 and 2.40 ms. All missed the strict target. The corresponding 3v3 measurements were 1.30, 1.20 and 1.80 ms. There were no state or event errors. Worker timings vary with browser startup, scheduling and sample count. They are recorded separately from the longer six-strategy study. Neither run establishes phone performance.

## Asymmetric paths

The cadence harness runs 1v1 and 3v3 with independent 60, 90 and 120 Hz display schedules and a 60 Hz simulation. Both arms predict. Each pair uses the same seeded network draws, 80 ms RTT, ±5 ms uniform leg jitter and 2% state loss. One simultaneous held movement begins about six seconds into a match. The raw gap is the absolute difference between host and guest first movement-input ticks in final replayed referee history.

| Guest up / down | Prior raw p95 | New raw p95 | New p95 adjusted for local simulation boundaries |
| --------------- | ------------: | ----------: | -----------------------------------------------: |
| 70 / 10 ms      |       3 ticks |      1 tick |                                           1 tick |
| 10 / 70 ms      |       2 ticks |      1 tick |                                          0 ticks |

Both sizes gave these results at synchronized epochs. There were 135 paired matches per size and path, 135 guest observations for 1v1 and 675 for 3v3. Guests sharing a host are correlated. Boundary adjustment subtracts the rounded difference in first local sample boundaries before taking the absolute value. The raw and callback-adjusted p95s both remained one tick in each direction. The separate 60 Hz frame-aligned harness also records local onset, processing and confirmation. At 70 ms up, the representative active 1v1 measured first visible movement on the same update, seven ticks p95 until host processing and nine until confirmation.

Clock sensitivity matters. At ±5 ms offset, 45 pairs per path and size still gave one tick raw p95. At ±25 ms the worst p95 was three ticks. At 500 ms the hint fell back to the two-way estimate. Unknown clock error and path asymmetry cannot be separated from RTT alone. The advisory timestamp is bounded and cannot submit scores or choose arbitrary history. It can bias timing by up to two ticks. Do not use the experiment to verify rewards.

Reproduce with the commands in HOTFOOT's NETPLAY.md. Use `?prediction=1&phaseClock=1` on the endpoints of a private match. Older clients can still use the v1 prefix. Remove the phase flag to restore midpoint timing, or disable both flags to restore the legacy game path. The parent remains responsible for WebRTC.

## WebRTC and whole-game runs

All trials ran on one Linux host. Native WebRTC selected host-to-host UDP in both directions at the beginning and end of three new 15-second trials. All 2,520 state packets and 180 reliable events were sent, delivered and echoed. Per-direction state RTT p95 ranged from 1.14 to 2.00 ms and p99 from 2.44 to 5.74 ms. Earlier loaded runs skipped some sender slots, which the kit counts separately from post-send loss. The native checks use codec fixtures and real SCTP/DTLS, without a room or relay.

Managed Chromium could not gather a usable direct host pair. Two Chromium peers used a private local TURN-over-TCP fixture. Two recorded two-way probes each delivered 840/840 state packets and 60/60 events. Input RTT p95 was 3.60 and 3.90 ms in the first run and 6.30 and 5.50 ms in the packaged build. Snapshot p95 was 3.80 and 2.90 ms, then 4.80 and 4.10 ms. Each side both sends and echoes. This is a diagnostic load, so these numbers cannot predict one-way gameplay latency.

Six 390-step browser trials ran the actual HOTFOOT controller and rules in sandboxed iframes connected through the parent, local Colyseus and pinned SDK. One run per row. A zero onset means displacement on the first input update. Wire counters and delivery counts cover different layers.

| Players | Route                     | Guest onset in ticks | Room gameplay deliveries | Room JSON bytes | RTC transport bytes sent |
| ------- | ------------------------- | -------------------: | -----------------------: | --------------: | -----------------------: |
| 2       | Legacy room               |                    7 |                      346 |         102,247 |                        0 |
| 2       | Predicted room            |                    0 |                      276 |         102,871 |                        0 |
| 2       | Predicted WebRTC via TURN |                    0 |                        0 |               0 |                   98,682 |
| 6       | Legacy room               |                    7 |                    5,195 |         838,205 |                        0 |
| 6       | Predicted room            |                    0 |                    1,370 |         616,561 |                        0 |
| 6       | Predicted WebRTC via TURN |                    0 |                        0 |               0 |                  632,442 |

Prediction accounts for the local response improvement in these trials. TURN still carries and bills the bytes. Zero room messages cannot be described as zero centralized traffic on a relay. Neither the native trial nor the relay trial provides cross-region evidence.

### Failure and recovery

An initial 3v3 run overlapped CPU-intensive validation. It fell back to 300 room sends and 720 deliveries. Three guests first moved 39 ticks after the press. The worst correction reached 2.595 game units. The recorded trace failed the no-room-traffic assertion. The exact failure was not isolated to one cause.

A separate regression reproduced local input freezing during short snapshot gaps. We kept an established preview alive for up to 15 samples while leaving the nine-tick rollback window and stale-ball restrictions intact. Repeat browser tests deliberately withheld snapshots over steps 337 through 354, including the press at 350. They suppressed seven and 35 deliveries in 1v1 and 3v3 respectively. All local players responded on the first update with zero room sends. The largest guest corrections were 0.254 and 0.268 game units, up from 0.058 without the outage. A short burst is different from prolonged CPU saturation.

Repeating the burst while the CPU was busy showed that 15 samples were too short. The guest in the loaded 1v1 took seven ticks to respond despite the referee crediting the movement on time. That run failed the onset assertion and ended before 3v3. The revised preview permits at most 24 samples, or 400 ms, and advances one local step per draw during the extra interval. It cannot restart from a stale picture, move the displayed ball during the extension, change confirmed history or affect takeover.

The next loaded run measured same-update movement in both sizes even though each guest's last picture was 13 steps old at the press. The 3v3 trace still failed the zero-room assertion. Availability reached a low of 29 of 30 directed peer paths, the largest sampled peer RTT estimate was 68.45 ms and 23 sends crossed the room. The 1v1 used zero. This is a genuine capacity risk under contention. Load came from running the game test suite concurrently and was not identical across runs. Do not extrapolate the clean-room result to backgrounded or overloaded devices.

A final isolated rerun after the 24-sample change passed all six ordinary and two interrupted browser trials. Both interrupted runs again dropped seven and 35 snapshots respectively. All eight clients in those runs registered movement in the first update with a maximum observed guest correction of 0.058 units. The table above uses the final six ordinary runs. Earlier and later traces are retained separately. These cases do not settle performance during sustained stalls or long disconnects.

## Reproduction and next validation

See `multiplayer/scripts/field/README.md` for the standalone worker, privacy controls, browser checks and native UDP runner. HOTFOOT's `NETPLAY.md` covers the cadence test and replay verification. `multiplayer/OPTIMIZER.md` covers Chromium sampling. Set `LAB_MODE=rollback` for these measurements. Use 640 iterations and 256 warmup with three runs, then 128 iterations and 64 warmup with three runs at 4× slowdown.

The handoff preserves the loaded failures, successful retests and per-direction statistics. Measurements are deliberately segregated by transport. The narrow viewport exercises browser layout on desktop hardware. The build passed with pre-existing Three.js VRM uniform export warnings. The full game suite passed, as did the five probe and six server tests. The browser page used the private signaling service, manual exchange via `#manual`, and the two WebRTC channels. The managed browser blocks direct file navigation, so opening the downloadable HTML from a phone's file viewer remains unverified.

Before a rollout, collect foreground and warm-device results on actual Android and iOS hardware and real networks. Record device, browser, whether ICE selected a relay, per-direction RTT and delivery, skipped slots and at least three repeated CPU runs. Verify sustained rendering, correction tails, handoffs, clock skew and recovery separately. The app does not authenticate self-reported benchmark results.
