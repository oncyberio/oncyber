# Browser world builder

Open [Build a world](/create/world) directly, from **My games** or from
the **/** menu in the lobby or on the homepage. This creates a standalone
SDK experience. Native galleries and their Studio
scripts keep their existing editing flow.

## Make a place

1. Choose a carnival, village or garden. Select an object in the viewport
   or the **Objects** list to move, repaint, turn or remove it. Select a
   wheel or carousel and choose **Ride**. **Walk** starts at the entrance.
   Drag to look and use WASD or the arrow keys. On a phone, drag the left
   side to move and the right to look. **Orbit** returns to editing.
2. Try “Make it night and add three lamps on the left”, “Line the path with lamps” or “Paint the booths blue and gold”. The browser
   recognizes complete quick edits without a model call. A signed-in
   creator with early access can ask for a more complex change like
   “Give the booths a blue and gold color scheme and put a garden beside
   the wheel”. The prompt and plan go to the configured model provider.
3. **History** restores a prior version as a new revision. The last 12
   versions are retained. A guest has one browser-local draft. Signing in
   lets you explicitly copy its latest plan into a private project.
4. **Export** downloads the SDK project. Edit `public/plan.json` with
   another agent and import that file as a new draft to return. The
   archive also contains the editable web code. Use the SDK workflow for
   arbitrary code and new assets. The editor imports only checked plans.
5. **Publish** tests arrival inside an isolated frame, then uploads the
   static build and current plan to the normal games registry. Anyone
   with the link can visit. Republishing updates the same game. Deleting
   a private project does not take down a publication. Use **My games**
   to manage those releases.

## How the builder limits model work

The server reads the relevant parts of the SDK guide and world design
guide packaged in `frontend/content/docs`. The agent emits a short JSON
edit list. The browser preview, worker, exports and SDK release share
`features/world-builder/plan.ts`. The scene generator supplies the art,
animation and ride geometry. Only the validated scene data varies per
project. There is no creator-controlled build command, package install,
shell access or script evaluation in the builder.

Edits are atomic. The checks reject unknown fields, bad IDs, overlapping
footprints, objects outside the play area, blocked arrival and unreachable
attractions. A walking grid checks routes from spawn. A weighted budget
and an object count limit bound complexity. See the scene tests for
measured draw and triangle limits on the three defaults. These checks
cannot rate the artistic quality of a scene or predict device frame rate.

The first invalid model result can trigger one repair with diagnostic
feedback. Each attempt, including recovery of a crashed worker, reserves
one request against the same daily allowance as world scripts. The server
checks eligibility again before each call. Cancelling prevents a late
result from saving, though an in-flight provider request can still cost
money. The client can reconnect to a pending job after a reload.
The agent has no publishing capability. Only a person's explicit action
starts a release. No prompt history, session token or server key belongs
in it.

## Deployment

-   Use Node 22.18+ and the workspace's pnpm. Run `pnpm install --frozen-lockfile`
    and `pnpm dev`. The frontend dev and build scripts prepare the starter
    and matching SDK under git-ignored `frontend/public/world-builder/`.
    When invoking Next directly or after changing an SDK template or scene
    during dev, run `pnpm -C frontend builder:prepare`. On hosts with a
    frontend root, include repository files outside that directory in builds.
-   Set up the ordinary Oncyber sign-in and Firestore Admin credentials.
    Deny all client access to `worldBuilderProjects`, `worldBuilderOwners`,
    `aiUsage`, `aiUsageDaily` and the AI early access list. Firestore rules
    are additive. Check for permissive wildcards. See the local emulator
    rules. A project holds its most recent snapshots and pending job.
    Each account has a private index of up to 20 projects.
-   For freeform requests set the early access list `WORLD_SCRIPTS_AI_ALLOWLIST`
    and a positive `WORLD_SCRIPTS_AI_DAILY_LIMIT` on the server (e.g. `40`). The default
    provider uses `OPENROUTER_API_KEY`. Its optional `WORLD_BUILDER_MODEL`
    overrides the shared model. To use prepaid Gray credits, see below.
    Choose a model that supports JSON object output. Try a small allowlist
    first and compare accepted edits, retries and cost in the usage ledger.
-   Set a strong server-only `CRON_SECRET`. The production cron in
    `frontend/vercel.json` dispatches up to four due jobs each minute.
    For other hosts and previews schedule authenticated GET or POST requests
    to `/api/_v2/worldBuilder/worker` with `Authorization: Bearer <CRON_SECRET>`.
    The persisted lease also covers an immediate browser dispatch. Without
    a scheduler, abandoned work may wait until the project is reopened.
-   Web publishing follows [the existing publishing settings](games/publishing.md).
    Use the local releases directory in development or the storage bucket
    with signed browser PUTs in deployment. Allow the site origin and
    the signed upload headers in storage CORS (`Content-Type`, `Content-MD5`,
    `x-goog-content-length-range` and `x-goog-if-generation-match`). Pinata uploads are unsupported.
    The reusable SDK template gets the full SDK check in CI. On each web
    publish we check the exact plan, file hashes and arrival. For a new
    custom game or modified source run the full SDK check separately.

## Prepaid Gray inference

1. Use a dedicated [Gray key](https://gray.ai/app/keys) with its own
   spend limit and a narrow model scope. Manage deposits in
   [Gray credits](https://gray.ai/app/credits). For a crypto deposit,
   verify the supported token, network and destination in the console
   each time. The builder holds no wallet keys and never initiates a
   deposit or automatic refill.
2. Store `GRAY_API_KEY` as a server secret. Run
   `pnpm -C frontend builder:gray` with the key in the environment or
   `frontend/.env.local`. It reads the key balance, spend window and
   catalog, then ranks candidates by the quoted cost for 4,000 input
   and 500 output tokens. This check sends no prompts. Confirm the
   selected model supports chat completions with JSON object output
   from a trusted host.
3. Set `WORLD_BUILDER_MODEL` to that exact ID and
   `WORLD_BUILDER_PROVIDER=gray` on the server. Start with one
   allowlisted account. Compare one accepted edit and one repair with
   [Gray activity](https://gray.ai/app/activity). No other feature is
   switched. No request falls back to another provider.

### How spending is limited

The defaults in [the example settings](../frontend/.env.example) request
[Gray flex routing with trusted hosts and price caps](https://github.com/gray-ai-dev/gray-lane/blob/main/workers/packages/routing/src/preferences.ts)
of $0.50 input and $2 output per million tokens. Check the catalog for
current rates. Each attempt checks the
[prepaid balance and key limit](https://github.com/gray-ai-dev/gray-magpie)
and leaves a $1 reserve. Missing or malformed balances stop generation.
Default local allowances are $0.02 per attempt, $0.10 per creator and
$1 across the deployment per UTC day. All are configurable. Setting
`GRAY_DAILY_USD=0` pauses Gray. Manual and quick edits remain available.

The worker budgets for the prompt's UTF-8 byte count plus 1,024 tokens
of overhead and 1,800 output tokens at the configured rate caps.
It reserves this estimate and one shared request in a Firestore
transaction before each paid call, including a repair. The editor shows
only the creator's allowance. The provider balance is private.

The server records a row in `aiUsage` per attempt and aggregates integer
millionths of a dollar in `aiUsageDaily`. Check `basis` and `budgetMicros`.
A positive reported cost settles the hold. Otherwise valid token counts
are charged to the local allowance at the price caps. An ambiguous
failure or missing usage keeps the full estimate. An interrupted worker
can leave a pending hold for that day. Reconcile against Gray activity.
Charges can exceed estimates, and other uses of the account can affect
its balance. Keep a provider-side spend limit as an independent safeguard.

## Verify

Run `pnpm -C frontend exec jest --runInBand world-builder worldBuilder worldScripts`,
`pnpm -C frontend check:tokens`, `pnpm -C frontend check:types` and
`pnpm -C frontend builder:check` with Chromium available. In an emulator,
request a build, close the tab, dispatch the worker, then reopen and verify
one saved revision. Repeat with cancellation, revoked access and a second
account. A second tab editing an older revision must reload before saving.
