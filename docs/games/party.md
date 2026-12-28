# Parties: people coming and going, and playing each other

For coding agents building or changing a game. The page side and the
lifecycle are in [../games.md](../games.md); this is what a game does about
the other people in its party.

## The short version

People travel in groups of one to eight. The page puts a party in a room of
its own and tells the game who is there in one message, the trip:
`continuity.trip` in `enter()`, then `party(trip)` when it changes. On oo.gg
a party can be any size: up to eight of its people play, and whoever comes
after them is an extra, who watches or plays solo.

```js
import { createPartyLink } from "@oncyber/game-runtime/partyLink";

const link = createPartyLink();
link.on("arrived", ({ member, late }) => {});
link.on("dropped", ({ member }) => {}); // their seat is held 20 seconds
link.on("host", ({ self }) => {}); // one member simulates; it can change
```

-   `link.roster` lists members with a stable `id`; key scores and seats by
    it. Members play each other over the match channel through the link.
-   Don't open your own sockets or WebRTC. The slower `net` relay (about
    five packets a second) is for turn state only.
-   The match channel and `net` exist only in a party's room. Visitors who
    are not one party (everyone at a shared experience's link) share only
    their poses (`page.pose`, and the `peers` the page sends), until they
    sit at a matchmaking table together (`docs/games/matchmaking.md`),
    which works in any game room and for one part of a game.
-   A published game has no lobby card yet, so visitors reach it by its
    link (and from the homepage, if Oncyber's staff pick it). Someone who
    opens the link plays alone, unless the game is one shared place
    (`"format": "world"` with `party.shared`, `docs/games/experience.md`), where everyone at the link is in one room.
-   Decide and write down what a late, dropped and extra player gets.
-   A game that is one shared place for everyone declares `"shared"` with a
    sentence saying why.
-   There is no helper yet for handing a running match to a new host or for
    late joins. `docs/games/rounds.md` has both, in a `src/match.js` to copy
    into your game.
-   On oo.gg the party can stay open in a small window over other apps, with
    your game's live picture in it. You write nothing
    ([below](#the-picture-in-the-partys-window)).

## The rule

A game states, in `game.json`, what it offers a party of **1, 2, 3, 4 and
5 to 8**, and what **late**, **dropped** and **extra** players get. A bigger
party, where a site allows one, gets what eight get, and the others are extra:
a room holds 32 people, eight of them with a `player` seat. Every size
includes a **solo** option: no member ever waits on another to play.
`pnpm games:check <id>` reads the statement, then holds the game to it.

```json
"party": {
    "sizes": [1, 8],
    "formats": [
        { "id": "singles", "label": "1 v 1", "sizes": [2] },
        { "id": "doubles", "label": "2 v 2", "sizes": [4] },
        { "id": "tournament", "label": "Tournament", "sizes": [3, 4, 5, 6, 7, 8] },
        { "id": "solo", "label": "Solo vs CPU", "sizes": [1, 2, 3, 4, 5, 6, 7, 8] }
    ],
    "solo": "solo",
    "play": "singles",
    "late": "A member who arrives mid-match is offered Watch and Solo vs CPU.",
    "dropped": "The CPU takes their side; the match goes on with the score kept.",
    "extra": "A match seats two. Anyone else can watch or play solo."
}
```

-   `sizes` and `formats` are the contract's declaration
    ([contract.md](contract.md)): the options a party of each size is
    offered are the formats that list that size, in the order written,
    which is the order the game shows them. Every size from 1 to 8 needs
    one. `solo` names the option that needs nobody else; it must be
    offered at every size.
-   `late`, `dropped`, `extra`: one or two plain sentences each. Say what
    the player sees, not how it is built. If something isn't built, say so.
-   `play`: an option two members can start together. The check starts it
    and drops a member mid-match. Leave it out only if no option is played
    between members yet.
-   `matchmaking`: optional, `true` when the game also seats strangers
    together, so someone on their own can find a match
    ([matchmaking.md](matchmaking.md#say-so-in-gamejson)).
-   `shared`: for a game that is one activity for everyone whatever the
    count (an island everyone shares). Say why in a sentence; `formats` then
    offers the same option throughout and the check skips the live part.
    A published experience with `"format": "world"` and `shared` is one
    place for everyone at its link: visitors who came alone are in its
    room together and see each other's avatars, like a party
    ([publishing.md](publishing.md)). Between visitors who are not one
    party only poses travel (`page.pose` and `peers`): the match channel
    and `net` exist only in a party's room.

Decide these before writing the multiplayer code. "What does the third
person see?" has an answer in every game that ships; the only choice is
whether you wrote it down.

## What the page gives a party

A lobby group that travels together lands in a room of its own. A game
you publish has no card in the lobby yet, so today visitors reach it by
its link (and from the homepage, if Oncyber's staff pick it): send your
friends the link. Someone who opens it is alone unless the game is one
shared place (`shared` above), where everyone at the link is in one room. The game
gets one party message, the trip ([contract.md](contract.md)): in `enter()`
(`continuity.trip`) and again through `party(trip)` whenever it changes.
The roster is part of it, not a message of its own.

| In the trip       | What                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| `members`         | Who the lobby said travelled together: a hint, there before anyone has arrived.                |
| `self`, `arrived` | The visitor's id in the party's room and the others there now (room ids).                      |
| `roster`          | Who is in the room, from the server: arrival order, host, seats, who dropped. Null until sent. |

And as `oncyber:game:<kind>` messages:

| Kind          | What                                                                                      |
| ------------- | ----------------------------------------------------------------------------------------- |
| `match`       | A packet from another member on the real-time channel: `{ from, data }`.                  |
| `match-limit` | The page or the server dropped some of this game's packets: `{ dropped }`.                |
| `net`         | The slower relay (about five packets a second). Use it for turn state, never for a rally. |

`tripPlayers(trip, me)` lists the party with the roster's ids once there is
one. For the roster's events and the channel, use `createPartyLink` from
the runtime instead of reading these by hand. It reads the same trip (from
`enter` and `party`) and speaks the contract prefix; pass a game id only
for a build from before the contract:

```js
import { createPartyLink } from "@oncyber/game-runtime/partyLink";
import { assignSeats, matchAuthority } from "@oncyber/game-runtime/roster";
import { buildLineup, partyFormats } from "@oncyber/game-runtime/party";

const link = createPartyLink();
link.on("arrived", ({ member, late }) => late && offerWatch(member));
link.on("dropped", ({ member }) => cpuTakesOver(member.id));
link.on("returned", ({ member }) => giveSeatBack(member.id));
link.on("left", ({ member }) => forget(member.id));
link.on("host", ({ self }) => self && becomeHost());
link.on("offline", () => playOnAlone());
```

### Roster

`link.roster` is `{ self, host, online, members }`; each member is
`{ id, session, name, pfp, avatarUrl, seat, state, order }`, and `with` for
someone who plays on another member's computer (below).

-   **`id` is stable** for the visit, reconnects and page reloads included.
    Key scores, seats and draws by it. `session` is the member's current id
    in the room (what `peers` uses) and changes on a reconnect.
-   **Late**: `arrived` with `late: true` is anyone who came after you.
    The first roster lists who was already there (`late: false`).
-   **Dropped**: a lost connection makes a member `away`. The server holds
    their seat and place in the order for 20 seconds, then they are `left`.
    Coming back in time is `returned`, same `id`. Later than that they
    arrive again with the same `id` at the back of the order. Leaving on
    purpose is `left` at once.
-   **Host**: one member, the earliest arrival still here. When the host
    drops the role moves to the next member and stays there; the old host
    comes back as an ordinary member. Never assume you are still host:
    listen for `host`.
-   **Seats**: the room gives the first eight arrivals a `player` seat;
    later ones are `spectator` and can receive on the match channel but
    not send. A freed seat goes to the earliest spectator (`seat` event).
    For a game that plays fewer at a time, `assignSeats(roster, n)` gives
    `{ players, spectators }` the same way on every screen.
-   **Your own connection**: `offline` / `online`. While offline the game
    keeps its last roster. Do not freeze: play on alone, and sort out who
    has the truth when you are back.

### Two on one computer

A friend with a second controller is a member too, with `with`: the id of
the member whose computer they play on. A visitor who came alone then has a
trip of two, with no room. Only a game with `"local"` in `party` hears of
them. See [controllers.md](controllers.md#two-people-two-controllers).

### Formats and draws

`partyFormats(size)` returns the default menu for a party (1 v 1 for two,
teams or a tournament for four, a round robin for three, a knockout for
five to eight, solo always last). `oneVOne`, `teams`, `roundRobin`,
`knockout` and `buildLineup(format, players, seed)` make the draw. Pass the
party id as the seed and members' roster `id`s as players: every member
then builds the same bracket without sending it.

### The match channel

See [multiplayer.md](multiplayer.md) for request IDs, recovery snapshots
and the distinction between social presence and party play. An event can
be lost on disconnect or overflow. Always include the result in state.

About thirty packets a second per member, to
the other members (or to one, with `to`). The page and the room enforce, per sender:
32 packets a second with a burst of 16, and 1200 characters of JSON a
packet. What exceeds that is dropped and you are told (`match-limit`).

```js
link.channel.state(snapshot); // newest wins: a late snapshot is dropped
link.channel.event({ t: "hit" }); // ordered, subject to the queue and room limits
link.channel.pump(); // once per frame; sends at the channel's pace
link.on("match", ({ from, kind, data }) => { ... });
```

-   Send **state** as whole snapshots, small arrays of rounded numbers, not
    deltas: any one packet may be the only one that arrives this frame.
-   Send **events** for things that happen once (a point, a button press).
-   One member simulates (`matchAuthority(roster, playerIds)`), the others
    send input and draw what they receive. Do not run the simulation on
    two machines and hope they agree.
-   Packets go straight to the other player where they may, else by the
    room. The channel keeps each sender's order either way: an event comes
    before any state sent after it, and the last state always arrives
    ([direct.md](direct.md)). Design for a snapshot arriving late or not at
    all, not out of order.
-   Never trust a packet's contents: clamp numbers, check ids against the
    roster, ignore senders who aren't in your match.

### The picture in the party's window

On oo.gg the party can stay open in a small window over other apps, and that
window shows the running game, so somebody in another tab sees when it is
their turn. You write nothing for it.

-   The page sends `party-mirror` with a message port. `connectPage` answers
    it, and `LiveSession` copies the next frame your game draws each time the
    page asks, at most 640 by 360 pixels and about twelve a second.
-   It never moves the game's clock, and nothing is copied while the window
    is closed. A copy that fails ends the picture, never the round.
-   A game that doesn't run in `LiveSession`, or was built with an SDK before
    0.3.2, has a "Show game" button in that window instead.

### The picture on a TV

On oo.gg a player can put the game on a TV. The picture is the game's own
canvas, so what the game draws in HTML, such as the score, is not in it.
Draw that part for the TV (`oncyber` 0.3.3 or newer):

```js
connectPage({
    drawCastHud(context, width, height) {
        context.font = `700 ${height * 0.05}px sans-serif`;
        context.fillStyle = "white";
        context.textAlign = "center";
        context.fillText(`${mine} : ${theirs}`, width / 2, height * 0.08);
    },
});
```

It is called for each picture the TV asks for, at most 1920 by 1080, and
never touches the game's own screen. Draw only what someone across the room
needs. An error ends this drawing and the picture goes on without it.

## When someone goes mid-match

The game continues. Pick the smallest thing that keeps the others playing
and write it in `party.dropped`:

-   **A player drops**: a CPU takes their side, or their side forfeits the
    point, or the round goes on without them. Not a frozen screen and not
    "waiting for player".
-   **The member running the match drops**: another member takes it over
    from the last state they received. Listen for `dropped` on that
    member (and for silence: no packets for three seconds), not only for
    `host`.
-   **They come back**: the returning member asks; whoever kept the match
    going answers and keeps it. The returner never resumes its own copy.
-   **They reload the page**: same member `id`, a game that remembers
    nothing. Tell them their match is still on and offer their side back
    ("Rejoin your match").
-   **A tab is hidden**: it draws no frames. Treat it as a drop: say so on
    the channel (`channel.flush()` sends waiting events and the newest
    state at once) and ask to rejoin
    when shown. The game's pausing calls `away(true)` and `away(false)`
    for exactly this ([loading-and-pausing.md](loading-and-pausing.md)); the
    match is not suspended meanwhile.

The rounds example does all five in
`docs/games/examples/rounds/src/match.js` (who runs the round, and the
snapshot); `docs/games/examples/rounds/test/match.test.js` plays whole rounds
through an in-memory room and is a template for testing your own. How to add
them to your game: [rounds.md](rounds.md).

## What the check does

`pnpm games:check <id>` runs the party stage after the others
(`scripts/games/party-check.mjs`) and fails the check when:

1. `game.json` has no `party` statement, a size from 1 to 8 has no format,
   a size has no solo option, or 2 and 4 are offered the same thing without
   `shared`.
2. The game, told it arrived with a party of 1, 2, 3, 4 and 6, reports
   options that differ from the statement, or the same options for 2 and 4.
3. With `play` set: two copies of the game pick it and no match starts;
   the match doesn't move; either copy breaks the channel's limits; or,
   after one member drops mid-match (first the guest, then the host), the
   other's match stops moving, or moves on still counting the dropped
   member as playing (they must be in `standIns` or out of `players`).

The game answers the check through the link. The check asks with
`party-probe` and the link answers with `party-report`; both are messages of
the check's own, not the site's page:

```js
link.report(() => ({
    options: [
        { id: "singles", solo: false },
        { id: "solo", solo: true },
    ],
    phase: "menu", // "menu" | "match" | "results"
    match: null, // or { format, players, authority, role, progress, standIns }
}));
link.on("choose", (option) => start(option)); // only ever fires under ?check
```

`progress` is any number that grows only while the match is really being
played (a match's simulation clock works: its own when it runs the match, the
last snapshot's when it doesn't, so a guest that has lost the authority
stops counting). Under `?check` nobody is at the keyboard, so
the game must play the chosen option by itself.

Results land in `check.json` under `party`: the options seen per size, and
for each drop the packets a second each member sent, the largest packet,
and who ran the match afterwards. The packet rate there follows the
headless browser's frame rate (a few frames a second on a software
renderer), not the channel's: a game sends one state per frame up to
thirty a second.

On the development server, open `/games/<id>?party=2` in two windows
with different accounts or as two guests. Using one signed-in account
in both windows moves its avatar to the latest visit.

## Not built yet

-   Datagrams: the channel rides the room's WebSocket. The shared lobby
    world has WebTransport; moving the channel there removes the stall on
    a lost packet. The game-side API would not change.
-   Guest-side prediction: nothing in the SDK moves a guest's own player
    ahead of the authority's snapshot, so it moves about one round trip
    late.
