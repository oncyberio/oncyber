# Game sound

**Rule for coding agents: route all sound through the SDK's output; never
keep a private mute.**

A game has one sound output from the runtime. Everything the game plays
connects to `audio.output` (a Web Audio `GainNode`). What happens after that
node belongs to the page, not the game:

-   **Volume and mute.** One setting for the visitor, shared by the page's
    own controls and every game, saved in the browser (`oncyber:sound`).
-   **Music, effects, ambience and dialogue.** On oo.gg, a slider for each part
    of the mix your game uses, under Sound in the menu's Settings, the same
    in every game ([below](#music-and-effects-sliders-with-no-code)).
-   **Loudness.** Every game is brought to one level and kept from clipping
    ([below](#the-same-loudness-for-every-game)).
-   **Starting.** Browsers only start sound after a trusted gesture. The
    output starts on the first one, in the game or on the page around it.
-   **Voice chat.** While someone speaks, the game drops to 30% and comes
    back when they stop.
-   **Suspend and restore.** Silent while the session is suspended, back as
    it was afterwards. Only the one pause suspends a session
    ([loading-and-pausing.md](loading-and-pausing.md)): a hidden tab or a
    page menu silences a solo game, and a match another person is playing
    is never suspended, so it keeps its sound.

## Do

```js
import { connectGameAudio } from "@oncyber/game-runtime/audio-browser";

// Once, before the game says hello. A game on the one contract passes
// nothing; a build from before it passes its id.
const audio = connectGameAudio();
const context = audio.context; // null where there is no Web Audio

const music = context.createGain();
music.connect(audio.output); // not context.destination

// A sound button or key of the game's asks the page; the answer comes back.
button.onclick = () => audio.requestMuted(!audio.muted);
audio.onChange(() => (label.textContent = audio.muted ? "Off" : "On"));
```

-   Build the graph at load. The context exists but is silent until the
    first gesture; `audio.unlock()` inside a click handler is allowed but
    not needed.
-   Keep your own mix levels (music against effects) on your own gain nodes
    in front of `audio.output`.
-   Skip scheduling work when `audio.audible` is false if it saves effort.
-   On the lifecycle, pass the output to the session
    (`new RuntimeSession(factory, { ..., audio })`). The session silences it
    on `suspend()`, brings it back on `restore()`, hands it to the game as
    `context.audio`, and adds its facts to `inspect()`.
-   Call `audio.dispose()` when the page sends `dispose`.
-   If the game uses the voice helper (`connectVoice`,
    [voice-chat.md](voice-chat.md)), feed it to the duck as well:
    `voice.onTalking((ids, self) => audio.setTalking(ids.length > (self ? 1 : 0)))`.
    The game is lowered while that or the page's `speaking` is true. Ace
    and Garden do this in their hosts.

## Music and effects sliders, with no code

Connect each sound to the part of the mix it belongs to:

```js
music.connect(audio.bus("music"));
blast.connect(audio.bus("effects"));
```

| Bus        | For                                                      |
| ---------- | -------------------------------------------------------- |
| `music`    | The soundtrack                                           |
| `effects`  | What the player and the world do; the interface's clicks |
| `ambience` | The place: birds, a far city, machinery                  |
| `dialogue` | Characters who speak                                     |

On oo.gg the menu's Settings then has a slider for each bus the game has
asked for, right under Sound and apart from the game's own settings, and the
page remembers it for every game the visitor plays. A site without the
sliders plays your mix as you made it, so use the buses everywhere. Build no
volume sliders of your own, and don't offer them through
`connectGameSettings`. What fits no bus goes to `audio.output`.

## The same loudness for every game

Somebody who goes from one game to the next, or talks to a friend over
both, should never have to reach for the volume. The output measures how
loud the game is and turns it to the level all games have. You do nothing.

|              | Value                      | From                                              |
| ------------ | -------------------------- | ------------------------------------------------- |
| Measured in  | LUFS, integrated and gated | ITU-R BS.1770, as broadcast and consoles do       |
| Target       | -24 LUFS, -18 on a phone   | Sony's recommendation for games (ASWG-R001)       |
| Highest peak | 1 dB under full scale      | The same; a limiter keeps it                      |
| Turned up by | 9 dB at most               | More would lift the noise of a quiet game with it |

-   **It is one level for the game, not a compressor.** A quiet passage stays
    quiet and a drop stays big. Silence and long quiet menus don't count.
-   **oo.gg remembers** how loud a game was, so the next visit there starts at
    the right level. Any other visit settles in the first seconds.
-   **It is measured before the visitor's sliders**, so turning the music off
    doesn't turn the effects up.
-   **Mix near the target yourself.** `games:check` says how far off the game
    is and by how much to turn it. A game made much louder than -24 only
    lives in the limiter.
-   Because all games are equally loud, lowering one under speech puts it as
    far under a friend's voice as any other.

`inspect()` has `audioLoudness` (LUFS as made, null before anything was
heard), `audioTarget` and `audioTrim` (the decibels it is turned by).

## Don't

-   Don't connect anything to `context.destination`, and don't make a second
    `AudioContext`.
-   Don't play `<audio>` or `<video>` elements directly. Wrap them with
    `context.createMediaElementSource(element)` and connect that to
    `audio.output`.
-   Don't keep a `muted` flag, a volume slider value or a saved sound
    setting in the game. Read `audio.muted` and `audio.volume`; ask with
    `audio.requestMuted()`.
-   Don't call `context.suspend()`, `resume()` or `close()` yourself, and
    don't listen for `visibilitychange`.
-   Don't use the keys binder's `muted` callback or a saved `muted` value:
    they are from before this channel.

## Quiet is fine, a hiss is not

Nothing has to play all the time. Between two events a game may be silent,
and the check passes it.

**No sound made of noise goes on and on.** A crowd, a room, a wind or a
cymbal made of filtered noise and left on is heard as white noise behind the
game, and it is the first thing people ask to have taken out. Noise is for a
blow: a kick, a step, a net, over within the second. In place of a bed:

-   **A crowd** is voices. It speaks up when there is something to cheer (a
    goal, a save, a near miss) and is quiet in between. Many short yells of
    different people, each at their own pitch and in their own time, sound
    like a crowd; one long note that everybody slides along sounds like a
    siren.
-   **Wind and sea** stay low, under 300 Hz with a steep filter (two
    lowpass filters in a row or more), and swell and die away.
-   **A band** gets its hats from a short tone, or from a few hundredths of
    a second of noise with silence behind it.
-   **A room** is an echo on the sounds the game makes, not a sound of its
    own.

To see what a visitor hears, read `audioHiss` in the output's `inspect()`
while the page probes it: how loud a hiss is that has not stopped for three
seconds, in decibels under full scale, or null for none.

## The check

`pnpm games:check <id>` runs a `sound` stage on the game the scenario
played in, right after the scenario and before the loading stage
(`scripts/games/sound-check.mjs`). It plays the page's part, in the form
the game greeted in, and asserts on the output's `inspect()` facts:

| Fails with            | Means                                                             |
| --------------------- | ----------------------------------------------------------------- |
| `SOUND_NOT_CONNECTED` | The game declares the `audio` capability but has no SDK output.   |
| `SOUND_LOCKED`        | Sound did not start on a gesture made on the page.                |
| `SOUND_NOT_ROUTED`    | Nothing the game plays arrives at `audio.output` within 8 s.      |
| `SOUND_MUTE`          | Page mute did not bring the level at the speakers' end to zero.   |
| `SOUND_DUCK`          | The game did not drop while someone speaks, or did not come back. |
| `SOUND_BYPASS`        | A node was connected to a destination, or a media element played. |

It also warns, and never blocks, with:

-   `SOUND_HISS`: something made of noise plays under the game all the time
    ([above](#quiet-is-fine-a-hiss-is-not)).
-   `SOUND_LOUD`, `SOUND_QUIET`: the game is more than 6 dB from the level
    every game is played at. The message says by how much to turn it.

A game may be quiet while the check listens. It is enough that something of
the game's is connected to `audio.output` by then; to mute and to lower
something, the check asks the output for a plain tone of its own (`tone`
below). A build with an SDK from before that has to be making sound within a
few seconds of loading, as before: music will do, a bed of noise will not.
A game that never answers is reported as `skipped` unless it declares
`audio`; a silent game is fine.

The stage has its own test against small fixture games, in headless
Chromium: `node --test scripts/games/sound-check.test.mjs`.

The facts (`audioState`, `audioRouted`, `audioWired`, `audioBypass`,
`audioMuted`, `audioVolume`, `audioDucked`, `audioSuspended`, `audioGain`,
`audioInput`, `audioLevel`, `audioHiss`, `audioLoudness`, `audioTarget`,
`audioTrim`) are also there for a scenario to
assert on.

## How it works

| From | Kind          | Meaning                                                                                                                                                                                                                                                                                                                                      |
| ---- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| page | `audio`       | Any of `{ volume, muted, speaking, gesture, probe, tone, levels, loudness }`. `levels`: 0 to 1 for each bus. `loudness`: what the game measured on an earlier visit. Sent after `hello`, on every change, and on a trusted gesture on the page (`gesture: true`). `probe` and `tone` are the check's: the facts, and a plain tone on or off. |
| game | `audio`       | `{ hello: true }` when the output is created, or `{ muted }` when the game's own control asks. The page saves the setting and answers with `audio`.                                                                                                                                                                                          |
| game | `audio`       | `{ sounding: true }` the first time the game is heard (see below). The page shows "Mute Sound" with the M key, once per place.                                                                                                                                                                                                               |
| game | `audio`       | `{ buses }` when the game asks for a bus: a page with sliders shows one. `{ loudness }` once the game knows how loud it is, and when that changes by 1 LU.                                                                                                                                                                                   |
| game | `audio-state` | The output's facts, in answer to `probe: true`.                                                                                                                                                                                                                                                                                              |

-   Game side: `games/runtime/src/audio.ts` (the output, no DOM) and
    `audio-browser.ts` (messages, gestures, tab visibility, the bypass count).
-   Loudness: `games/runtime/src/loudness.ts` (the meter, the level, the limiter).
-   Page side: `frontend/features/games/contract/gameAudio.ts` (the setting and the
    bridge) and `interface/GameSound.tsx` beside it (the hook `GamePage` uses and the page's
    sound button). The hook sends through `GamePage`'s `send`, so a game
    hears `oncyber:game:audio`. M (with or without Cmd or Ctrl) and the dock’s sound button change the same setting, the one galleries and the lobby use too.
-   The first time the game's output peaks above 0.02 for half a second,
    `connectGameAudio` sends `{ sounding: true }` by itself. A game whose
    sound goes around `output`, or that wants the label when the player
    walks into a loud place, calls `audio.announceSound()`. A game that
    doesn't use the SDK's audio posts `oncyber:game:audio` with
    `sounding: true` itself.
-   The game frame has `allow="autoplay"`. Without it the browser ignores a
    gesture made on the page, and sound would wait for one inside the game.
-   Voice gives the page one thing: whether someone else in the room is
    talking, from the same tracker that sends the game `talking`
    (`useGameSocial`'s `state.talking`, without the visitor). `GamePage`
    passes it to `useGameAudio({ game, fromGame, send, speaking })`. The
    page holds the game down for 0.6 s after speech stops so it doesn't
    pump between words. (`createGameAudioBridge` also takes a
    `SpeakingSource` with `subscribe`, for a page without React.)
-   The page decides the setting. A game can ask for mute on or off; it
    cannot set the volume.
