# One chat button for Home, galleries and games

A round piece of liquid glass, bottom left, with the Oncyber mark. It says
that other people are here, opens the chat in place, and closes it again.
The same component on Home, in galleries, in games and in the lobby.

Status: a clickable sketch (`index.html` beside this file) and this plan.
Nothing in the app uses it yet.

## The look

Three ways to show the people are in the sketch. **Drop** is the one to
build; the other two are there to compare.

-   **Drop.** The mark in a 56 px disc (50 px on a phone). A small drop of
    the same glass on its rim holds the live dot and the number. Alone, or
    while the number is unknown, the drop is gone: never "0" or "1 online".
-   **Faces.** Portraits of people in the room and "+23". Home has no
    portraits before the chat connects, so it can't look the same there.
-   **Lights.** One light a person on the rim. Pretty, but not read as
    people without being told.

**Open.** The disc stays where it is, its mark turns into a cross, and the
message bar pours out of it to the right as one piece of glass. The drop
moves into a line above the messages ("Everyone · 27 online"). Escape or
the cross closes it, and the focus goes back to the disc.

**Someone talks while it is closed.** The new line rises above the disc, in
the very place it has in the open chat, and leaves after 5 seconds.

**Messages keep today's design**: portrait, name, text. They gain a slight
soft shadow behind them, for white gallery walls.

**Glass.** Chromium bends the picture behind the rim with an SVG
displacement map in `backdrop-filter`; other browsers get blur and the same
bright rim. While the bar moves it is plain blur, and the bend comes back
when it rests. `:root[data-lean-ui]`, `prefers-reduced-transparency` and
coarse pointers over a world get the tint without blur
(`_3DExhibit-v2/three/utils/leanUi.ts`). Measure it over a live WebGPU canvas before it ships.

## Which number

| Where           | Number                                                          | Words    |
| --------------- | --------------------------------------------------------------- | -------- |
| Home            | `useLobbyPopulation` (public count, 30 s, no connection needed) | "online" |
| Home, chat open | `roomLiveCount(social)` from `LobbyChat.tsx`                    | "online" |
| A gallery       | `room.numOfUsers` / the chat's players                          | "here"   |
| A game          | `roomState?.players` in `GamePage.tsx`                          | "here"   |

Home could count everyone on Oncyber instead: `/getRooms` on the room server
lists every room with its people, and `readGamePresence` already reads it.
Null means unknown and shows nothing.

## Where today's chat lives

One component, `features/lobby/LobbyChat.tsx`, with its look in
`conversationStyles.ts`, drawn by four hosts:

| Host    | Files                                                                                                                                     |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Home    | `landing-carousel/console/HomeChat.tsx`, `Chrome.tsx` (`ChatButton`, `Footer`), `Home.tsx`, `SocialSession.tsx`, `styles.ts` (`--chat-*`) |
| Lobby   | `lobby/Lobby.tsx`, `LobbyConversationSurface.tsx`                                                                                         |
| Gallery | `components/_3DExhibit-v2/ui/Chat/index.tsx`, `NativeChatBox.ts`; `worlds/TravelChrome.tsx` draws the same box while a world travels      |
| Game    | `games/GamePage.tsx`, `content-host/ExperienceShell.tsx`                                                                                  |

The dock and every placement: `content-host/experienceChrome.ts` and
`NativeExperienceChrome.tsx`. Home already has a 44 px round chat button and
a bar that opens out of it, but only once a party is on; the new button
takes its place and is always there.

## Left to do, in order

1. Tokens for the glass in `styles/tokens/` (values are in the sketch), then
   `features/social/ChatButton.tsx`: disc, drop, cross, the pour, the line
   that rises. States in one pure file with tests, and a row in
   `docs/state-machines.md`.
2. Home: replace `ChatButton`, show it always, left of Party. Opening
   connects as it does today; `--chat-room` moves the shelf over.
3. Galleries and the lobby: closed is the disc alone in place of the bar.
   On a phone it takes the first place in the dock and the dock's own chat
   button goes; open, the bar takes the dock's row.
4. Games: the same through `ExperienceShell`. A game's HUD keeps clear of
   `data-game-overlay-box`, so it must name the disc when closed and the
   bar when open (`docs/games/safe-area.md`).
5. Travel between worlds, framed worlds (the world draws its own chat, the
   page the dock), Spanish strings, reduced motion.
6. Docs: `docs/console-home.md`, `docs/brand/tokens.md`. Pictures on desktop
   and phone, then a preview link before any pull request.

## Trying it

The sketch: `python3 -m http.server 4555` at the root of the repository,
then `/docs/plans/chat-button/`. Its people and messages are samples.

The app, with chat in galleries and games on your own machine:

```sh
npm --prefix multiplayer ci
cd multiplayer && COLYSEUS_SEAT_RESERVATION_TIME=180 PORT=2567 \
  LOBBY_IDENTITY_SECRET=local-dev-lobby-identity-secret-not-for-production \
  node node_modules/ts-node/dist/bin.js --transpile-only src/index.ts
NEXT_PUBLIC_ARENA_URL=http://localhost:2567 pnpm dev:local
node scripts/chat-button/look.mjs /welcome 1440x900@2
node scripts/chat-button/look.mjs /welcome 390x844@3
```

`look.mjs` enters the place and takes one picture closed and one open. Run
it twice at once for two people in one room.

## Traps

-   Without `NEXT_PUBLIC_ARENA_URL`, the local copy talks to the real room
    server: never write a message there.
-   A gallery's chat and dock appear only after the visit starts: move the
    pointer, wait, then click. On a phone, push the joystick once.
-   Software drawing starves the page: the room seat runs out after 15 s
    unless the server is told to wait longer (above).
-   The Next server and a browser drawing at double density can fill 16 GB;
    `NODE_OPTIONS=--max-old-space-size=5000` keeps it standing.
-   The chat bar must never move when lines arrive, and the last lines stay
    readable over white walls.
-   Home's stage, shelf and title widths are checked against each other by a
    test beside `partyStage.ts`.
