# Direct match transport (experimental)

Keep using the SDK match channel. Use `state()` for replaceable samples
and `event()` for actions that must arrive. Pump every frame. State and
events can cross one another, so include a round identifier and tick.
See [prediction and rollback](rollback.md) for a small deterministic game.
Games never create sockets, negotiate sessions, see ICE addresses or hold
room credentials. Turn this off for games that assume cross-channel order.

## Operator setup

-   Run the multiplayer service with `GAME_DIRECT=1` and use a trusted HTTPS
    and WSS deployment. The old service never advertises this capability.
-   Name the games in `NEXT_PUBLIC_GAME_DIRECT_GAMES`, by id and separated
    by commas. Try a game with it before adding it: its state and events can
    then cross. Every other game keeps the room.
-   Build the page with `NEXT_PUBLIC_GAME_DIRECT=direct` for links straight
    from one player to another, with no relay. Players who cannot reach each
    other so play through the room. **Other players in the match can learn
    your IP address**, as in voice chat, which tries the direct way first too.
    Say so in the privacy page.
-   Or build it with `NEXT_PUBLIC_GAME_DIRECT=relay` to restrict the channels
    to TURN, which hides addresses from other players. Configure the existing
    `/turnCredentials` provider. Missing credentials leave gameplay on the
    room. Neither covers voice.
-   Leave any of the three unset for the original transport. Reload
    clients and recycle rooms to end established channels. No storage schema
    changes. No signing secrets to distribute to clients.

## Routing and trust

The room remains authoritative for membership, host changes and tables.
Up to eight active player seats form a mesh, with one connection per pair.
Each seated activity has an independent mesh, even in a large public park.
A visitor can watch many activities and be seated at one. A spectator or
an unavailable link keeps broadcasts on the existing room fanout. Targeted
packets can still travel directly. Public poses, displays, voice, payments,
chat, table lifecycle events and server physics retain their existing routes.
Keep critical table events on the room while connected so end() cannot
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
`time()` sends nothing. Without `GAME_DIRECT=1` it stays null.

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
