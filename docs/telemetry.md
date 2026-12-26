# What it costs and how it runs

Numbers from real visits and from the servers: minutes of voice, downloads,
server load, and how the console home renders. Two neighbours have the rest:
which way matches and voice travel, the bytes of each way per hour, latency
and loss are in [transport-health.md](games/transport-health.md); failures,
load times and frame times of games in
[field-health.md](games/field-health.md).

**What is never in it:** names, account, session, room or party ids, IP
addresses, SDP or ICE candidates, file names, URLs, or anything typed.
Every field is a number, a build tag or a word from a fixed list. Events go
the same way as game health: nothing leaves the browser without an analytics
key, on the dev preview they carry no person, and PostHog attaches in
production what it attaches to every event of the app.

| Event              | `kind`      | Sample                      | Where it is counted                                        |
| ------------------ | ----------- | --------------------------- | ---------------------------------------------------------- |
| `game health`      | `transport` | 1 visit in 10               | [transport-health.md](games/transport-health.md)           |
| `game health`      | `voice`     | 1 visit in 5                | `frontend/features/games/health/gameUsage.ts`              |
| `game health`      | `downloads` | the same visits             | `games/runtime/src/downloads.ts`, and the page for its own |
| `home performance` | none        | 1 visit in 10               | `features/landing-carousel/console/homePerformance.ts`     |
| a log line         | `[metrics]` | every server, once a minute | `multiplayer/src/metrics.ts`                               |

A visit is chosen once, so its events are all there or all absent. A local
development server counts every game visit and shows it on `/dev/games`,
which also shows PostHog's when it has a key.

`build` is the first 12 characters of the commit the page was built from.
Game events carry the game's `release` too.

## Bytes per player-hour

The question behind a bill: what an hour of play sends directly, through TURN
and through the server. `transport` windows have the bytes of each and the
time they cover, and [traffic.sql](games/transport-health/traffic.sql)
divides them, by game, release and build. Rates need no correction for the
sample; totals do. A provider's own meter is the one to compare a bill with.

## Voice

One event for each minute of live voice in a game's room. `seconds` is time
in which someone was heard or this visitor's microphone was on, `micSeconds`
the microphone alone, and `streamSeconds` seconds times voices received,
which is what voice costs to carry. Looked at every five seconds. Voice in
the lobby and in native spaces is not counted yet. The way it took, and its
bytes, are in `transport`.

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

| Field                                  | Meaning                                                               |
| -------------------------------------- | --------------------------------------------------------------------- |
| `service`, `release`, `region`         | `arena` or `lobby`; the image's tag on Fly, or `RELEASE_TAG`          |
| `cpuPercent`                           | Of one core, all threads together. Over 100 is possible on more cores |
| `rssMb`, `heapMb`                      | Memory                                                                |
| `loopDelayMs`                          | How late the main thread's timers ran, p50 and p99                    |
| `players`, `rooms`                     | Connections now, not NPCs, and rooms open                             |
| `peakPlayers`, `peakPlayersSinceStart` | Highest count in the minute and since the start, looked at every 5 s  |
| `receivedBytes`, `sentBytes`           | Lobby only, since the start: all traffic of its gateways              |

On request: `/cyber-h/metrics` on the arena, with the monitor's password, and
`http://127.0.0.1:2574/lobby/metrics` from the lobby's own machine
(`fly ssh console`), under `server`. Neither is readable without that.

What the arena carries for matches, by game, is in its own lines:
`game_transport_server` ([transport-health.md](games/transport-health.md)).
It should fall as links take over.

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
