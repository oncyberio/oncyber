# Starting: the commands, the page and the frame

The whole of what the guide (`games/llms.txt`) says in a few lines: every
command from an empty folder to a link with its details, what Oncyber's
page does for every experience, and what to know before you start.

## From an empty folder to a link

The `oncyber` command (npm package `oncyber`, Node 22.18 or newer) makes,
checks, publishes and live-edits an experience on your machine or in a
cloud sandbox. Run every command in the experience's folder, as written:

```sh
npx oncyber --version               # needs oncyber 0.3.0 or newer
npx oncyber@latest new <id> --name "Its Name"   # an empty space to build on, in ./<id>
cd <id> && npm install
npm install --save-dev playwright   # the check's browser (`npx playwright install chromium` only if none is installed)
npx oncyber dev &                   # optional, to look at it yourself: it keeps running, so start it in the background
npx oncyber check                   # builds, then checks it in a real browser; done is exit 0
npx oncyber login                   # once: the person clicks Authorize (see 3. below)
npx oncyber publish                 # build, check, upload: prints its link on oncyber.io
npx oncyber live --once --note "what changed"   # into your open page, no reload (a development or preview site only)
```

1. **Start from the starter.** `new` writes an empty space that passes the
   check as written: a grid floor under a black sky, where visitors walk,
   run and jump as their own avatars and everyone at the link sees each
   other, on a keyboard, a phone or a controller. Nothing else is in it.
   Rewrite `BRIEF.md` (what it is, for whom) first, then build:

    | File                                | What goes there                                    |
    | ----------------------------------- | -------------------------------------------------- |
    | `src/world.js`                      | What people see: the ground, the light, the things |
    | `src/rules.js`                      | Where they arrive and may walk, and your own rules |
    | `src/game.js`                       | What happens, frame by frame, in `update(seconds)` |
    | `src/ui.html`, `ui.css` and `ui.js` | What is on the screen, over the picture            |
    | `src/sound.js`                      | Sounds                                             |
    | `src/host.js`                       | Keep it: it connects the experience to the page    |

    For a start, a score and a winner, add a working round to it in one step
    (`docs/games/rounds.md`). `new <id> --experience` starts from a furnished
    place instead, a rooftop at sunset with a title card, sounds and a model
    (`docs/games/experience.md`). The id is 3 to 32 lowercase letters, digits
    or dashes, starting with a letter: the command's rule, stricter than the
    site's (3 to 41, starting with a letter or a digit).

2. **Check.** `npx oncyber check` takes a minute or two and names each
   stage as it ends. Findings come last, each with what to change. After a
   fix, `npx oncyber check --only <stage>` reruns that stage (about half a
   minute, the build and the first stages included);
   done is still the whole check exiting 0. On a machine with no GPU set
   `GAMES_CHECK_TIMEOUT_S=600`; on a small one `GAMES_CHECK_JOBS=1`.
3. **Publish.** Sign in once: `npx oncyber login`. It prints one link,
   opens it in the person's browser where it can, and waits for them to
   click Authorize. Always give the person that link too and say
   approving is all they do: it works on any device (they may be on
   their phone, not at this machine) and for a day. One run waits 100 s
   (`--wait <seconds>` for longer, up to an hour, when your shell allows
   it); "not approved yet" and exit code 3 mean only that the wait ran
   out, so run the same command again and it picks the same link back
   up, with an approval given in between (it waits a day too). Where no browser of the person's can be opened (a
   coding agent in the cloud, SSH, CI; a browser there is not signed in
   as them) the first run prints the link and returns at once. Ask the
   person to paste back the code the page shows after Authorize, and
   run `npx oncyber login --code <code>`: it finishes at once. If they
   only say they approved, `npx oncyber login --code` picks it up. With no person
   to approve (CI), set `ONCYBER_SESSION_TOKEN` to a session token of
   the owner's instead.
   Then `npx oncyber publish` prints the link,
   `https://oncyber.io/games/<id>`. A new experience is a **draft**: it runs
   at its link with everything below, it shows under the owner's
   "My games" marked Draft, and nobody else is shown it. Oncyber's staff
   may later mark it Listed, and they pick the games the homepage shows.
   Nothing in the command does either. Page: `docs/games/publishing.md`.
4. **Change it live, where the site allows it.** Live drafts work on a
   development server or a preview site, not on oncyber.io: there you
   change the code and run `npx oncyber publish` again. On a site that
   allows them (`--site local`, or a preview's URL), publish once, open
   `<site>/games/<id>` signed in as the owner, then run
   `npx oncyber live --once --note "<what changed>"` after each change:
   the open page swaps the new code in within a second and keeps the
   visitor where they were. A draft that throws is rolled back, and the
   command prints the error with its file and line.
5. **After people play.** `npx oncyber health` says how it starts and runs
   on visitors' machines, by device.

Also: `npx oncyber look src/world.js createWorld` draws one thing alone
from six sides with its size and triangles (code cannot be seen, so look);
`npx oncyber games` lists what the account has published;
`npx oncyber link <id> <slug>` adds `oncyber.io/<slug>`;
`npx oncyber unpublish <id>` takes it down. Each command talks to the site
the experience's `package.json` names (`"oncyber": { "site": "oncyber" }`);
`--site <oncyber|local|URL>` on one command says otherwise, and each
site keeps its own sign-in.

## What Oncyber does, and what you write

Your experience runs in a sandboxed frame inside Oncyber's page. The page
is the same one every space and the lobby have, so a visitor arriving from
the lobby keeps everything they had:

| The page does this, for every experience                                                      | You never build                          |
| --------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Oncyber's loading screen and cover, from the progress you report                              | a splash, spinner or loading bar         |
| The visitor's identity, avatar and avatar picker                                              | sign-in, an avatar picker, avatar saving |
| Their party (1 to 8 people who travelled together), its room, who arrived late or dropped     | sockets, WebRTC, a lobby or matchmaking  |
| The dock: voice, chat, avatar, sound, Search worlds, More (full screen, copy link, hide chat) | a chat box, a microphone, a mute button  |
| The same dock and chat on phones, the touch stick and buttons for the actions you declare     | your own touch controls for movement     |
| The Oncyber menu (Start, O or its button): Resume, Back to Home, party, friends, settings     | a way home, an invite, a settings panel  |
| Saved data per visitor, credits, the way back to the lobby (results: see below)               | storage, a scoreboard server             |

Two of these are kept today only for a game of the site's own: a
published game's results are shown and passed to its party but not
recorded for a leaderboard, and its `page.media` (face, camera,
microphone) is not kept, so the page asks for none of them
(`docs/games/publishing.md`, "Not yet").

You write what is inside the frame: the world (three.js, or any renderer),
its rules, and an interface of its own (title, HUD, menus, round-over)
that looks like this experience and no other. You ask the page for
anything else through the SDK.

-   **The frame** is sandboxed (`allow-scripts allow-pointer-lock`, opaque
    origin, a Content-Security-Policy): no cookies, no storage, no forms,
    no popups, no microphone, no code built at runtime (`eval`,
    `new Function`), and only the network hosts you declare in
    `game.json` → `network`. Ship everything you load inside the build.
-   **The SDK** is the lifecycle runtime (`@oncyber/game-runtime/<module>`,
    source in `games/runtime/src/`) and optional kits (`games/kits/`):
    `avatar` (Oncyber avatars, name tags, emotes), `locomotion` (the
    lobby's walk, run, jump and camera), `models` (your own .glb files,
    KTX2), `physics`, `ui` (motion for your interface), `look` (the toon
    look). The `oncyber` package carries all of it; you import it by name
    and the build bundles it.

Paths on this page are the repository's. In an experience made with
`oncyber new` the same files are on your disk:

| A path on this page                            | In your folder                                  |
| ---------------------------------------------- | ----------------------------------------------- |
| `games/empty-space/<file>` (the starter)       | `<file>`: yours is the starter, renamed         |
| `games/runtime/`, `games/kits/`, `docs/games/` | the same path under `node_modules/oncyber/sdk/` |

Know before you start:

-   The empty space has no interface of its own. Draw yours from your
    experience's world (`docs/games/interface.md`). The rooftop comes with
    one: the check warns (`UI_STARTER`) while yours still wears it.
-   The report is `.oncyber/check.json` and its screenshots are in
    `.check/`: look at them. `in-page.png` and `in-page-phone.png` show
    the game inside Oncyber's page (header, dock, Credits), as visitors
    see it; `screenshot.png` is the game's frame alone. A passing check prints a scene profile; a
    number over budget is a `warning SCENE_...` line that says what to
    change (`docs/games/scene-profile.md`). Warnings do not block a
    publish.
-   `oncyber dev` and the check have no account, so everyone there
    wears Oncyber's guest avatar; people's own show on the published page.
-   Every message kind, who sends it and the file on each side that
    handles it is one list: `games/runtime/messages.json`.
-   One larger world is written up with the code of its parts: a
    painterly flight through a valley, `docs/games/painterly-flight.md`.
