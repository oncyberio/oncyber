# Multiplayer transport field health

The goal is not just lower egress: get evidence for the next improvement to
how a match feels. This is an observational change. It does not change SDK
APIs, match routing, permissions, physics, or any game's simulation.

## Where to look

-   PostHog [Game health · Dev multiplayer](https://us.posthog.com/project/481549/dashboard/2517513)
    already shows movement timing and frame health.
-   New host-owned `game health` events with `kind = 'transport'` and
    `transportSchema = 1` supply the data for the saved queries in
    [transport-health/quality.sql](transport-health/quality.sql),
    [transport-health/traffic.sql](transport-health/traffic.sql), and
    [transport-health/fallback.sql](transport-health/fallback.sql).
    These are diagnostic definitions, not billing or governed metrics.
-   The multiplayer process emits JSON lines with
    `kind = 'game_transport_server'` and `game_transport_process` to its
    existing service logs. The former aggregates game/channel, region,
    connected client time, accepted ingress messages, outgoing deliveries and
    encoded Colyseus message bytes. The latter is process-wide CPU, event-loop
    utilization and RSS. Retain/export the logs to a metrics store if a longer
    history than the provider's retention is required. The browser path does
    not need a new server-side analytics token.

The only environment with 100% browser sampling is the local developer
server or the designated dev preview with its existing game-health key.
Production uses 10% of visits once the code ships there. Other previews
do not send transport health. Public game branch builds on the designated
dev site (including the isolated Luna park) are included; private version
previews remain excluded. The sample is selected once per visit,
independently of existing frame-health sampling, and survives room
reconnects. Never change policy or enable a P2P route because telemetry
is enabled. No changes to live Fly deployments, TURN policy, SDK defaults
or game releases are needed for browser measurements.

## What each measurement means

A normal window is 30 seconds, up to 20 reported windows per sampled
visit. An async stats poll can postpone a flush by up to one second.
The browser reuses the room heartbeat and match probes, and reads
`RTCPeerConnection.getStats()` at most every ten seconds per tracked link
(32 links maximum). It attempts a final sample when a connection closes.
A missing or closed-browser sample is a coverage gap, not zero network
usage. Long visits and backgrounded browsers can be underrepresented;
do not multiply sample totals into a bill.

| Field or group                                                                                                         | Interpretation                                                                                                                                                                                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `game`, `release`, `gameBuild`, `device`, `roomType`, `directPolicy`                                                   | Separate title release, frontend revision, device class, room type and requested policy. Policy is **not** the selected network route.                                                                                                                                                                        |
| `windowMs`, `roomConnectedMs`, `sampleRate`, `peakPeers`, `peakMatchSeats`                                             | Actual observed window duration, connected time, sampling probability, peak room population (at least two) and peak active party/table seats. Separate public park occupancy from the match mesh.                                                                                                             |
| `roomMatch{Sent,Received}{Bytes,Packets}`, `roomPhysics…`, `roomLegacy…`                                               | UTF-8 JSON envelope measurements at actual room send/receive boundaries, separated by match, physics and legacy game relay; browser sends are not server fanout. Excludes pose patches, signaling, chat, payments and other room traffic.                                                                     |
| `match{Direct,Turn,Unknown}{Sent,Received}Bytes`, `voice…`                                                             | Delta of browser ICE candidate-pair byte counters, classified by observed candidates, with voice separate from game data. Includes some non-game transport overhead; unknown paths are not treated as direct. An observed TURN path does not prove which provider billed it or whether both ends used relays. |
| `dataChannelSentBytes`, `dataChannelSentPackets`                                                                       | Game payload accepted by each outgoing data channel, including each target and any partial sends before a fallback. Not a count of unique delivered actions.                                                                                                                                                  |
| `peerRttP95Ms`, `peerJitterP95Ms`, `roomRttP95Ms`, `probeSamples`, `probeMisses`, `roomProbeSamples`                   | Existing peer and room probes. The five-ms histogram is bounded at 5 seconds; RTT includes scheduling and jitter is the peer's smoothed variation, not IP packet loss. The room echo is available only for participating direct meshes. A room-only visit can have no RTT sample.                             |
| `peerObservedMs`, `peerReadyMs`, `peerSlowMs`, `peerBufferedMs`, `peerUnavailableMs`                                   | Sum of peer-time observations from the existing mesh tick, excluding long unobserved pauses beyond one second per tick. A mesh of seven peers contributes seven times the time of a one-peer mesh.                                                                                                            |
| `peerHostStalls`, `peakPeerBufferedBytes`                                                                              | Delayed peer ticks and largest observed data-channel queue. Both are useful for differentiating a busy browser from transport congestion, but neither proves causality.                                                                                                                                       |
| `fallback_*`, `peerResets`, `localDropped`, `remoteDropped`, `roomDisconnects`, `roomReconnects`, `roomReconnectMaxMs` | Why a packet could not use the mesh, connection resets and rate limits. Spectators and reliable table-event ordering are deliberate room traffic; don't call these regressions. A reconnect is counted when it completes, potentially in a later window.                                                      |
| `poseIntervals`, `poseLateIntervals`, `poseVariationP95Ms`                                                             | Existing server-stamped movement-interval observer. Late means arrival spacing exceeds server spacing by over 150 ms; silence is not loss. Pose variation is also influenced by browser scheduling.                                                                                                           |
| `frameP95Ms`, `frameSamples`                                                                                           | Worst validated game-frame p95 reported in this transport window (existing runtime 20-second reports). Null means no report. Indicates frame pacing, not GPU-only time or input-to-photon latency.                                                                                                            |
| `voicePacketsLost`, `voicePacketsReceived`, `voiceJitterP95Ms`, `voiceConcealedSamples`                                | Audio RTP counters where the browser supplies them. Negative lost counters and resets do not create negative traffic. Neither speech content nor microphones are recorded.                                                                                                                                    |
| `peerStatsSamples`, `voiceStatsSamples`, `peerStatsUnavailable`, `peerStatsUnobserved`, `peerStatsStalled`             | Report coverage, failed stats reads, short/over-limit links and outstanding stats polls at flush time. Zero bytes with no stats must not be interpreted as a working direct route.                                                                                                                            |

Server ingress bytes measure a normalized accepted message, not the raw
websocket payload. Egress bytes are serialized Colyseus message size times
actual targeted recipient send calls, not necessarily delivered bytes.
They omit WebSocket/TLS/IP framing, presence patches, voice signaling and
other traffic. `connectedClientMs` includes spectators and is tracked even
when the game uses no relay; party and table counters can overlap, so
never sum them into unique player-hours. Provider bills (Fly, Cloudflare)
remain the source of truth for **billable** bytes, CPU capacity and cost.
Browser sent and received bytes should not be summed as a global egress
estimate: the same transfer is observed at both ends.

The host emits only bounded scalars. It sends no IP/ICE addresses, SDP,
credentials, room or peer identifiers, game payloads, audio content or
raw input. Preview uses the existing personless ingest path; production
uses the existing app analytics integration. A game iframe cannot generate
a transport event. Server labels are stripped to the game, not a private
party token. Treat public browser reports as sampled, untrusted
observations, not authoritative game state or settlement data.

## Weekly improvement loop

1. Verify schema, environment, game release, browser build and sample
   coverage before comparing anything. Start with the three queries, use a
   28-day view for sparse dev traffic, and compare the same title, device,
   room population and match size. Separate requested policy from actual
   ICE path. Show sample counts and nulls. Do not declare a release better
   with a few correlated windows; a single visit yields multiple windows.
2. Prioritize bad windows, not just mean latency. High peer RTT/jitter or
   missed probes with healthy frames suggest path trouble; high room
   variation or reconnects on otherwise fast frames suggest room/service
   investigation; high queues suggest bandwidth/pacing; high frame p95 or
   delayed peer ticks across paths suggest scheduler/render/simulation load.
   These are investigative signals, not automatic root-cause labels.
   The quality query also counts windows where frame p95 exceeds 33 ms,
   peer RTT p95 exceeds 150 ms, or both, only when both were measured.
   These are initial triage thresholds, not universal SLAs.
3. Compare room, direct and relay **under the same conditions**. Read
   fallback reasons before changing routing. Look at voice separately.
   Compare observed client-hour rates with Fly/Cloudflare provider meters;
   once deployed, aggregate server egress and connected time by game/channel.
4. Pick one fix and a target metric, record the relevant frontend commit
   and game release, then repeat the same real-device/network and
   synthetic tests. Watch p95 and regressions, not just the average.
5. Further SDK work (separate from this PR): add trusted, bounded
   game-reported simulation tick/rollback counts, correction magnitude,
   input-to-visible latency, and match join/ready/time-to-first-opponent
   milestones. A low RTT cannot prove a smooth simulation. Keep new
   measurement versions backward compatible; add optional fields or bump
   the schema when meaning changes.

## Verification

```sh
pnpm -C frontend exec jest --runInBand features/games/health features/games/room features/frame/roomVoice.test.ts utils/voiceChat/WebRTCClient.test.ts
npm --prefix multiplayer run build
cd multiplayer
TS_NODE_FILES=true node node_modules/mocha/bin/mocha --require ts-node/register test/TransportMetrics_test.ts --exit
```

A local real-browser smoke creates an isolated Chrome peer pair, sends a
synthetic data-channel message, and asserts nonzero direct bytes and zero
TURN bytes. It never sends PostHog events or uses a physical microphone:

```sh
# From the repository root, install tools outside the app.
TOOLS=$(mktemp -d)
npm install --prefix "$TOOLS" esbuild@0.25.12 playwright@1.63.0
NODE_PATH="$TOOLS/node_modules" CHROMIUM=/path/to/chrome node frontend/scripts/transport-health-smoke.cjs
```

On dev, open an actual game, connect at least two players (preferably from
different access networks), play for over 35 seconds, reconnect one player,
and check that the transport events appear for the exact frontend commit
and release. Verify both a room-only title and a direct-enabled title.
Confirm missing sample coverage is visible. Do not treat a local Chrome ICE
test or simulated TURN report as a real WAN/mobile performance benchmark.
