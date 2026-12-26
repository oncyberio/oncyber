# A party on every page

A party is one group on the lobby server. It stays together while its members
walk into a game, on to another one and back home, reload, or lose their
connection for a while. For whoever changes the party's connection, the lobby
server's groups, or adds a page that has to know about the party.

## Where it lives

| Part                          | File                                                     |
| ----------------------------- | -------------------------------------------------------- |
| What a page reads and asks    | `frontend/features/party/partyLine.ts`, `usePartyLine()` |
| The one connection            | `partyStore.ts`                                          |
| Between two pages             | `savedParty.ts` (this tab's `sessionStorage`)            |
| Follows the leader into games | `PartyCompanion.tsx`, in `pages/_app.tsx`                |
| The party itself              | `multiplayer/src/world/groups.ts`                        |
| Messages                      | `multiplayer/protocol/lobby-groups.d.ts`                 |

## How it stays together

A page holds one connection to the lobby. Home and the lobby have theirs
(`useLobbySocial`), which carries the party. Any other page of someone in a
party opens its own, half a second after it starts, and says that it is not in
the lobby, so nobody sees an avatar standing there.

Each connection names the seat the visitor had before (`replaceToken`). The
server then gives them the same place in every party: member, leader, author of
what they wrote. The seat is in memory between two pages of one document. For a
new document the tab writes it down as it is hidden and takes it out as it is
shown, so a copied tab never finds a seat to take.

| After a connection drops | What happens                                                        |
| ------------------------ | ------------------------------------------------------------------- |
| 4 seconds                | The others see them as away                                         |
| 10 seconds               | A trip through the lobby goes on without them                       |
| 30 seconds               | Someone who is here leads the party, and keeps leading it           |
| 5 minutes                | Their place is given up. In a full party, sooner if it is asked for |

After that, or when the lobby server was replaced and remembers nobody, the page
asks to go back in with the party's own link code (`restore`). The first one
there brings the party back under the same code and the others join them, so an
invitation link that was sent stays good.

## Into a game together

1. The leader's page sends `play` with the game. The server makes an id that
   can't be guessed and tells every member.
2. Each page says where the party is going, and goes there after three seconds.
   Stay here is the way out. The leader's page goes at once.
3. All of them open `/games/<id>?join=<play id>`, the party's own room
   (`gamePartyJoin.ts`), and tell the lobby they are in that game.
4. Whoever was away for more than 20 seconds is not taken along. Home offers
   them Join {game} for as long as someone is in it.

Being ready is for the next game only, and is there to be seen: a leader never
has to wait for it. The next game replaces this one. When the last member has
left it, there is none.

## With an older lobby server

The server says `partyPlaySupported` when it knows all of this. Without it,
`usePartyLine().lasting` is false: the party still comes along to other pages,
but a place is kept for only ten seconds, there is no Ready, no change of leader
and no Play together from Home, and a gallery or game is visited together from the lobby as
before.

A site has parties only if the lobby server lists its address in
`LOBBY_WORLD_ORIGINS` (`multiplayer/fly.world.toml`).

## Checks

-   `multiplayer/test/WorldGroups_test.ts`: the server's rules, second by second.
-   `frontend/features/party/partyStore.test.ts`: the pages of two and of four
    people, against the server's own code: into a game, on to another, home,
    after a reload, after the server was replaced.
-   `frontend/features/party/live/partyLive.test.ts`: the same over real sockets.
    It is skipped unless a lobby server runs beside it:

```sh
cd multiplayer
LOBBY_WORLD_TEST_MODE=1 LOBBY_WORLD_PORT=2575 LOBBY_WORLD_ADMIN_PORT=2574 \
    LOBBY_WORLD_WORKERS=2 LOBBY_WORLD_CAPACITY=64 LOBBY_WORLD_SINGLE_PORT=1 \
    npm run lobby:world
# in another terminal
cd frontend
PARTY_LIVE_URL=http://127.0.0.1:2575 npx jest --forceExit features/party/live
```
