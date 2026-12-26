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
sends with `pose`. Send poses when the visitor hears from somewhere else (a
camera far from the avatar, a seat, a court) or when players stand where the
room doesn't know. A player left out of `players` keeps the room's rule. On
desktop, `h` sets left and right.

### Who hears whom in a crowd

The room decides ([voice in crowded worlds](../voice-crowded-worlds.md)).
Each visitor hears the people inside a hearing circle that grows until it
holds about eight voices: with two players in a world they hear each other
anywhere (up to 100 m), in a crowd the circle shrinks to 20 m. A voice is
full within 3 m and fades to the circle's edge. People just past the circle
stay connected with their microphone paused, so walking closer brings a
voice back at once.

A game can change that in two ways, both optional:

```js
// 3. Areas: everyone at the bench hears each other at full volume, people
//    outside hear them as a murmur. Send the same list from every visitor.
voice.setAreas([
    {
        id: "chess",
        mode: "group",
        shape: { kind: "circle", x: 4, z: -2, r: 2.5 },
    },
    {
        id: "bandstand",
        mode: "stage",
        shape: { kind: "box", x: 0, z: 30, w: 20, d: 14 },
    },
]);

// 4. Groups with no place: a boat's crew, a team. "private" hears nobody else.
voice.joinGroup("boat-3"); // voice.joinGroup(null) to leave

// Where the visitor is and who they hear, to show it in the game.
voice.onPlan(({ area, hearing }) => {});
```

A match can do the group for you: `createMatchmaker({ voice: "group" })`
puts its players in one group while it plays ([matchmaking.md](matchmaking.md)).
On a stage, a moderator picks who speaks; everyone inside hears them.

Without the runtime, the same two messages work directly:

| From | Kind          | Meaning                                                                  |
| ---- | ------------- | ------------------------------------------------------------------------ |
| game | `voice`       | `{ listener: { x, y, z, h }, players: [{ id, x, y, z }] }`               |
| page | `talking`     | `{ ids, self }`: room ids of everyone talking, and whether you.          |
| game | `voice-areas` | `{ areas: [{ id, mode, shape }] }`: group, stage or open areas, up to 32 |
| game | `voice-group` | `{ id, mode }`: join a group (`group` or `private`); `id: null` leaves   |
| page | `voice-plan`  | `{ area, hearing }`: the visitor's area and the room ids they hear       |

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

## Chat lines over avatars

In the lobby, what someone writes stands over their avatar for a few
seconds, in place of their name tag. A game gets the same with one helper,
and still never sees the text: the page says only **who** has a line on
screen (`speech`, room ids), the game answers with where those people's name
tags are drawn (`speech-at`), and the page draws the line there with the
lobby's own transition.

A game drawn with the [avatar kit](avatar-kit.md) hands the helper to the
kit and is done: the kit knows where its tags are, hides the one the page
stands in for, and places the visitor's own line over their own body.

```js
import { connectSpeech } from "@oncyber/game-runtime/speech";

const speech = connectSpeech({ redraw });
const kit = createAvatarKit({ services, speech, selfId: () => page.selfId });
```

A game that draws name tags with its own code reports them itself:

```js
import { connectSpeech } from "@oncyber/game-runtime/speech";

const speech = connectSpeech({ redraw });

// In the pass that draws name tags, every drawn frame:
const at = [];
for (const p of everyone) {
    // everyone: the peers and, in third person, the visitor's own body
    const said = speech.speaking(p.id) && p.tagOnScreen;
    p.tag.visible = p.tagOnScreen && !said; // the page stands in for it
    if (said)
        at.push({ id: p.id, x: p.tagX, y: p.tagY, scale: p.pixelsPerMetre });
}
speech.place(at);
```

-   `x` and `y` are the centre of the name tag as fractions of the game's
    viewport from the upper left; `scale` is CSS pixels per metre at the
    tag, so the line starts at the tag's size.
-   Report a person only while their tag would be drawn: in front of the
    camera, not hidden behind a wall, not the visitor's own body in first
    person. Leave them out and the page draws nothing for them.
-   Hide your own tag for a person you report. The page draws its twin and
    pushes it out with the line, then brings it back.
-   `place()` is cheap to call every frame: an unchanged frame is not sent
    again, and nothing is sent while nobody is speaking (`speech.any`).
-   Ids are room ids, the ones in `peers` and `self`. The page ignores a
    place for anyone who has no line on screen, so a game cannot put words
    over a visitor.

A game with name tags that skips this still has the chat panel; the lines
just don't appear in the world. The avatar stage warns for older games
and fails games that set `avatars.speech` to `"lines"`
(`AVATAR_SPEECH`, [avatar-kit.md](avatar-kit.md#the-check)): the check's
page says both visitors have a line on screen and expects a place for the
other player, and for the visitor while their body is in the frame. A game
with no place for a line says why in `game.json`
(`"avatars": { "speech": "none", "speechWhy": "…" }`).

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

## Room chat and voice limitations

-   Voice state on the way back: returning to the lobby starts with voice
    off, as before.
-   Party chat: the lobby's party conversation still opens over the game
    (and hides this panel while it is open) rather than being this chat.
-   A visit that doesn't start in the lobby has no history to carry.
-   Left and right is desktop only: on a phone speaker it risks echo.

## Talking with a character

### Give a character a voice

Declare your cast once in `game.json`. For example, a harbour game can give
Marin two lines for visitors who play without model access.

```json
{
    "npcs": [
        {
            "id": "marin",
            "name": "Marin",
            "role": "Boatwright",
            "avatar": "tide",
            "personality": "A patient boatwright who explains things with sailing stories.",
            "knowledge": "Ferries leave from the east pier. Ring the brass bell to call one.",
            "voice": true,
            "lines": [
                "Looking for the ferry? Follow the blue rope to the east pier.",
                "Give the brass bell a ring. The ferryman will hear it."
            ]
        }
    ]
}
```

```js
import { npc } from "@oncyber/game-runtime/townsfolk";

const talk = npc({ id: "marin" }, { range: 3 });

// Pass the visible head position in viewport fractions from the top left.
// Your game supplies distance in world units, facing and line of sight.
function updateGuide(visible, distance, facing, x, y) {
    if (visible) talk.update({ distance, facing, x, y });
    else talk.leave();
    // Drive your own actor with talk.phase and talk.gesture on each new talk.beat.
}

function onTalkPressed() {
    talk.open();
}

function onSceneExit() {
    talk.dispose();
}
```

Call `updateGuide` every frame and bind `onTalkPressed` to the game's talk
action (T on desktop). The host supplies a clickable conversation target.
Your game draws the character. When drawing a name tag yourself, pass
`inWorldTag: true`, `talkWidth` and `pixelsPerMetre` to `update`, and hide the
tag while `talk.bubbleVisible`. The default range is three game units.

You can also pass the full definition to `npc`. With several characters,
use one `npcs(manifest.npcs)` connection. Update it once per frame with an
array of visible candidates, each with `id`, `distance`, `facing`, `x` and
`y`. Animate just the character named by `talk.focused`. The nearest
character the visitor faces gets focus. Ties favour the current one.

-   Use up to eight characters and 6,000 compact JSON characters total.
    Each needs a unique `id` (1–24 lowercase letters, digits or hyphens,
    starting with a letter), `name` (32 characters), `personality` (320)
    and `knowledge` (1,000). Keep fields plain text without markup or links.
-   Optional fields include `role` (60), `lines` (up to five, 180 each),
    `voice` (defaults to false) and `avatar` (same format as an id).
    The page can use regular portraits such as `tide`, `summer` and `lemon`.
    Custom keys get a default portrait. All fields are public. Never put
    secrets or personal data in a character card.
-   A visitor chooses a private recipient. Global messages stay global.
    A signed-in visitor's submitted turn can use the host's text model
    with up to ten recent turns for that character. The host rechecks the
    active cast and uses the same daily per-account budget across games.
    A guest, an exhausted budget or a service failure uses the character's
    lines, falling back to the first sentence of `knowledge`.
-   **Speak** appears inside the NPC’s private chat. It requires
    `voice: true`, browser support, a muted room mic and
    a visitor action. Recognition can use the browser vendor's servers.
    Spoken questions can receive a spoken answer when sound is on.
    Typing stays silent. The game receives acting cues only.
-   Run `oncyber check` to validate the declaration. The host uses the
    current published cast, including after a rollback. Refresh after
    changing a cast. A standalone tab, dev
    launcher or private revision preview cannot call the hosted NPC service
    through this helper. Test with a guest and a signed-in visitor on the
    published game. Check that leaving range cancels replies and that
    turning away never sends a private message to the room.

### Existing Luna Luna attendants

Luna Luna keeps its built-in cast and the lower-level bridge.
Use `connectTownsfolk({redraw})` from `@oncyber/game-runtime/townsfolk`.
Call `offer(cast, x, y)` while the worker is in view and in reach, using a
point above the head in fractions of the viewport from the upper left.
Call `offer()` when out of reach or entering another activity, `open()`
for a bound talk action and `dispose()` on exit. This sends `character-near`.
The page sends `character-cue` with the character's `phase` (idle, listening,
thinking or speaking) and `beat` (word accents). Use these cues for animation.
An open text conversation can trigger `listening` even with the microphone
off. Calling `open()` never starts microphone capture.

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

The full pill opens the private conversation. To enable the **T** shortcut
on desktop, bind the key to `talk.open()`.

On touch the portrait and name fill the pill. The page clamps
`talkWidth` to 4–14 ems and uses 5.5 ems when the field is omitted.

Call `tag.dispose()` when removing the character. The point returned by
`place` is reused. Pass it on immediately. The page keeps the local
conversation and draft across room reconnects and clears them on account
changes.

The optional fourth argument of `offer` accepts `facing`, `pixelsPerMetre`
and `activity`. A glance can keep a thread in range without starting a new
one. The page accepts only known activity codes from the game, such as
a recent ride. Changing characters cancels speech and any pending reply.
Calling `offer()` ends the interaction. The chat then says the character is
no longer nearby and, a moment later, goes back to the conversation the
visitor was in before talking to it (the room's, a person's or a party's).
Words typed and not yet sent keep the character's conversation open, so
they are neither lost nor sent somewhere else. The visitor can still read
the private conversation from the list of chats during the visit.

In Luna Luna, face a nearby worker and click or tap the label above their
head. Check that the chat has switched to **Direct message**. A visitor
with the same name can have the same heading. If you're unsure who will
receive your message, reopen the chat from the worker's own label before
sending. Replies use the lobby's speech bubbles and the worker's portrait.

Pip, the park's guide, speaks his tour the same way. The game offers him
with an `activity` of the stop he is standing at (`tour-arch`,
`tour-boats`, ...), and the page shows that stop's lines one bubble at a
time (`townsfolk/parkTour.ts`). The game gets `character-cue` back:
`speaking` with a `beat` as each line appears, then `idle` when the last
has gone. The game sends no text. A line for a character is never drawn by
the game itself: text above anyone's head is this one bubble.

In **Global**, a recognized greeting can open a private conversation with
the worker you're facing. **Everyone in the room may see your message**
if you look away, another visitor shares the worker's name, or the page
doesn't recognize the greeting. Incoming messages never trigger this
shortcut.

### How attendants answer

The page owns the cast, conversation and sound settings. It sends no
conversation text, audio, credentials or model instructions to the game
frame or multiplayer room.

For a signed-in visitor, the page sends each question and the recent turns
to the hosted text service. The service gets the local park guide's answer
with them, so directions stay right while the attendant keeps one voice.
Guests see the park guide’s answer directly. So does anyone the
service has no answer for.

If the answer is missing or repetitive, the page tries an on-device language
model only if one is already available. It never requests a model download.
If that also fails or repeats a reply, the attendant uses a written line.

### Park replies and dictation

-   **Replies.** Park staff answer in chat and bubbles without speech
    synthesis, even after dictation. The page sends a `character-cue` beat
    for each word at reading pace, then `idle`. A creator's voice-enabled
    character in another game can still speak after the visitor chooses
    **Speak**.
-   **Dictation.** Luna Luna's in-world label opens text chat only. Where
    the page renders its own character card and the browser supports speech
    recognition, the visitor can choose **Speak** with the room mic muted.
    The browser listens for one utterance. The final transcript becomes a
    question and follows the same reply path as typed text. The page does
    not require on-device recognition. If access is denied, the visitor
    can type instead.

The game never captures speech or transcribes room voice.
