# Which game to offer, and who is there

How the site orders games for the people in front of it, what a game's
button says, and what it may claim about who is playing. For whoever works
on the home, a results card or the room server. A game's own part is one
line in `game.json` ([matchmaking.md](matchmaking.md#say-so-in-gamejson)).

Everything is in `frontend/features/games/discovery/`. What the home page
makes of it, alone and in a party, is in
[console-home.md](../console-home.md#which-game-and-what-the-button-does).

## Who a game is for

Every game card carries `play` (`gamePlay.ts`):

| Field         | Meaning                                                       | From                                      |
| ------------- | ------------------------------------------------------------- | ----------------------------------------- |
| `min`, `max`  | Smallest and largest party that can come                      | `listing.players` and the party's formats |
| `solo`        | One person can play it with nobody else                       | `listing.players.min` is 1                |
| `matchmaking` | It seats strangers together                                   | `party.matchmaking`                       |
| `formats`     | Party sizes with something of their own (1 v 1, co-op, teams) | `party.formats`, the solo one left out    |

A game published before `party.matchmaking` existed says nothing about
strangers and is offered as it was, with Play. Its owner publishes it again
with the field to get Find match.

## The order

`rankGames(cards, { partySize, activity })` returns the same cards, those
that suit the party first. **Nothing is ever hidden**, and ties keep the
order given, so a curated shelf stays curated.

| Party       | First                                  | Then                 | Then                    | Last                        |
| ----------- | -------------------------------------- | -------------------- | ----------------------- | --------------------------- |
| Alone       | A game where someone waits for a match | Games to play alone  | Games that find a match | Games that need more people |
| Two or more | A format for exactly that many         | Games that don't say |                         | Too small for the party     |

Live counts never move a game by themselves. Only "someone is waiting" does,
and it is held steady: on after two answers in a row, off after three
(`SteadyActivity`). Don't sort by how many are playing.

`partyFit(card, partySize)` says whether it suits them and, if not, why: "Up
to 2 players", "For 2 or 4 players", "Needs 3 players", "Single player".

## The sign

`playWith(play, here)` words how a game can be played, for whoever would play
it now: "Solo or with friends", "With friends", "Room for 3 more"; the
numbers ("1 to 8 players", "2 or 4 players"); the short form for a tile
("1–8", "Solo"); and how many seats to draw. Home draws a row of seats from it
under the title, with a + in each free one
([console-home.md](../console-home.md)). It says nothing about who is there
now: that is the live line's.

## The button

`primaryAction(card, { partySize })` is one of three, word for word:

-   **Find match**: alone, and the game seats strangers. `actionHref` adds
    `?match=1`, and the game's page starts the search once the game shows.
-   **Play together**: a party the game has a format for.
-   **Play**: everything else, with `reason` when the party can't play it as
    they are.

It doesn't follow the live counts: a label that changes under a thumb is
worse than a search that takes a while.

## Who is there

`useGameActivity(enabled)` asks the room server for `GET /games/activity`
about every 15 seconds while the page is in view, and returns counts by game
id, or null while they are unknown:

| Count     | Meaning                                                 |
| --------- | ------------------------------------------------------- |
| `humans`  | People connected to the game, in public or with friends |
| `looking` | People waiting at a public table                        |
| `seats`   | Seats free at those tables                              |
| `playing` | People in a public match                                |
| `waiting` | Someone is looking, held steady (above)                 |

Rules for anything that shows them:

-   **People only.** A game's attendants and CPU players are never counted.
    Two tabs of one account or one browser are one person, and so are two
    people sharing a computer.
-   **Live and capacity are different sentences.** `activityText` is the live
    one ("12 playing now · 2 looking for a match · 3 seats open");
    `capacityText` is what it holds ("Up to 8 players"). `<GameActivity />`
    draws both, only the live one with a dot.
-   **Unknown is silence.** An older server has no such address, a failing
    one goes stale after a minute: show nothing, never "0 playing".

The server (`multiplayer/src/rooms/cyber/match/activity.ts`) answers with
counts and game ids alone: no names, no rooms. A party's room adds to
`humans` and to nothing else, because its tables are not open to strangers.
The counts are taken at most every two seconds, whoever asks.

## After a match

After a match the [result card](results.md) offers up to two other public
games, including releases featured on Home. `recommendedGames` checks the
party size, counting extra players on this device. Joga3000 and Hoop3000
suggest each other if everyone fits. Other games follow the usual ranking,
with shared tags breaking ties and then the order around the shelf.
