# Luna Luna postcard preview

On dev-commerce, finish a Schießbude round. Inspect the print in your
avatar's hands, then press N or tap Collect. The Oncyber panel shows
**Sepolia simulation**. Switch between Google and Linked wallet to try
the two delivery paths with example addresses. Simulate mint changes only
the panel. Save PNG downloads an image locally. Closing returns focus to
the game. E drops the print and R plays again.

The host owns the dialog and routing. The simulator never signs, prompts a wallet,
uploads a photo, authorizes a spend or claims a token. Gallery scores are
client-reported and are not evidence for a real mint. The existing Tempo
checkout is separate.

## SDK

Use `connectMoments()` from `@oncyber/game-runtime/moments` during game
creation and call `dispose()` on teardown. The host advertises
`moments-ready` (wire name `oncyber:game:moments-ready`) with mode `preview` after startup, and
`off` on disconnect. Only show Collect while `available` is true.
The game can use `printTicket` on a texture without a host. A configured [Sepolia deployment](./moments-sepolia.md) can advertise
`sepolia` only after a verified Oncyber login and a successful preflight.
This activates N · Mint instead of the simulation. Neither providing a
Privy ID nor setting an app secret alone enables this mode.

From a user gesture call `open({kind:"gallery",score,cans},capture)`.
The SDK sends `moment` (wire name `oncyber:game:moment`) to the exact page origin with a
private MessagePort. A focused, visible, authorized frame can respond
to a capture request with one 1000 × 800 ImageBitmap. Reject unexpected
origins, ports and fields. Cancel on departure. The game receives only
a status. Wallet selection, ownership and signatures never cross the SDK.

## Preview isolation

The shared release must stay unchanged during review. The dev-commerce
frontend builds a small overlay using a hash-checked delta against the
published files. The game still uses that release's art, room and saves.
The game page selects the separate sandbox only for the matching hosted
Luna Luna release on that branch. A new base release disables the overlay
until the [fixture](../../scripts/games/fixtures/luna-moments/README.md)
is refreshed. No publish command or registry write is involved.
