# How matches travel

Players of a match send each other packets straight from computer to
computer where that is allowed, through a TURN relay where it is not, and
through the room's server when neither works. It is on by default. A game
does nothing for it: it uses the SDK's match channel (`state()` for
replaceable samples, `event()` for actions that must arrive, `pump()` every
frame) and never sees a socket, a session, an address or a credential.

## What the channel promises

State and events may take different ways, so on the wire they can overtake
one another and a state can be lost. The party link and the matchmaker put
that right (`games/runtime/src/match.ts`). From any one sender:

-   Every event arrives once, in order.
-   An event is handed over before any state sent after it. A state that
    arrives first waits for it, up to a second and a half. The page sends an
    event nobody confirmed again by the room, usually within half a second.
-   A state is never handed over after a newer one, nor after an event sent
    later than it. A late one is dropped.
-   The last state arrives. When a sender has said nothing for a quarter of a
    second, its last state goes once more, by the room. Whoever has it is not
    told twice. `flush()`, `leave()` and `end()` send the last state by the
    room at once.

Between two senders there is no order, as before: include a round
identifier and tick. An event can still be lost when a connection ends or a
limit is passed, so always repeat the result in state.

A game that numbers its own samples and wants each the moment it lands says
so: `channel.state(value, to, { loose: true })`. That state waits for
nothing, is dropped only for a newer state, and goes once. `createRollback`
does this. See [prediction and rollback](rollback.md).

## Which games

The runtime says in `hello` that it keeps these promises (`match: 2`). The
page uses links only for such a build. A build from before it (the portable
SDK 0.3.0 among them) stays on the room, where order comes for free, and
needs no change to keep working. Rebuild it on the current runtime to move
it over. A broadcast takes links only
when every other player has one, so one player on an older build keeps the
broadcasts of their match on the room.

An older build that was tried on links can be named in
`NEXT_PUBLIC_GAME_DIRECT_GAMES`; none is named in the code. HOTFOOT was, by
the trials in [direct-results.md](direct-results.md) and
`multiplayer/HOTFOOT-WAN.md`.

## Who learns what

With a direct link **the other player can learn your IP address**, as in
voice chat. So the route follows who chose whom:

| Where                          | Route                                                        |
| ------------------------------ | ------------------------------------------------------------ |
| A party's room and its tables  | Direct, then TURN, then the room                             |
| Tables in a public room        | TURN only, then the room: nobody learns a stranger's address |
| Either, when no way is offered | The room                                                     |

The server decides and sends the route with the roster or table (`rtc: 1,
route: "direct" | "relay"`). A page may choose less than it is told, never
more, and an unknown route reads as `relay`. So does a missing one at a
table (a server from before routes), unless the site is built with
`NEXT_PUBLIC_GAME_DIRECT=direct` and names the game. For
strangers the server also removes every candidate that is not a relay's, and
the address behind it, from what one page sends another. An older or altered
page therefore gets no link instead of a leak. Without TURN credentials on
the server, tables in public rooms are not offered links at all.

## Settings, and the way back

All optional. Each of the first three alone is enough to go back.

| Setting                                                                               | Where          | What it does                                                                                                                                  |
| ------------------------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `GAME_DIRECT=0`                                                                       | Arena          | Everybody plays by the room, with no new page build. Unset or `1`: on. `relay`: TURN only, parties too. A value it does not know turns it off |
| `NEXT_PUBLIC_GAME_DIRECT=off`                                                         | Site, at build | The same for this site. `relay`: TURN only. `direct`: no TURN in a party                                                                      |
| `NEXT_PUBLIC_GAME_DIRECT_EXCEPT=ace,padel`                                            | Site, at build | These games keep to the room                                                                                                                  |
| `GAME_DIRECT_STRANGERS`                                                               | Arena          | For tables in public rooms. Unset or `relay`: TURN only. `direct`: as in a party. `off`: the room                                             |
| `NEXT_PUBLIC_GAME_DIRECT_GAMES=ace`                                                   | Site, at build | More older builds that were tried on links                                                                                                    |
| `CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_API_TOKEN` (or `TURN_SECRET`, `TURN_HOST`) | Arena          | The relay, the same as for voice                                                                                                              |

A room reads the arena's settings when it opens. `fly secrets set` and a
deploy restart the server, so every room reads them again. The page and the
server can be deployed in either order. Watch what it does in
[telemetry.md](../telemetry.md).

## Routing and trust

The room remains authoritative for membership, host changes and tables.
Up to eight active player seats form a mesh, with one connection per pair.
Each seated activity has an independent mesh, even in a large public park.
A visitor can watch many activities and be seated at one. A spectator or
an unavailable link keeps broadcasts on the existing room fanout. Targeted
packets can still travel directly. Public poses, displays, voice, payments,
chat, table lifecycle events and server physics retain their existing routes.
Table events stay on the room while connected so end() cannot
overtake the last move. Use the existing authoritative physics service for
server-stepped scenes.

The server checks both live seats and signs the session pair, scope, SDP,
nonce and time with an ephemeral P-256 key rotated every 15 minutes. The
trusted room supplies the verification key. The parent checks the signature,
both roster entries and a 30 second clock window. This assumes a trusted
signaling service and reasonably synchronized clocks. A guest seat is a
session identity, not evidence of a verified account. DTLS authenticates
the negotiated endpoint. It does not establish honest simulation.

Gameplay never grants rewards. Treat host results as untrusted. Keep paid
outcomes disabled unless a separate authority verifies every input and
rule from an agreed initial state. A state comparison detects divergence,
but cannot prove which peer is right. Refuse disputed awards. Retain a
versioned seed, fixed tick, ordered input record and referee checkpoints
for independent replay when adding a trusted adjudicator.

The page sends bounded binary arrays with compact small integers. Replaceable
state uses unordered delivery with no retransmission. Party events use
ordered reliable delivery with acknowledgments and bounded deduplication.
An event unconfirmed after 300 ms plus two round trips (a second at most) goes
again by the room.
No exactly-once guarantee spans a reconnect. Use idempotent actions.
Reconnections replace the link, even when the seat is unchanged. A complete
healthy mesh can continue for up to 20 seconds during a simultaneous room
outage. An explicit departure, replacement or new roster supersedes it.
A single disconnected player whose peers see an away notice loses the link.

ICE chooses a candidate pair. The page checks buffered bytes, missing
subsecond probes, smoothed round trip time and jitter against a room echo
every ten seconds. The comparison is a heuristic on asymmetric links.
Missing or slow data channels send gameplay back through the room.
TURN is centralized relay traffic. Even fully direct matches still have
room membership, poses, probes and signaling overhead.

## The room's time

`link.time()` gives `{ time, error }`: the party room's clock now and the
most it can be wrong by, in ms, or null while the room has not said. Two
players on an uneven route cannot tell it from two clocks that disagree.
A third clock settles part of that, as far as it can prove.

The game's frame asks the room six times in the first two seconds, then
every ten. The answer was written between the question and its arrival, so
half the round trip bounds the error. `roomClock.ts` keeps what all answers
agree on, widens it for drift, and starts again when they contradict each
other. The computer's own date is never used. A game that never calls
`time()` sends nothing. With `GAME_DIRECT=0` it stays null.

Use it only as a range, never as a fact. A modified client can still
claim any time it likes, so it must not decide prizes.

### Edge clocks (not deployed)

The room is one clock in one place. The way from one player to it and on
to the other is about as long as the direct way, so it can seldom prove
the direct way uneven. A clock near each player can, as far as those
clocks agree. `multiplayer/edge-clock` is a Cloudflare Worker that answers
a number with the time. The page asks it (`edgeClock.ts`) when
`NEXT_PUBLIC_GAME_CLOCK` names it, and the room otherwise. `link.time()`
then says `source: "edge"`. Never compare it with a time from the room.

What it rests on: `WITHIN`, 5 ms, how closely any two of those clocks
agree. That is an assumption. Cloudflare publishes no figure that we found.
`time.cloudflare.com` was about 3 ms from three national and vendor clocks
as seen from one Mac on 25 December 2026, which is close to what that
measurement can tell and says nothing of Workers elsewhere. Measure it
from several regions before turning it on: beyond about 8 ms HOTFOOT
makes even links worse (its NETPLAY.md).

In a simulation of random places and uneven routes, the share of moments
in which the estimate was more than one 60 Hz tick off, with a 5 ms limit
that held:

| Players                         | Two-way estimate | Room's time | Edge clocks |
| ------------------------------- | ---------------: | ----------: | ----------: |
| Across a continent, very uneven |            13.6% |        6.9% |        0.0% |
| Far apart, slightly uneven      |             3.5% |        1.9% |        0.0% |
| Far apart, very uneven          |            48.9% |       40.4% |        0.1% |

"Very uneven": one direction takes up to twice as long as the other.
Reproduce with `node multiplayer/scripts/clock-study.mjs`.

## Game trials

Use `link.channel.state(buttons, refereeId)` for a replaceable input
addressed to the referee. Verify the current referee on every send so a
handoff follows the roster. The state slot coalesces across recipients.

`node scripts/direct-check.cjs`, from `multiplayer/`, plays two players
through the real room server, page and runtime over a stand-in for WebRTC
that loses and delays packets. `npm test` runs it. The labs in
[direct-results.md](direct-results.md) use real WebRTC.

On development pages for the corresponding house games, use
`?prediction=1` for HOTFOOT, `?predictServe=1` for ACE or
`?parallelRaces=1` for Luna Luna. The page forwards these only to eligible
test builds. They select game behavior independently of transport policy.
The game build must include the corresponding game changes.

Read the [measurements and reproduction steps](direct-results.md),
[traffic model](direct-cost.md) and [Tumble replay tests](tumble-bench.md)
before choosing a route or tick rate.

## Field health

See [transport field health](transport-health.md) for the versioned PostHog
measurements, provider cost reconciliation and release comparison workflow.

## Reading

-   [WebRTC data channels, sections 5–6](https://www.rfc-editor.org/rfc/rfc8831.html#section-5)
-   [WebRTC security architecture, section 6](https://www.rfc-editor.org/rfc/rfc8827.html#section-6)
-   [IP handling, section 5](https://www.rfc-editor.org/rfc/rfc8828.html#section-5)
-   [Rollback state save, restore and replay](https://github.com/pond3r/ggpo/blob/master/src/lib/ggpo/sync.cpp#L126-L170)
