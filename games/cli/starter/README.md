# %NAME%

A game for Oncyber, created with `oncyber new %ID%`. Walk to a lit lantern
before it fades. Start with `npx oncyber docs` and open a specific page
when you need it, for example `npx oncyber docs commerce`. Run
`npx oncyber docs --json` to check which imports this package includes.

```sh
npm install
npm run dev                         # try ?arrive, ?party=3 or ?round=20
npm test
npx oncyber check --quick --json    # source findings without a build
npm install -D playwright && npx playwright install chromium
npm run check                       # builds dist and runs the full checks
```

To share an unlisted game, run `npx oncyber login` and `npx oncyber publish`.

## Where to change things

| File            | What                                                            |
| --------------- | --------------------------------------------------------------- |
| `BRIEF.md`      | What the game is. Rewrite it first; the check reads it.         |
| `game.json`     | The manifest: name, listing, devices, input, party, credits.    |
| `src/world.js`  | The world: everything a visitor sees.                           |
| `src/round.js`  | The rules of a round. Pure, tested.                             |
| `src/match.js`  | Who runs a round in a party, joining, dropping, taking it over. |
| `src/game.js`   | The lifecycle game: screens, walking, drawing, leaving.         |
| `src/host.js`   | The browser host: the page bridge and every runtime helper.     |
| `src/motion.js` | The avatars' idle, walk, run and jump, generated in code.       |
| `src/sound.js`  | Every sound, synthesised.                                       |
| `scenario.json` | The lifecycle scenario the check plays.                         |
| `bot.json`      | The bot that plays a whole round through declared input.        |

The build goes to `dist/`, the check's report to `.oncyber/check.json` and
its screenshots to `.check/`. Look at the screenshots: a stage can pass with
something drawn wrongly.

The id the game is published under is `oncyber.id` in `package.json`.
