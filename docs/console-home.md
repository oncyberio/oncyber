# The console home

What the home page does with the people around it: the party beside your
avatar, the Party page, the order of the games, the main button and the
shortcuts. For whoever changes Home. What a party is to every other page is
in [party.md](party.md); how games are ranked is in
[games/discovery.md](games/discovery.md).

Everything here is in `frontend/features/landing-carousel/console/`, unless a
path says otherwise.

| Part                  | Where                                                                                                                |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- |
| The page              | `Home.tsx`, mounted by `../index.tsx`                                                                                |
| The connection        | `SocialSession.tsx`: the socket to the lobby, and the questions that float over Home                                 |
| People on the floor   | `AvatarStage.tsx` (you, and the size of the stage), `partyStage.ts` (places), `PartyFigures.tsx`, `PartyRenderer.ts` |
| Party page            | `PartySidebar.tsx`, `PartyCards.tsx` (invitations), `usePartyActions.ts` (waiting and errors)                        |
| A friend's link       | `joinLink.ts`, `useJoinLink.ts`, `features/party-ui/partyLinks.ts`, `features/party-ui/copyLink.ts`                  |
| Chat                  | `HomeChat.tsx`, `SocialThreads.ts`                                                                                     |
| Main button and shelf | `homeAction.ts`, `shelfOrder.ts`                                                                                     |
| A game's seats        | `PlayerSeats.tsx`, `features/games/discovery/playWith.ts` (the words and the numbers)                                |
| Shortcuts             | `shortcuts.ts`, `Hint.tsx`, `useController.ts`                                                                       |

## Create a game

Open **Create → Game**. The first view shows your selected avatar on
the original Studio grid with wireframe hills. The perspective camera sits
halfway between eye level and isometric. Answering the genre or player
count keeps the scene empty. Picking Carnival, Garden or Village explicitly
loads that template. Going back to the location question restores the grid.

The title and choices dim with the lights. One avatar crosses the glass,
then the camera pulls back while keeping the hills in sight. The stage and
the 3D view share the projection in `features/world-builder/gridView.ts`.
Check a wide profile such as Clay Pup on a tablet too. Its nose, tail and
shoes should stay visible during the turn. Back during the fade should
restore focus to Game. Reduced motion goes straight to the first question.

`briefMachine.ts` holds the plan and `BriefWorld.tsx` renders it. The guided
brief and the scene editor share `previewAvatar.ts` and the perspective camera
in `features/world-builder/gridCamera.ts`. New drafts use `starter()`. Saved
drafts retain their theme. To check placement, add a tree and undo it. The
avatar should stay visible and the original framing should return.

## When Home connects to the lobby

Until someone wants it, Home only reads the lobby's public head count, for the
number beside the +. `SocialSession` opens the connection when the visitor opens the chat or the Party page, when they come
with a friend's link (`/?party=<code>`), and when they already have a party
from another page (`partyPresent()`). It stays the same socket on the way
into the lobby and back.

Two sources describe the same people, and each has its own use:

-   `usePartyLine()`: who is in the party, invitations, and everything one can
    ask of it. It answers on every page.
-   `social` (`useLobbySocial`): the lobby's list of people, the messages, and
    where each one is.

## The party on the floor

You stand in front on the right. Everyone else stands in a line that goes
back to the left: players on this screen first, then friends in the order in
which they joined. The next free place has a ring with a + on the floor, and
over it a small glass pill, "Invite friends · 12". A newcomer walks in from
the + and it moves on. Once the party is full, at eight, it is gone.

`partyStage()` works out every place from the size of the window alone, so it
is tested without a page (`partyStage.test.ts`: every party up to eight, and
one with three more players on this screen, in seventeen windows). It keeps
these promises:

-   The games, the title and the menus never move or change size for a party.
    The shelf uses 73.8% of the width and the title 56%, whoever is there.
-   Every person and the + has a part of the floor that is theirs alone. None
    overlap, and none lies under the title or the shelf.
-   Alone, you stand exactly where the stylesheet puts you before any script
    runs.

The view moves out in small steps, and further only when a window has no
room. The width of the narrowest place, which is what a finger has to hit:

| People | View | 1440 × 900 | 390 × 844 | 844 × 390 |
| ------ | ---- | ---------- | --------- | --------- |
| 1      | 1.00 | 177 px     | 74 px     | 74 px     |
| 2      | 0.93 | 121 px     | 64 px     | 48 px     |
| 4      | 0.85 | 87 px      | 51 px     | 35 px     |
| 8      | 0.75 | 59 px      | 38 px     | 30 px     |

Eight people need 0.70 at 1440 × 900, and 0.54 at 1024 × 768. The least any of
them gets is 26 px across and 92 px down, on a small phone on its side. The +
is never under 44 px either way.

A name stands over each head, with a check for Ready and a pad for Playing.
Someone whose connection dropped is darker until they are back. A press opens
the Party page at that person.

**The number** on the pill is how many people in the lobby could be invited:
everyone there who isn't in the party, once Home is connected, and before
that the lobby's public count. At zero, and while it isn't known, the pill
says "Invite friends".

**What it costs.** Friends share one canvas, one camera and one frame loop
(`PartyRenderer.ts`), at 24 frames a second while nobody moves, and never
more than 1.8 million pixels. Each of them is a rig of its own, so
`livingFigures()` lets two move on a phone, four on a slow device and ten
elsewhere; when more than four move, they take turns. Everyone else is a still
picture. So is everybody with reduced motion, on a slow or metered connection,
and where the browser has no graphics hardware to draw with.

## The Party page

One left `Sidebar` without a shade, so that a friend who joins is seen
arriving. It has one white button at a time, marked `data-preferred`: that is
where the focus goes first, and where it returns when the control that had it
goes away.

| The visitor                   | Sentence                                | White button                          |
| ----------------------------- | --------------------------------------- | ------------------------------------- |
| Has no party                  | Bring your friends here…                | Invite with a link (starts the party) |
| Leads                         | 2 of 4 ready, then Everyone is ready.   | Copy invite link                      |
| Is a member                   | Sam picks the game.                     | I'm ready, then Ready                 |
| Isn't in the party's game yet | The party is playing {game}.            | Join {game}                           |
| Was invited                   | A card above asks first                 | Join party, on the card               |
| Leads a full party            | The same, and The party is full.        | None                                  |
| Is on a lobby without parties | Parties aren't available here right now | Copy lobby link (`/?lobby=1`)         |

Below: who is in the party (a press shows Message, and Make leader for the
leader), players on this screen, and who else is in the lobby. Only the leader
invites by name; everyone can pass on the link. With `lasting: false`, an
older lobby server, nobody sees ready or leader, and Play together becomes a
trip through the lobby as before (`trip` in `homeAction.ts`).

A direct conversation with someone online also offers Invite. The first
invitation starts a party without changing the recipient or draft. Both
places use `PartyInvitations.tsx` for eligibility, retries and expiry.

Invitations look the same in three places (`PartyCards.tsx`): on top of the
Party page, above the conversation in the chat, and floating under the header
when both are closed. Only one floats at a time. On a controller they are
answered on the Party page, where the first one has the focus.

The lobby server (`multiplayer/src/world/groups.ts`) takes eight people in a
party and eight open invitations for each person. An invitation lapses after
two minutes, when Invited turns back into Invite, and an offered trip after 30
seconds.

## Chat

The bottom-left Oncyber button is always available. Press T, the left stick
or the button to open it. The first visit uses the public lobby population.
Once connected, the stack shows at most two other people in the room. The
remaining count excludes the visitor and those portraits. Alone or waiting
for a count, the symbol stands by itself.

The switcher beside the input opens Chats. Pick Everyone, an existing group
or a direct conversation. When alone, Party opens the sidebar. Before the
first party of the visit, a hint explains the switcher. Invite with a link
starts the party. With someone online, Create party starts one and opens
Party. Manage party opens the existing one. Drafts stay with their recipients.
When closed, the newest preview disappears after five seconds. Direct messages
stay private.

## A friend's link

`/?party=<code>` opens Home, not the lobby. `joinLink.ts` is the state
machine: it waits for the connection, asks first when the visitor would leave
a party that has others in it, joins, says "You're in Friday." for five
seconds, and then takes the code out of the address. After 12 seconds without
an answer from the lobby it tries once and says so if that fails. The lobby
tells nobody about a party before they are in it, so the card can't say whose
link it is.

`/?lobby=1&group=<code>` is the older link and still opens the 3D lobby.

## Which game, and what the button does

The shelf is ordered by `rankGames` for everyone who would play: the party and
the players on this screen. It is made when the page opens and when that
number changes, and once more when the first live counts arrive and nobody has
picked a game yet. Nothing moves under a pointer, and the game on the page
stays on the page.

Under the title, `PlayerSeats` shows the players present and one + to open
Party when another player can join. The label reads "Solo", "Solo or with
friends" or "With friends". The accessible name includes the capacity from
`playWith`. The tiles keep the short player counts. `GameActivity` shows who
is in the game now. On narrow screens the words sit above the seats.

| Who                                       | Button              | Beside it                       |
| ----------------------------------------- | ------------------- | ------------------------------- |
| Alone                                     | Play, or Find match | What the game needs             |
| Leader, and the game suits them all       | Play together       | 2 of 4 ready                    |
| Leader, and it doesn't                    | Play alone          | Up to 4 players, you are 5      |
| Member                                    | Play alone          | I'm ready, then Waiting for Sam |
| Anyone, while the party is in this game   | Join {game}         |                                 |
| Anyone, while the party is in another one | As above            | Join {game}                     |

Play together calls `party.play()`. The members' pages then go there by
themselves, so the button says "Starting…" until this page leaves too, for
eight seconds at most.

A gallery says Visit, whoever is here. Where the lobby can take a party there,
"Invite party" beside it goes to the lobby and offers the trip. The others see
"Party invite to {gallery}" on Home and answer it in the lobby.

## Shortcuts

`shortcuts.ts` is the only list. `Hint` draws a key or a controller's button
from it, `useController.ts` acts on it, and the Controls page prints it.

| What             | Key   | Xbox   | PlayStation |
| ---------------- | ----- | ------ | ----------- |
| Play             | Enter | A      | Cross       |
| Back             | Esc   | B      | Circle      |
| Details          | I     | X      | Square      |
| Search           | /     | Y      | Triangle    |
| Save, in Details | S     | Y      | Triangle    |
| Switch sections  | Q, E  | LB, RB | L1, R1      |
| Party            | P     | View   | Create      |
| Chat             | T     | LS     | L3          |
| Avatar           | V     | RS     | R3          |

Hints follow the device in use from one press to the next. They are hidden on
a device that has only a touch screen until a key or a controller is used, and
where a narrow window has no room for them. On a controller, the button that
opened the Party page or the chat also closes it.

## Easy to miss

-   A page may copy only while the visitor presses something. In Safari that
    is over once the page has waited for a server, so `copyLink` hands the
    clipboard a promise. When copying fails the link shows in a field.
-   Closing the Party page cancels a copy that is still waiting for the party.
-   The answer to `create` comes before the party itself. `party()` in
    `usePartyActions.ts` waits until the page has its code.
-   The Party page is a modal dialog, so the browser gives it every press on
    the page beside it. `useStagePresses` finds who was pressed under it.
-   Two dialogs can be open. A controller goes to the one the browser put on
    top (`frontDialog` in `useController.ts`).
-   Anything new on the floor needs `data-stage-spot`, or the arrows walk past
    it.
-   Up from the tiles are the seats (`data-play-seats`) and then the tabs. A
    game without a free seat has nothing to press, so the arrows go past it.
-   Changing the width of the shelf, the title or the footer in `styles.ts`
    changes `partyStage.ts` too. A test compares the two.

## Tests

`npx jest features/landing-carousel features/party-ui` from `frontend/`. They
replace `usePartyLine` with `party.fixture.ts`. What they can't show is how it
looks and runs: after a change to the stage, look at it with one, two, four
and eight people on a desktop, a phone held upright and a phone on its side.
