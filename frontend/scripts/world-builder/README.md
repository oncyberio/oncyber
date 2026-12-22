# An Oncyber world

Start with `public/plan.json`. This is the scene you can import again in
the web builder. For changes beyond the builder's controls, edit
`src/scene.ts` and `src/world.js`. Keep `src/host.js` for the connection
to the page. Update `BRIEF.md` before changing the game and keep
`scenario.json` and `bot.json` accurate.

Use Node 22.18 or newer. The archive includes the matching Oncyber SDK.
Its guides are available with `npx oncyber docs` after installation.

```sh
npm install
npx oncyber dev
```

To test the project, install the browser once if needed and run the full
check. Inspect the screenshots in `.check/` and the findings in
`.oncyber/check.json`. Test shared walks with two visitors too.

```sh
npx playwright install chromium
npx oncyber check
```

Only publish after the creator approves. Review `oncyber.id` and
`oncyber.site` in `package.json` first. Publishing may update an existing
release at that id. Anyone with the link can play the result.

```sh
npx oncyber login
npx oncyber publish
```
