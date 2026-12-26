# What it costs and how it runs

Numbers from real visits and from the servers: which way matches travel and
what that carries, voice, downloads, server load, and how the console home
renders. Failures, load times and frame times of games are in
[field-health.md](games/field-health.md).

**What is never in it:** names, account, session, room or party ids, IP
addresses, SDP or ICE candidates, file names, URLs, or anything typed.
Every field is a number, a build tag or a word from a fixed list. Events go
the same way as game health: nothing leaves the browser without an analytics
key, on the dev preview they carry no person, and PostHog attaches in
production what it attaches to every event of the app.

| Event              | `kind`          | Sample                      | Where it is counted                                        |
| ------------------ | --------------- | --------------------------- | ---------------------------------------------------------- |
| `game health`      | `match-traffic` | 1 visit in 5                | `frontend/features/games/health/matchTraffic.ts`           |
| `game health`      | `voice`         | the same visits             | `frontend/features/games/health/gameUsage.ts`              |
| `game health`      | `downloads`     | the same visits             | `games/runtime/src/downloads.ts`, and the page for its own |
| `home performance` | none            | 1 visit in 10               | `features/landing-carousel/console/homePerformance.ts`     |
| a log line         | `[metrics]`     | every server, once a minute | `multiplayer/src/metrics.ts`                               |

A visit is chosen once, so its events are all there or all absent. A local
development server counts every game visit and shows it on `/dev/games`,
which also shows PostHog's when it has a key.

`build` is the first 12 characters of the commit the page was built from.
Game events carry the game's `release` too.

## Matches

One event a minute while match packets move, for half an hour at most.
Each holds that minute only, so add them up.

| Field                                         | Meaning                                                                                                              |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `roomType`                                    | `party` or `table`                                                                                                   |
| `players`                                     | Most playing at once, this visitor included: `2`, `3-4`, `5-8`                                                       |
| `seconds`                                     | Time in which packets moved. A menu does not count                                                                   |
| `directSeconds`, `turnSeconds`, `roomSeconds` | The same seconds by the way this visitor's links took. With three others, one of them linked, a third is `direct`    |
| `directBytes`, `turnBytes`                    | Sent and received over links, as WebRTC counts the chosen candidate pair. A relay at either end makes it `turn`      |
| `roomBytes`                                   | Sent and received through the room: characters of the packets' JSON. MessagePack on the socket is usually a bit less |
| `rttP50Ms`, `rttP95Ms`                        | Player to player and back, from probes over the links, to 5 ms                                                       |
| `roomRttP50Ms`, `roomRttP95Ms`                | To the room and back, asked about every ten seconds while links exist                                                |
| `probes`, `probesLost`                        | Two a second for each link, and those with no answer within about half a second                                      |

**Loss** is `probesLost / probes`. A probe is one unreliable packet there and
one back, so this is the chance that either was lost or came too late. For
one way, with loss alike in both, `1 - sqrt(1 - lost)`. Moments when the page
itself stood still are left out. Through the room there is no loss to
measure: a socket sends again, and it shows as delay.

What this cannot see: UDP and IP headers (28 to 48 bytes a packet, a lot for
small ones) and a relay's own, a link's last five seconds, and which hop a
relay bills. Use the provider's meter for an invoice.

### Bytes per player-hour

Add up all windows, then

```
bytes per player-hour by a route = sum(that route's bytes) / sum(seconds) × 3600
```

Say 40 sampled windows of 60 s, each with 75,000 direct bytes, 25,000 by TURN
and 1,000 by the room. That is 2,400 s, 0.67 player-hours.

| Route  |     Bytes | Per player-hour |
| ------ | --------: | --------------: |
| Direct | 3,000,000 |          4.5 MB |
| TURN   | 1,000,000 |          1.5 MB |
| Room   |    40,000 |         0.06 MB |

Dividing instead by the route's own seconds (`sum(turnSeconds)`) says what an
hour played wholly by TURN would carry. Both ends of a link count its bytes,
so TURN carried about half the TURN sum across all players, once in and once
out. The visits are one in five: multiply totals by five, never the ratios.

In PostHog:

```sql
select properties.build,
    sum(properties.directBytes) / sum(properties.seconds) * 3600 as direct,
    sum(properties.turnBytes) / sum(properties.seconds) * 3600 as turn,
    sum(properties.roomBytes) / sum(properties.seconds) * 3600 as room,
    sum(properties.probesLost) / sum(properties.probes) as lost
from events
where event = 'game health' and properties.kind = 'match-traffic'
group by properties.build
```

## Voice

One event for each minute of live voice in a game's room. `seconds` is time
in which someone was heard or this visitor's microphone was on, `micSeconds`
the microphone alone, and `streamSeconds` seconds times voices received,
which is what voice costs to carry. Looked at every five seconds. Voice in
the lobby and in native spaces is not counted yet, nor is the way it took.

## Downloads

Totals of the browser's resource timings, never a name. `by: "frame"` is the
game's own files, told by its runtime every ten seconds when there is news.
`by: "page"` is what the page fetched for the game: its document, and files
handed over by `releaseAsset`. The two do not overlap.

| Field                     | Meaning                                                                         |
| ------------------------- | ------------------------------------------------------------------------------- |
| `files`                   | How many                                                                        |
| `cached`                  | Out of the browser's own cache: nothing crossed the network                     |
| `unseen`                  | From a host that does not send `Timing-Allow-Origin`, so without sizes          |
| `networkBytes`            | What crossed the network, headers included                                      |
| `bodyBytes`               | Compressed size of every file with a known size, cached or not                  |
| `cdnBytes`, `originBytes` | Of `networkBytes`, what a shared cache answered, and what the site's server did |

The releases route sends `Server-Timing: made;dur=<unix seconds>`, the moment
it wrote a file. A copy over a minute old when it arrives came out of a
shared cache. So a file requested again within that minute counts as the
origin's, a computer whose clock is off by more misplaces its files, and a
browser without `serverTiming` leaves both at zero. Compare the two only with
each other. Games built before this runtime report only the page's part.
Origin traffic to storage behind the site is on the host's own meter.

## Servers

The arena and the lobby world each print `[metrics]` and a JSON object once
a minute (every 15 minutes while empty): `fly logs -a oncyber-arena | grep
metrics`.

| Field                                  | Meaning                                                                                  |
| -------------------------------------- | ---------------------------------------------------------------------------------------- |
| `service`, `release`, `region`         | `arena` or `lobby`; the image's tag on Fly, or `RELEASE_TAG`                             |
| `cpuPercent`                           | Of one core, all threads together. Over 100 is possible on more cores                    |
| `rssMb`, `heapMb`                      | Memory                                                                                   |
| `loopDelayMs`                          | How late the main thread's timers ran, p50 and p99                                       |
| `players`, `rooms`                     | Connections now, not NPCs, and rooms open                                                |
| `peakPlayers`, `peakPlayersSinceStart` | Highest count in the minute and since the start, looked at every 5 s                     |
| `relayed.party`, `relayed.table`       | Since the start: match packets the rooms carried, to how many, and JSON bytes in and out |
| `receivedBytes`, `sentBytes`           | Lobby only, since the start: all traffic of its gateways                                 |

On request: `/cyber-h/metrics` on the arena, with the monitor's password, and
`http://127.0.0.1:2574/lobby/metrics` from the lobby's own machine
(`fly ssh console`), under `server`. Neither is readable without that.

`relayed.*.bytesOut` over the players in matches is the server's own side of
the room route. It should fall as links take over.

## The console home

One event when the visit ends, or after two minutes. A visit that leaves
within three seconds says nothing.

| Field                                         | Meaning                                                                                                                                    |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `device`, `tier`, `graphics`, `reducedMotion` | Kind of device; `low`, `mid`, `high` by threads and memory; `webgpu`, `webgl2` or `none` on offer                                          |
| `viewport`, `shape`, `pixelRatio`             | Window width in steps, `portrait`, `landscape` or `ultrawide`, and the screen's ratio                                                      |
| `wallWidth`, `wallHeight`, `wallScale`        | Pixels the cover's canvas really holds, to 16, and how many for each CSS pixel. Under `pixelRatio` means softer than the screen could show |
| `avatarWidth`, `avatarHeight`, `avatarScale`  | The same for the largest avatar canvas                                                                                                     |
| `canvases`, `canvasMegapixels`                | All of them together                                                                                                                       |
| `idleMedianMs`, `idleP95Ms`                   | Frame gaps over five settled seconds                                                                                                       |
| `coverMedianMs`, `coverP95Ms`                 | The same for a second of the first cover change                                                                                            |
| `fcpMs`, `lcpMs`, `cls`, `inpMs`              | Paint, layout shift and response, as web vitals define them                                                                                |

The frame gaps are the main thread's: they show a page too busy to draw, not
a graphics card that falls behind. Safari reports neither `cls` nor, in most
versions, `lcpMs`, and paint times are null when the visitor came to the home
from another page of the site. `inpMs` only sees responses over 40 ms.
