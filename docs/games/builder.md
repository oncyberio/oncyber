# Building a shared world in the browser

Open `/create/world` on Oncyber to lay out a walkable place. Start with a
scene, move an object, change its paint or describe an edit. Check the
entrance and walk to the main attraction after each change. Select a
wheel or carousel and choose Ride. In the SDK project, walk up to the
ride and press E or tap the ride button. Leave room to step off.

The editor checks the cost of the objects, the space between them and the
routes from the entrance. If a change fails, move one object or simplify
the scene before trying again. A smaller agent can work within these
limits by changing a few items at a time.

## Continue in a local project

Export the SDK project, unpack the ZIP and open the folder containing
`game.json`. The included SDK matches the release template. Keep
`oncyber-sdk.tgz` beside `package.json`. Use Node 22.18 or later.

```sh
npm install
npx oncyber dev
```

-   For changes you want to bring back to the browser, edit
    `public/plan.json`. Keep item ids stable. Check the allowed fields and
    values in `src/plan.ts`. Call `validatePlan` before handing the file
    back to the creator. Choose Export and then Import plan.json.
-   For custom models, interactions or movement, start with `BRIEF.md`,
    `src/scene.ts` and `src/world.js`. Keep the SDK lifecycle in
    `src/game.js` and `src/host.js`. Record new asset credits and adjust
    the scenario and bot to cover what you changed. Custom code stays
    in your local SDK project. The web editor imports only a plan.
-   Read `npx oncyber docs experience` for the walking controls and
    `npx oncyber docs world-design` for sightlines, lighting and rides.

## Check the result

```sh
npx playwright install chromium
npx oncyber check
```

Review the findings and screenshots. Test with two independent visitors
and confirm each can see the other walk, board and step off. For a local
release, review `oncyber.site` and `oncyber.id` in `package.json` before
publishing. The id may already belong to an earlier release of the same
world. Publish only with the creator's approval. Anyone with the link can
open the result.
