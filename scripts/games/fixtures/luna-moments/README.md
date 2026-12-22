# Try a Luna Luna Moment

The game lives outside the platform repository. Apply these patches to the
published source identified by the preview manifest. The launcher uses the
existing Oncyber 0.2.3-chat.1 installation, aliases only the new SDK module
and bundles the same host bridge used by GamePage. It creates a loopback
Direct guest session with Summer and the lobby clips. There is no server
room, account connection, chain access, paid call or public distribution.

Run from this repository with the existing game, frontend dependencies and
Node 24. Supply a new output folder beside the game and outside a Git tree.

```sh
fixture=scripts/games/fixtures/luna-moments
node "$fixture/prepare.mjs" ../luna-luna ../luna-moments
node "$fixture/check.mjs" ../luna-moments
node --test --test-concurrency=1 ../luna-moments/tests/{batonPointer,conductStage}.test.ts
GOMAXPROCS=1 UV_THREADPOOL_SIZE=1 VIPS_CONCURRENCY=1 node --max-old-space-size=576 "$fixture/try.mjs" ../luna-moments --build
node --max-old-space-size=160 "$fixture/try.mjs" ../luna-moments
```

Open the printed local URL. Follow the path through the gate to the red
and navy Schießbude. Press E at a free lane, play and finish the round.
The first-person avatar raises the photo. Press N or tap Collect to review
the simulated destination in Oncyber. Save PNG is optional. Returning from
that panel keeps the photo in hand. E drops the print. R plays again.

The local launcher simulates checkout. The dev-commerce preview can use
Tempo test tokens for lemonade and [Sepolia for postcards](../../../../docs/games/moments-sepolia.md).

After a shared Luna Luna publish or a commerce preview rollout, check the
live release and game files with `node "$fixture/check-host.mjs"`. It makes
anonymous reads only. The page deliberately loads the plain park if the
release changes. That also removes the 2¢ prompt, custom mixer and postcards.
Refresh the preview from the new park before testing checkout again.

To refresh only the commerce preview, use the exact original published
snapshot with its dist and publication receipt. Use the prepared game with
a normal Vite build in its oncyber/dist folder. If tests live separately,
pass the original tests project as a third argument to prepare.mjs.

```sh
node "$fixture/delta.mjs" ../original/oncyber ../prepared/oncyber
```

Review the source patch and generated file hashes together. The compressed
Git delta is generated, never edited manually. It contains the differences
in the HTML entry, stylesheet, game module and capture module. It does not
include uploaded player media. Commit those hashes and the delta together.

For a quick look at the panels alone, open `/collect`, `/checkout`,
`/allowance` or `/wallet` on that same local server. Those routes use
a sample score and in-memory balances. They load no game renderer, wallet
provider or account service. The normal root route uses the real game.
On `/checkout`, **Buy for 2¢** simulates one bottle. Check **Don’t ask
again for this game** to reveal the separate limit picker. The checkbox
alone must never buy anything. Closing either view cancels the order.
`/wallet` starts before wallet selection. `/allowance` starts with 8¢
left and lets you test removal.

Use `--check-panels` on the server command to verify the separate preview
bundle without starting a server. Pass `--port=58939` to reuse a free port.
