# Luna Luna photos

A round at the shooting gallery ends with a photo of the player. Where the
[photo shop](commerce.md#photos-from-the-shooting-gallery) is open, the
game's **Mint** button shows its price, and one payment from the Oncyber
balance puts the photo into the player's wallet as an NFT on Ethereum.
Everywhere else the page offers the labeled trial below, or nothing.

## The trial

On dev-commerce, finish a Schießbude round. Inspect the print in your
avatar's hands, then press N. On the [dev-commerce preview](https://oncyber-git-dev-commerce-oncyber.vercel.app/games/luna-luna-1987)
the guest sidebar offers Google and Ethereum sign-in. After successful
sign-in the same tab can restore the print for five minutes. Verify your
Privy wallet to check the receiving address and test ETH balance. Eligible
players can request a [starter top-up](./moments-sepolia.md). Publishing
and minting each require a separate confirmation. E drops the print and
R plays again or requests a rematch. Solo cards mark a positive personal
best as Top Score. Duel cards show the opponent’s display name and the
result. The date is local to the player when the round ends.

The host owns the dialog and routing. The simulator never signs, prompts a wallet,
uploads a photo, authorizes a spend or claims a token. Gallery scores are
client-reported and are not evidence for a real mint. The existing Tempo
checkout is separate.

## SDK

Use `connectMoments()` from `@oncyber/game-runtime/moments` during game
creation and call `dispose()` on teardown. The host advertises
`moments-ready` (wire name `oncyber:game:moments-ready`) with mode `preview` after startup, and
`off` on disconnect. Only show the NFT action while `available` is true.

Where photos are sold the mode is `ethereum` and comes with a price in
`cents`. Then `canMint` is true and `price` is ready for the button, such
as `"$2"`. Without a valid price the photo isn't offered. The game shows the
price and can't change it. `open` answers `"collected"` once the photo is
the player's: say so on the button and don't offer the same photo again.
It answers `"closed"` when the player left it, so the button stays.

```js
const moments = connectMoments();
button.textContent = moments.price ? `Mint · ${moments.price}` : "Preview NFT";
button.onclick = async () => {
    const result = await moments.open({ kind: "gallery", score, cans }, print);
    if (result === "collected") button.textContent = "Minted";
};
```

A game built with an older SDK doesn't know this mode and offers nothing.
The game can use `printTicket` on a texture without a host. The configured
[Sepolia deployment](./moments-sepolia.md) advertises `sepolia` for the guest
sign-in panel and for verified accounts after preflight. This activates
N · Mint NFT. The flag conveys no authorization. Funding, publication and
minting each require a verified session and separate user action.

From a user gesture call `open({kind:"gallery",score,cans},capture)`.
The SDK sends `moment` (wire name `oncyber:game:moment`) to the exact page origin with a
private MessagePort. A focused, visible, authorized frame can respond
to a capture request with one ImageBitmap. When the host advertises
`printedCard: true`, the SDK exposes `acceptsPrint` and the game can send
its finished 1064 × 1064 print. The date and opponent remain in the image
pixels. Older hosts and games exchange the original 1000 × 800 photo.
Reject unexpected dimensions, origins, ports and fields. Cancel on departure. The game receives only
a status. Wallet selection, ownership and signatures never cross the SDK.

## Shared versioned builds

[Versioned games](versions.md) can put the Moments SDK in the shared build
and declare `"hostFeatures": ["commerce", "moments"]` in game.json.
The approved commerce host offers the postcard over the SDK. On the ordinary
host the N action stays hidden. An isolated version link gets neither paid
checkout nor the postcard service. A shared version loads the registered
frame directly, even if its content hash happens to match the prior overlay base.

## Legacy preview isolation

The shared release must stay unchanged during review. The dev-commerce
frontend builds a small overlay using a hash-checked delta against the
published files. The game still uses that release's art, room and saves.
The game page selects the separate sandbox only for the matching hosted
Luna Luna release on that branch. A new base release disables the overlay
until the [fixture](../../scripts/games/fixtures/luna-moments/README.md)
is refreshed. No publish command or registry write is involved.
