# Multiplayer

Oncyber's realtime services, built on [Colyseus](https://docs.colyseus.io/):
the protocol-v1 crowd lobby, the protocol-v2 shared world over WebTransport,
gallery rooms (`CyberRoom`), voice signaling relay and TURN credentials.
This package is not part of the root pnpm workspace; install it on its own
with Node 22:

```sh
npm ci
npm test
```

## Space rooms on Fly

`Dockerfile` builds the server spaces use: `CyberRoom`/`GameRoom`, voice
signaling, `/getRooms` and `/turnCredentials`. `fly.arena.toml` runs it as one
machine (rooms live in memory). Deploy with
`fly deploy -c fly.arena.toml`, set the secrets listed at the top of that file,
then point the frontend at it with `NEXT_PUBLIC_ARENA_URL`. Without that
variable the frontend uses `arena.oncyber.io` (the GCP VM in `infra/`). The
voice relay is Cloudflare TURN when `CLOUDFLARE_TURN_KEY_ID` and
`CLOUDFLARE_TURN_API_TOKEN` are set (the server mints short-lived per-visitor
credentials through Cloudflare's API; the token never reaches browsers),
otherwise coturn with `TURN_SECRET` + `TURN_HOST`. The lobby world server
serves the same `/turnCredentials`.

Matches go from player to player where they may, and the arena decides
([docs/games/direct.md](../docs/games/direct.md)). `GAME_DIRECT=0` puts every
match back on the room, with nothing else to deploy. `GAME_DIRECT_STRANGERS`
is the route for tables in public rooms: `relay` (the default, TURN only),
`direct` or `off`.

`src/metrics.ts` writes a `[metrics]` line a minute: load, players and their
peak, and the match bytes the rooms relayed. The same numbers are at
`/cyber-h/metrics`, behind the monitor's password (`MONITOR_PASSWORD`; without
one the address answers 404). The lobby world logs the same line and adds it
to `/lobby/metrics` on its machine-only admin port. `RELEASE_TAG` names the
build when `FLY_IMAGE_REF` does not. See
[docs/games/telemetry.md](../docs/games/telemetry.md).

### [Account session key rotation](../docs/session-rotation.md)

Keep `SECRET_JWT_KEY` for existing sessions. To rotate, deploy the verifier
first and set the same `SESSION_JWT_KEY` and `SESSION_JWT_ROTATE_AT` on the
arena, Cloud Functions and host before cutover. Use a distinct random key of at least 32 bytes
and a UTC timestamp in `YYYY-MM-DDTHH:mm:ssZ` format. Both keys verify during
staging. Old sessions expire at their original deadline or 90 days after
cutover, whichever comes first. Keep the new key and timestamp after retirement.
Before removing `SECRET_JWT_KEY`, check any other uses, including the fallback
for `WORLD_ACCESS_SECRET` on password-protected worlds.

### One avatar per account per world

The arena keeps one live visit per verified account and exact world label
across rooms in its single process. Private party labels are distinct.
Only the arena can establish ownership from the signed session. A display
name, public player field or avatar URL conveys no ownership.

A new game visit replaces the previous socket with code 4001. Automatic
retries set `reconnect: true` and yield if another visit owns the avatar.
The page also coordinates tabs while a connection is pending. Older arenas
use the verified join token to replace a duplicate in the same room. Deploy
the updated arena for cross-room ownership and protection against stale
retries from another device. Scaling to several processes requires a shared
ownership store with atomic replacement.

### Party rooms and server physics

A `CyberRoom` whose label is a party's (`isPartyRoom` in
`src/rooms/cyber/match/limits.ts`) also keeps a roster of at most 32 members
(and admits no more clients than that) and relays the game's match channel
(`src/rooms/cyber/events/MatchChannelHandler.ts`). If the party's host sends
a scene, the room steps that physics world itself at 60 Hz
(`src/physics/serverPhysics.ts`, over the same `world.ts` as
`games/kits/physics`). One process serves every room on a small CPU, so
`ARENA_PHYSICS_MAX_WORLDS` caps the worlds stepping at once (default 3; `0`
turns server physics off) and a host past the cap is refused with a reason.
A host may set or stop a scene about once every two seconds, and a world
whose steps keep taking over 8 ms is stopped and the room told why. The
arena's WebSocket takes messages of at most 2 MiB.

### Private game room proofs

Game commerce is optional. Configure the same dedicated `GAME_ROOM_PROOF_SECRET`
on the arena and host API only for an approved test deployment. Use at least 32
random bytes, distinct from both session keys. Leave it unset to keep ordinary
rooms unchanged. Both sides must use the same test tenant. Rotate the key on
both sides together and retire existing sessions when changing environments.

A verified, unexpired Oncyber session at join binds a visit to an account in
the room's private map. Guests keep playing. When enabled, the game room's
public player fields contain a session ID and a blank wallet ID. Sign-in and
account changes require a new visit. The host sends `game-social` with
`{op:"pair", request, target}` where `target` is the other player's current
room session ID. Only the requester receives the opaque reply. A proof lasts
at most 15 seconds and attests co-presence at issuance. Obtain a fresh one
on confirmation. The host API checks the game, room, both visits, accounts and
confirmation terms, then consumes the proof ID inside the ledger transaction.

The optional `targets-v1` example accepts `start`, one `shoot` per server
target, and `finish` or `cancel` on the same private channel. The room scores
integer coordinates on a 1000 by 1000 board. It issues one outcome for four
or more hits across five attempts within 15 seconds. Only the commerce API
can claim that round ID once against a funded test pool. This example has
no stakes. A scripted client can aim accurately, so never use it to pay out
money. Ordinary match reports and player-run physics cannot authorize rewards.

## Shared world with WebTransport (protocol v2)

The new shared-world service uses CPU workers over shared authoritative state,
HTTP/3 WebTransport datagrams, reliable controls and WebSocket fallback. It is
a separate entry from the protocol-v1 Colyseus lobby described below.

```sh
npm run build
npm run lobby:world:serve
npm run test:lobby-world
npm run test:lobby-wire
```

Defaults: HTTP 2575, worker WebSockets starting at 2576, HTTP/3 UDP 2590, loopback
bind and up to eight workers. Use Node 22. Configure the frontend endpoint with
`protocol:2`. See [architecture, local setup and measured limits](../docs/lobby-world-v2.md).
The 10,000-slot admission ceiling is not a production capacity guarantee.

## Dedicated crowd lobby (protocol v1)

The lightweight landing-page lobby uses a separate `crowd-lobby` room. It never
sets a Colyseus all-player Schema and does not import the gallery engine,
Firebase, or moderator APIs. `CyberRoom` and its wire protocol are unchanged.

From this directory, with Node 22:

```sh
npm run lobby:dev
npm run test:lobby
npm run lobby:load -- --clients=256 --scenario=dense --seconds=10
```

The development entry binds **127.0.0.1:2568 only**; `LOBBY_DEV_PORT` can select
another local port. Its `/lobby-metrics` and `POST /lobby-metrics/reset` endpoints
are for local profiling, and `/join` deliberately bypasses the production IP
limit because hundreds of harness clients share loopback. The harness refuses
non-loopback endpoints. Run it against a separate process/port when inspecting
the browser lobby; do not aim synthetic clients at a public arena.

`npm run build && npm run lobby:serve` starts the dedicated production entry.
Use that entry behind a WebSocket-capable reverse proxy for the lobby: it has a
32 KiB incoming WebSocket payload limit. Registering the room on the existing
arena also works, but the arena's shared legacy transport retains its existing
payload settings. No infrastructure or regional deployments are created by
these changes. The local entry is not a production service.

### Capacity, regions, and overflow

-   `LOBBY_MAX_CLIENTS`: room capacity, default 512, accepted range 2–2048. This is
    an admission cap, **not a promise of measured realtime capacity**. Size it from
    measurements on the intended hardware, network, and population distribution.
-   `LOBBY_LABEL`: server-controlled namespace, default `oncyber-lobby-v1`. `/join`
    normalizes it; direct room creation rejects arbitrary labels.
-   `LOBBY_REGIONS`: comma-separated allowed region IDs, default `local`. A
    deployment should normally advertise one real region. The first is returned
    by `/lobby/health`. These values partition matchmaking; they do not move the
    process or create servers around the world.
-   `LOBBY_PROFILE_TICKS=1`: retain up to 2,400 per-tick stage timing samples. Enabled
    in the local dev entry. Production exposes no dev metrics endpoint.

`/join` with `lobbyProtocol:1` uses Colyseus `joinOrCreate` filtered by the
configured namespace and region, bypassing the legacy global mutex. Colyseus
locks full rooms using reserved seats, then creates another shard; the join
route retries a reservation race at most twice. People in different shards do
not see/chat/voice with each other. This implementation uses `LocalPresence`;
multi-process operation needs an appropriate shared presence/driver deployment.
Configure edge limits for HTTP matchmaking as well as `/join`. A client-chosen
`userId` is profile metadata, not proof of account authentication.

### Replication and authority

The server ticks at 20 Hz. Each client retains at most 128 spatial neighbors.
The 8m-cell index samples at most 384 candidates plus the previous 128 members;
dense hotspots therefore use **approximate nearest selection**, not a scan or
sort of everyone in the room. Enter/exit radii are 48m/52m with a 2m retained
member preference. AOI work is spread over four ticks. Metadata enters, profile
updates, and leaves are sent separately from motion.

The first 32 visible peers receive changed poses up to 20 Hz, the next 32 at
10 Hz, and the remaining 64 at 5 Hz. Stable per-client phases spread work across
ticks. Every visible stationary pose is confirmed at least every 500ms; omission
from a delta packet does not mean stopped. Position tuples use integer
centimetres and milliradian yaw. Identical quantized pose tuples are encoded
once and reused across viewers; tests compare complete packets byte-for-byte
with Colyseus's standard encoder.

The client predicts its own free movement. The server assigns the initial spawn
and acknowledges each accepted monotonic sequence with its authoritative pose.
Horizontal displacement uses a 6.5m/s leaky distance budget with at most 1.5m
burst credit; elapsed refill is capped at 250ms. Vertical motion is bounded to
0–3m at 10m/s with 1.5m burst credit, x/z to ±200m. Ground contact is derived
from height. Invalid numbers, old sequences, and emote indices outside -1…127
are rejected. This limits pose-based movement abuse and supports correction;
it is **not deterministic input-authoritative physics or an anti-cheat system**.

Proximity voice is a mutual graph with at most eight peers per client within
12m. Signaling is rejected outside that graph. Chat is capped to mutual nearby
AOI members within 32m and accepts only normal text messages. There is no
all-to-all voice broadcast. Voice mesh fanout is bounded, but media still uses
the existing WebRTC/STUN/TURN path; capacity measurements do not simulate audio.

Move/chat/profile/signaling/request token buckets bound per-client rates.
Snapshots pause above 256 KiB of socket backlog; metadata revisions stay pending.
RTC control packets queue in order, capped at 16 packets/64 KiB for 5 seconds.
Overflow/expiry disconnects the slow client rather than silently losing an
initial offer or answer. A backlog above 1 MiB or sustained for 5 seconds also
disconnects. Slow-client recovery, queue expiry, sharding, movement validation,
dense AOI limits, and mutual voice admission are tested.

### Protocol v1

1. `POST /join` with `{lobbyProtocol:1,userId,username,avatar,VRM,region?}` returns
   `{success:true,lobbyProtocol:1,region,reservation}`. Consume the Colyseus seat.
2. Bind message handlers, then send `lobby-ready`. `lobby-welcome` provides
   `sessionId`, `roomId`, `region`, `position:[x,y,z,yaw]`, `tickRate:20`,
   `aoiLimit:128`, `voiceLimit:8`, `snapshotRates`, and `snapshotBands`.
3. `lobby-roster` is `{enter:[profile],leave:[sessionId],population}`; `enter`
   also upserts profile changes. It excludes self. Profiles contain sessionId,
   userId, username, avatar, VRM, and scale.
4. `lobby-snapshot` is `{tick,serverTime,poses:[[sessionId,xCM,yCM,zCM,yawMrad,emote,floor01]]}`.
   Send `lobby-move` as `[seq,x,y,z,yaw,emote,floorBoolean]`; `lobby-ack` is
   `{seq,serverTime,position:[x,y,z,yaw],animation,floor,corrected}`.
5. `lobby-ping` `{id,clientTime}` yields `lobby-pong` with `serverTime`.
   `lobby-profile` upserts username/avatar/VRM/scale.
6. `rtc-ready` starts eligibility; `{enabled:false}` ends it. `lobby-voice`
   replaces the authoritative `{peers:[sessionId]}` set; compatible `rtc-join`
   and `rtc-leave` events accompany changes. `rtc-signal` takes `{to,payload}`
   and is delivered as `{from,payload}`. `chat-channel` uses the existing
   `{from,server_ts,data}` envelope around `{type:"MESSAGE",text,acc_date}`.

The load harness opens actual local WebSockets, moves every client, resets the
measurement histogram after warmup, and reports p50/p95 tick, stage, event-loop,
ack RTT and snapshot gaps, actual MessagePack socket bytes, population, AOI and
voice caps, corrections and disconnects. `--scenario=spread --warmup=10
--jitter=80` exercises changing interest and irregular movement delivery. It
measures a local process pair, not Internet latency, media bandwidth, browser
rendering, or worldwide service capacity.

### Local validation on 2026-10-06

A 10-second measured dense run, after all 512 actual WebSocket clients joined
and a 2-second warmup, observed one room with 512 moving avatars. Every client
requested voice eligibility (media was not generated). The AOI maximum was 128
and both the delivered and server voice maximum was eight, with zero disconnects,
movement corrections, or snapshots skipped because of backpressure. Tick time
p50/p95 was 14.55/25.95ms, local ack RTT p50/p95 was 6.36/23.85ms, and snapshot
packet gap p50/p95 was 50.53/59.17ms. Server outbound MessagePack traffic was
17.02MB/s total; inbound was 0.408MB/s. The p95 event-loop histogram was 27.43ms
using a 10ms resolution. These are short local machine measurements, not
Internet latency, an audio capacity test, a soak test, or a production guarantee.
The admission cap remains configurable.

`npm test` passes 23 tests (including existing legacy chat/RTC tests), and
`npm run build` compiles the dedicated service. The local test servers use 2570
and 2571, so they do not replace the interactive 2568 lobby. The pure selection
benchmark is `node loadtest/crowd-core.cjs --ticks=200 --voice=100`.
