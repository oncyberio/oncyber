# Chat and voice in games

**Rule: a game never builds its own chat or voice.** The page around the
game owns both. A visitor's lobby chat and microphone keep running when they
travel into a game, in the game's room or their party's room, and the game
does nothing to make that happen.

## The short version

They already work: the visitor's lobby chat and microphone carry on in the
game with no code. Optionally place voices in space and show who is talking:

```js
import { connectVoice } from "@oncyber/game-runtime/voice";
import { GAME_MESSAGE_PREFIX } from "@oncyber/game-runtime/contract";

const voice = connectVoice(GAME_MESSAGE_PREFIX.slice(0, -1));
voice.setPoses(listener, players); // where voices come from
voice.onTalking((ids, self) => {}); // who is talking
```

## What a game must not do

-   No chat box, message list or text input for talking to other players.
-   No `getUserMedia`, `RTCPeerConnection`, `MediaRecorder` or speech
    recognition. `pnpm games:check` fails a build that contains them
    (`SOCIAL_OWN_VOICE`). A game that needs the camera or the microphone
    itself (face tracking, a sound toy) asks the page for them:
    [media.md](media.md).
-   No chat over the relay. A `net` packet shaped like a chat message
    (`type: "MESSAGE"`) or a room command (`type: "RTM_COMMAND"`) is dropped
    by the page, so a game can't speak in a visitor's name.
-   No mute, push-to-talk or volume controls for other people's voices. The
    page has the microphone button.

A game may still play its own sounds and show its own emotes, pings and
quick-chat wheels made of game events. Those are gameplay, not chat.

## What a game may do

Both are optional. A game that does neither still has chat and voice.

```js
import { connectVoice } from "@oncyber/game-runtime/voice";

const voice = connectVoice("<game id>");

// 1. Say where voices come from. Call it every frame if you like; it is
//    sent at most ten times a second. Ids are room ids (from `peers`).
voice.setPoses(
    { x: camera.x, y: camera.y, z: camera.z, h: camera.heading },
    players.map((p) => ({ id: p.id, x: p.x, y: p.y, z: p.z }))
);

// 2. Show who is talking.
voice.onTalking((ids, self) => {
    for (const p of players) p.nameTag.talking = ids.includes(p.id);
});
voice.isTalking(id); // or ask per frame
```

Without `setPoses`, a voice's volume follows the room poses the game already
sends with `pose` (full within 4 m, silent past 60 m). Send poses when the
visitor hears from somewhere else (a camera far from the avatar, a seat, a
court) or when players stand where the room doesn't know. A player left out
of `players` keeps the room's rule. Volume follows distance today; `h` is
kept for left and right.

Add the alias to the game's `vite.config.js` next to the other runtime
aliases (see `games/lantern-tag/vite.config.js`). Without the runtime, the same
two messages work directly:

| From | Kind      | Meaning                                                         |
| ---- | --------- | --------------------------------------------------------------- |
| game | `voice`   | `{ listener: { x, y, z, h }, players: [{ id, x, y, z }] }`      |
| page | `talking` | `{ ids, self }`: room ids of everyone talking, and whether you. |

## What the page does

| Piece                                              | Where                                                                                                      |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| The social layer: chat log, voice restore, talkers | `frontend/features/games/social/gameSocial.ts` (no imports)                                                |
| The game room adapter                              | `social/useGameSocial.ts`                                                                                  |
| The shared chat surface                            | `content-host/ExperienceShell.tsx`, `lobby/LobbyConversationSurface.tsx` and `lobby/LobbyChat.tsx`         |
| The room: chat channel, voice mesh, volumes        | `room/gameRoom.ts`; `frontend/features/frame/roomVoice.ts` and `voiceLevels.ts`, shared with framed worlds |
| The lobby's half of the handoff                    | `social/lobbySocialHandoff.ts`, called from `Lobby.tsx`                                                    |
| The game's helper                                  | `games/runtime/src/voice.ts`                                                                               |

The game page uses the same conversation selector and input as the lobby.
Enter opens chat. When other visitors are present, click the globe or press
Tab in the input to switch between Global and a direct message. Global reaches
the current room. Direct messages use `chat-peer` and stay in the current
session. If a recipient leaves, their draft stays private. Only public history
travels from the lobby. Neither kind of message goes into the game frame.

On the way in, the game page asks the lobby page around it for the visitor's
recent room chat and their voice state (`oncyber:game-social-request`, same
origin only). It shows that chat above whatever is said in the game, and at
the reveal puts voice back as it was: live if the visitor was talking,
listening if they were listening. The lobby turns its own voice off at the
reveal, so a microphone is never live in two places.

Chat and voice run in one room: the party's (`oncyber-<game>-party-<trip>`)
for a party, else the game's `room`, else its `socialRoom` (both from
`page` in `game.json`, [listing.md](listing.md)). A `socialRoom` is for games with no multiplayer of their own
(Ace): visitors can talk, and the game is told nothing about who is there.
Chat uses the same message as spaces and the lobby (`chat-channel`,
`{ type: "MESSAGE", text }`), at most one a second.

## The check

`pnpm games:check <id>` runs a `social` stage for every game
(`scripts/games/social-check.mjs`). Two visitors chat in a lobby, travel
into the game's real build in the site's sandbox, and the stage fails unless:

-   chat sent before the trip is still shown after it, for both;
-   a message sent in the game arrives, and its sender sees it too;
-   voice comes back as it was (talking, listening), with one microphone
    request and none left in the lobby;
-   who is talking reaches both pages and both game frames, and stops;
-   poses from the game set the volume;
-   the game was posted no chat, and a chat-shaped relay packet is refused
    while an ordinary one still crosses.

The stage runs the page's own `gameSocial.ts`. Rooms and audio are stand-ins
(a headless browser has no microphone): a room is a `BroadcastChannel`, a
voice is a level. The result is `social` in `check.json`; a failure is the
finding `STAGE_SOCIAL`.

## Not built yet

-   Voice state on the way back: returning to the lobby starts with voice
    off, as before.
-   Party chat: the lobby's party conversation still opens over the game
    (and hides this panel while it is open) rather than being this chat.
-   A visit that doesn't start in the lobby has no history to carry.
-   Left and right panning from the listener's heading.

### Talking with a character

A page with a registered cast can offer a private conversation. The current
cast belongs to Luna Luna 1987. Unregistered games keep their usual controls.
Use `connectTownsfolk({redraw})` from `@oncyber/game-runtime/townsfolk`.
Call `offer(cast, x, y)` while the worker is in view and in reach, using a
point above the head in fractions of the viewport from the upper left.
Call `offer()` when out of reach or entering another activity, `open()`
for a bound talk action and `dispose()` on exit. This sends `character-near`.
A request to open only offers typing. Only the visitor on the page can
enable dictation. The page sends `character-cue`, which updates `phase`
(idle, listening, thinking or speaking) and `beat` (word accents).

Use the same avatar kit for a label above the selected character. Attach
the label to a world-scale parent and set its height to clear the head.
The page supplies one accessible chat target for the pill and the T beside
it. A custom renderer can use [the same controls and fade](avatar-kit.md).

```js
import { createCharacterTag } from "@oncyber/avatar-kit";

const tag = createCharacterTag(name, { portrait });
tag.object.position.y = 2.1;
root.add(tag.object);
const coarse = matchMedia("(pointer: coarse)");
const reduce = matchMedia("(prefers-reduced-motion: reduce)");

// Each frame, x and y are the projected anchor as viewport fractions.
// Scale is CSS pixels per metre at the anchor. dt is in seconds.
function frame(inReach, facing, x, y, scale, dt) {
    const show = inReach && facing && !talk.bubbleVisible;
    tag.update(show, dt, reduce.matches || talk.bubbleVisible);
    if (!inReach) return talk.offer();
    const hit = tag.place(x, y, innerWidth, scale, coarse.matches);
    talk.offer(cast, hit.x, hit.y, {
        facing,
        inWorldTag: true,
        talkWidth: hit.talkWidth,
        pixelsPerMetre: hit.pixelsPerMetre,
    });
}
```

The full pill opens the private conversation. The desktop T key does the
same. On touch the portrait and name fill the pill. The page clamps
`talkWidth` to 4–14 ems and uses 5.5 ems when the field is omitted.

Call `tag.dispose()` when removing the character. The point returned by
`place` is reused. Pass it on immediately. The page keeps the local
conversation and draft across room reconnects and clears them on account
changes.

The page owns the cast, visitor input, replies, speech and sound setting.
It sends no audio, text, credential or model instructions to the frame or
the multiplayer room. A visitor can type without a microphone. Signed-in
visitors can use the hosted dialogue service. For guests or when that
service is unavailable, the page can use an already available on-device
language model. It never requests a model download. If neither can answer,
attendants use local written replies that follow the recent conversation.

In Luna Luna the visitor can press **T**, tap a nearby name, or address the
worker by name at the start of their own message. This opens a local DM in
the usual lobby chat. A salutation is never inferred from incoming messages.
If a visitor has the same name, use the dedicated talk action instead.
Replies use the lobby's speech bubbles and the worker's portrait.
The in-world label opens chat only. Where the page supplies its own card,
its Speak action can start one-shot dictation. Room voice and ambient
sound are never transcribed by the game.

The optional fourth argument of `offer` accepts `facing`, `pixelsPerMetre`
and `activity`. A glance can keep a thread in range without starting a new
one. The host resolves activity codes against its own observations, such as
a recent ride. It discards unknown codes. A change of character cancels
the outgoing voice and any outstanding reply. Calling `offer()` ends an
interaction. The private history stays readable for this visit.
