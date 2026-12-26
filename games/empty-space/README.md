# Empty Space

What a new game starts from: a grid floor with the Oncyber mark on it, under
a black sky. Visitors walk, run and jump around it as their Oncyber avatars
and see everyone else at the link. Nothing else is in it, on purpose.
`npx oncyber new <id>` copies this folder, and so does
`pnpm games:new <id>` in this repository. Start with [BRIEF.md](BRIEF.md);
the rules are in [docs/games/good-game.md](../../docs/games/good-game.md).

```sh
npm ci
npm run dev                         # standalone: ?arrive, ?party=3
npm test                            # where people arrive and may walk
pnpm games:look empty-space src/world.js createWorld   # from the root: one thing alone, six views
pnpm games:publish empty-space      # from the root: build, check, release
```

| File              | What                                                            |
| ----------------- | --------------------------------------------------------------- |
| `src/world.js`    | The floor, the light, and whatever you add.                     |
| `src/rules.js`    | Where people arrive and where they may walk. Pure.              |
| `src/game.js`     | The lifecycle game: arriving, walking, avatars, leaving.        |
| `src/ui.*`        | The interface, empty: what goes over the picture, and its look. |
| `src/type.css`    | The interface's typeface, once there is one.                    |
| `src/sound.js`    | Where sounds go. None yet.                                      |
| `src/leaving.js`  | The fade around the avatar on the way back to the lobby.        |
| `src/renderer.js` | The renderer, apart so another host can replace it.             |
| `src/host.js`     | The browser host: the page bridge and every runtime helper.     |
