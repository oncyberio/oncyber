# Game purchases on the Tempo testnet

A signed-in visitor can pay for consumables from the game. Oncyber displays
the item, charges the approved price and keeps the wallet outside the frame.
This pilot uses AlphaUSD test tokens on Moderato (chain 42431). It is off by
default. Test tokens have no cash value.

## Add a counter to a game

Use a package that includes `@oncyber/game-runtime/commerce`. The game only
names a product. Oncyber owns wallet selection, funding, spending approval
and confirmation. Keep wallet libraries, signing requests and secrets out
of game code. The host must enable `NEXT_PUBLIC_GAME_COMMERCE=moderato` at
build time to process purchases.

Merge this block into the existing `game.json`. Replace the example sink with your own
testnet receiving address. The value is public.

```json
{
    "commerce": {
        "recipient": "0x000000000000000000000000000000000000dead",
        "products": {
            "lemonade": { "name": "Cold lemonade", "cents": 2 }
        }
    }
}
```

Declare 1–32 products. Each id starts with a lowercase letter and contains
up to 32 lowercase letters, digits or dashes. Names are 1–40 characters.
Prices are integers from 1 to 100 US cents. The check and the publisher
both validate this block. Publish again to change it. For games in the
repository, regenerate the catalog with `pnpm games:catalog`. Draft and
`?dev=` frames cannot use a published game's checkout.

```js
import { connectCommerce } from "@oncyber/game-runtime/commerce";
import manifest from "../game.json";

const store = connectCommerce(manifest.commerce);
// Use the existing bottle control and the game's own UI helpers.
const label = store.price("lemonade");
openBottleButton.querySelector("[data-price]").textContent = label ?? "";
openBottleButton.disabled = !label;

async function requestDrink() {
    if (!label || store.pending) return;
    const result = await store.buy("lemonade");
    if (result.bought) return openBottle(result.order);
    if (result.reason === "unavailable") showMessage("Checkout unavailable");
    if (result.reason === "failed") showMessage("Payment unconfirmed");
    // A cancelled or busy request needs no further action.
}

// Call store.dispose() in the game's dispose() hook.
```

Keep the key hint, item label and price inside the same game control.
Call `requestDrink` once from that control’s existing action, including tap
and keyboard through `bindPageKeys`. Avoid a second button or key listener.
Ignore key repeats. Keep the drink animation and inventory change behind
`bought`. Each success carries one order id. The SDK returns `busy`,
`cancelled`, `failed` or `unavailable` on other paths. Never automatically
retry a timeout. A standalone game receives no paid receipts.

## Verify before sharing

-   Run `npx oncyber check --quick --json` in the game. A price like `0.02`
    returns `path` set to `commerce.products.lemonade.cents`. Set it to `2` and rerun.
-   Test a double press, cancellation, and an unavailable host. Inventory
    should stay unchanged until a confirmed order. A check validates the
    declaration only. Test the allowance on a signed-in host below.

## Boundaries of the pilot

Checkout shows a monochrome version of the game's catalog thumbnail or
Oncyber's standard world cover when the catalog has no thumbnail. The
lemonade demo supplies a bottle as its thumbnail. Games cannot pass an
image URL with a purchase.

The game sends `purchase` with a random request id, product id and expected
price. The page checks the sending window, opaque origin, host ancestors,
foreground focus and recent user activation. It checks the price against
the host catalog and takes the recipient only from that catalog. It
acknowledges the request and sends the final `purchase-result` on a dedicated
MessagePort. The game receives no balance, wallet address, key or provider.

The page creates a fresh in-memory spending key only after a visitor chooses
a wallet. The key is unique to this account, game, release and frame visit.
The testnet faucet supplies its transaction fees. The payer grants this
spender an exact TIP-20 `approve` limit. Each `transferFromWithMemo` spends
the declared amount and includes a hash of the order id. The page requires
a successful receipt with the expected token, sender, recipient and amount.
Removing the allowance sets it to zero on chain.

Only Oncyber constructs transactions. The game cannot supply a signing
method, transaction data, token, spender, recipient override or limit.
The page rejects purchase requests with any extra fields. The owner's
only checkout transaction is an exact AlphaUSD approval for the visit's
spending key, or a zero approval to revoke. The developer's payout
address never receives a spending permission. Purchases use the spending
key, and do not prompt the owner for a transaction or a message signature.

The token contract enforces the approval. The host also tracks the limit
chosen at checkout and reduces it on each purchase. If the on-chain amount
exceeds that remaining limit, checkout blocks purchases and offers revocation.
A refresh can never enlarge the limit. An installed browser extension is
outside the control of the frame sandbox. Reject unexpected wallet prompts.

The host enforces the world and recipient binding. A game with an allowance
can request automatic purchases up to the limit. Browser activation cannot
prove which key was pressed.
The page discards the private key on departure. An unused external-wallet
approval can remain visible on chain until revoked. Transactions already
submitted can settle after a disconnect. This prototype has no durable
fulfillment ledger or recovery across devices. Keep it on testnet.

## Test in the host repository

From the repository root, with Node 22.18 or newer and the workspace installed,
run these commands.

```sh
node scripts/games/lemonade.mjs
NEXT_PUBLIC_GAME_COMMERCE=moderato pnpm dev:local
```

Sign in using the [local account](../../local-dev/README.md), then open
[/dev/lemonade](http://localhost:13000/dev/lemonade). This development
fixture uses the real game page, message bridge and wallet code. The
faucet and RPC require access to `https://rpc.moderato.tempo.xyz`.

1. Press **E** or tap **Open a bottle**. The price stays at 2¢ as you
   choose a spending limit for this visit. Tap a preset or use the arrow keys
   with the limit focused. Pick 2¢ for a single purchase. Closing checkout
   cancels the order.
2. Choose **Fund a test wallet** for a disposable wallet, or connect an
   injected wallet, switch to the testnet and use the **+** beside the balance
   to add test funds. Refresh after a manual deposit. Use test funds only.
3. Select 10¢ and choose **Allow 10¢ and buy for 2¢**. For an external wallet,
   check the amount (0.10 AlphaUSD) and the spender address in **Payment details**
   before approving.
   Decline any message signature, unlimited approval or different spender.
   The first bottle leaves 8¢. Four more presses buy four more bottles.
   The next press asks again.
4. Use **Manage** to check the balance or remove the allowance. Try leaving
   the world, reloading or switching accounts. Each starts a fresh visit.
