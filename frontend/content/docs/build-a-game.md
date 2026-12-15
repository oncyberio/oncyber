---
title: Build a game
description: Start here to make a game for Oncyber - what a game must do, what is optional (lobby arrival, avatars, animations, walking, parties, voice, results, saved data, menus) and the SDK helper for each.
order: 5.5
---

# Building a game for Oncyber

This guide covers the `games-dev` commerce preview. In the game folder run
`npx oncyber docs --json` for the installed version, imports, commands and
topics. If absent, use `npx oncyber --version` and `npx oncyber --help`.
Use that version's bundled docs. Host features can differ from SDK support.

Build the world and its rules. The Oncyber page owns identity, wallets,
chat, voice, volume, persistence and the return to the lobby. Use the SDK
through the starter’s host. The game runs in a sandboxed frame with an
opaque origin. Declare network hosts in `game.json` (use `[]` for none).
Cookies, browser storage, popups and direct microphone access are unavailable.

## Start in the right folder

**Installed SDK** (Node 22.18+, package setup in `games/cli/README.md`).
Skip creation for an existing game. All later commands run in its folder.

```sh
npx oncyber new sky-run --name "Sky Run"
cd sky-run && npm install
npm run dev
```

**Oncyber repository**. Run `pnpm games:new sky-run --name "Sky Run"` at
the root, then `npm --prefix games/sky-run install` and
`npm --prefix games/sky-run run dev`. Fill in the generated brief, party
statement and bot. The working example is `games/lantern-tag/`.

## Change one playable loop first

1. Define the goal, first meaningful input, failure and replay in `BRIEF.md`.
   Change `src/round.js` and its tests before adding visuals in `src/world.js`.
   Handle party authority and dropouts in `src/match.js`.
2. Edit `game.json` alongside the code. Declare actions under `runtime.input`
   and read `context.input`, `context.pressed` and `context.deltas`. Keep
   Escape, Enter and NumpadEnter for the page. Use the existing control for
   touch and keyboard. Claim only devices you have tested.
3. Keep the lifecycle in `src/game.js`. The host calls `prepare`, `enter`,
   `update(seconds)`, `suspend`, `restore`, `dispose` and `inspect`. Use
   update time for gameplay. Clean up subscriptions, audio and GPU resources.
   Preserve `connectPage()` from `@oncyber/game-runtime/page` in `src/host.js`.
   Report progress, draw before ready, honor the reveal and let the page
   show loading. A solo game can suspend. A live match keeps running.
4. Expose meaningful state in `inspect()`. Make `scenario.json` assert a change
   after an action and `bot.json` play the whole loop through declared input.
   Check solo play at every party size, late joins, departures and replay.

## Get feedback

Run `npm test`. With the installed SDK run `npx oncyber check --quick --json`
after edits. It reads the manifest, scenario, brief, bot and related source.
Each finding gives a code, message and topic for `npx oncyber docs <topic>`.
Exit 1 means fix the findings. Warnings are advisory. This leaves no release
report and never runs game code.

-   **Installed**. Install browser tools once with
    `npm install -D playwright && npx playwright install chromium`.
    Run `npx oncyber check` or `npm run check` in a new
    starter. Read `.oncyber/check.json` and inspect `.check/` screenshots.
-   **Repository**. Run `pnpm games:build <id>` then `pnpm games:check <id>`.
    Review `games/<id>/.check/` and `pnpm games:score <id>`.
-   Play the loop yourself. Verify the first frame, controls, device layouts,
    camera, pause and exit. Report anything you couldn't play. Allow
    `GAMES_CHECK_TIMEOUT_S=600` on machines without a GPU.

## Choose a helper

Use `npx oncyber docs --list` or open the corresponding file below. See
`docs/games/recipes.md` for host order and examples. Keep `oncyberGame()`
from `oncyber/vite` in an installed game's config. It resolves the runtime
and kits and builds with relative URLs.

-   Lifecycle and messages — `docs/games/contract.md`, `games/runtime/messages.json`.
-   Controls — `docs/games/keys-focus.md`, `docs/games/devices.md`.
-   Loading and safe HUD bounds — `docs/games/loading-and-pausing.md`, `docs/games/safe-area.md`.
-   All sound goes through `connectGameAudio` — `docs/games/sound.md`.
-   Avatar and movement — `@oncyber/avatar-kit`, `@oncyber/kit-locomotion`,
    `docs/games/avatar-kit.md`, `docs/games/locomotion.md`, `docs/games/departure.md`.
-   Party and voice — `@oncyber/game-runtime/partyLink`, `docs/games/party.md`,
    `docs/games/voice-chat.md`. For page-provided media see `docs/games/media.md`.
-   Physics — `@oncyber/kit-physics`, `docs/games/physics.md`.
-   Menus and rendering — `@oncyber/game-ui`, `@oncyber/kit-look/three`,
    `docs/games/ui-kit.md`, `docs/games/look.md`, `docs/games/painterly-flight.md`.
-   Results and saves — `@oncyber/game-runtime/results`, `@oncyber/game-runtime/saved`,
    `docs/games/results.md`, `docs/games/saved-data.md`.
-   Live editing — `@oncyber/game-runtime/live`, `docs/games/live.md`.
-   Checks and budgets — `docs/games/good-game.md`, `docs/games/scene-profile.md`.
    Credit third-party assets per `docs/games/credits.md`.

## Sell a consumable on testnet

Declare the public recipient and products with integer cents in `game.json`.
Create one store with `connectCommerce(manifest.commerce)` from
`@oncyber/game-runtime/commerce`. Show `store.price(id)` in the existing
action. Call `store.buy(id)` once per press while idle. Grant only on
`bought: true`, once per order. Never auto-retry or ask for signatures.
Call `store.dispose()` on exit. Only an enabled, signed-in host can confirm
orders. See `docs/games/commerce.md` for lemonade, spending limits and testing.

## Share when requested

Set `ONCYBER_BASE_URL` for a preview host before signing in. For a standalone game use `npx oncyber login`, then `npx oncyber publish`
to build, check and upload an unlisted game. Review `npx oncyber health`
after visits. See `docs/games/publishing.md`. In the repository run
`pnpm games:publish <id>` last and commit both `games/<id>/` and
`frontend/public/game-builds/<id>/`. A later build clears the release report.
