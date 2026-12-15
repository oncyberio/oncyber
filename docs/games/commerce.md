# Game purchases on the Tempo testnet

A signed-in visitor can pay for consumables from the game. Oncyber displays
the item, charges the approved price and keeps the wallet outside the frame.
This pilot uses AlphaUSD test tokens on Moderato (chain 42431). It is off by
default. Test tokens have no cash value.

## Visit the Luna Luna pilot

Open [Luna Luna on dev-commerce](https://oncyber-git-dev-commerce-oncyber.vercel.app/games/luna-luna-1987)
and sign in. Face a lemonade seller and select **Cold lemonade · 2¢**.
This preview places the offer beside the seller's name. The current park
release handles its own **E** action separately. The host counts test
purchases for the visit. Buying here does not give the avatar a bottle.
Only a trusted press on the offer can start an order. Proximity, chat,
the avatar holding a bottle and requests from this release cannot spend.

1. Choose **Fund a test wallet**. The host creates a disposable wallet
   when you select this option. Alternatively, connect a browser wallet
   to the testnet and use **+** to get test tokens. The faucet and RPC
   require access to `https://rpc.moderato.tempo.xyz`.
2. Choose **Allow 10¢ and buy for 2¢**. The first order leaves 8¢. Each
   additional press costs 2¢ without another approval until the limit is
   spent. For an external wallet, verify the amount (0.10 AlphaUSD) and
   spender address in **Payment details** before approving.
3. Use **Manage** to check or revoke the allowance. A new visit, account
   change or frame reload starts with a fresh limit of zero.

The preview build turns checkout on only for the `dev-commerce` branch.
On a local development server set `NEXT_PUBLIC_GAME_COMMERCE=moderato`.
Only a hosted park release is eligible. A draft or a `?dev=` frame is not.

## Connecting the park's own bottle control

When updating the park source, use the branch's
`@oncyber/game-runtime/commerce` entry. The host must also switch
`WorldCheckout` from its temporary `offer` prop to SDK orders and
keep the approved storefront in sync with the release. Declaring products
alone does not enable checkout for any other game.

Add this declaration to the park's `game.json`. It uses a test token sink.
The host controls prices and the recipient.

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
Prices are integers from 1 to 100 US cents. The game check validates this block.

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

Test cancellation, repeated presses, an unavailable host and a confirmed
order. Award the item once per confirmed order.

## What the SDK bridge checks

The game sends `purchase` with a random request id, product id and expected
price. The page checks the sending window, opaque origin, host ancestors,
foreground focus and recent user activation. It checks the price against
the host storefront and takes the recipient only from that storefront. It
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
