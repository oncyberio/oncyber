# Game purchases on the Tempo testnet

A signed-in visitor can pay for consumables from the game. Oncyber displays
the item, charges the approved price and keeps the wallet outside the frame.
This pilot uses AlphaUSD test tokens on Moderato (chain 42431). It is off by
default. Test tokens have no cash value.

## Visit the Luna Luna pilot

Open [Luna Luna on dev-commerce](https://oncyber-git-dev-commerce-oncyber.vercel.app/games/luna-luna-1987)
and approach a lemonade stand. Press **E · Open a bottle · 2¢** or tap
the same action. There is one order per press. Other park builds keep
their original bottle behavior.

1. Guests see the item, price and Google or Ethereum sign-in in the
   sidebar. Signing in preserves the waiting order. It costs nothing.
2. **Connect external wallet** and select Tempo Moderato, or choose
   **Use browser test wallet**. If needed, **Fund my wallet** requests
   test dollars for that wallet and test gas for the separate spending
   address. **Fund test gas** only funds that address. Check the balance
   before retrying a failed request. If the automatic faucet fails, the
   panel shows which address needs funds and links to Tempo's faucet.
   Funding alone never grants a limit.
3. Tap, drag or use arrow keys to choose the Luna Luna limit. It defaults
   to 10¢ and offers one bottle, 10¢, 25¢, 50¢, $1, $5, $10, $20 and $100
   in test dollars. **Allow 10¢ and buy for 2¢** sets the
   cap and buys the first drink. Pick **2¢** for just one. Check the
   spender and amount in **Payment details** and approve in the wallet.
   Unused dollars stay in the wallet and remain spendable elsewhere.
4. After a verified transfer the avatar opens the bottle and Oncyber
   shows **You spent 2¢**. Each subsequent E press purchases directly
   while the balance and allowance cover the price. **Account → Wallet** shows
   the remaining amount and lets you revoke it. Revoke before clearing
   site data. The park keeps running while the sidebar owns input.

## Wallet in the account sidebar

Open the profile picture to see the Tempo test balance, copy the address,
refresh the balance or manage the Luna Luna allowance. The number beside
the address is the wallet's AlphaUSD balance, separate from the spending
limit. It excludes the Sepolia postcard balance. A failed read shows an
unavailable balance. Viewing the account cannot create a wallet or approve
a purchase.

Checkout reuses the signed-in Ethereum wallet when its active address
matches. A network switch, unlocking the wallet and funding each require
an explicit action. An account without an Ethereum wallet can choose one
during setup. Opening the wallet directly has no bottle order attached.

## Connecting the bottle control

The preview uses the pinned release overlay in
`scripts/games/fixtures/luna-moments/bottle.patch`. Both the page and
the isolated frame build read the commerce block from
`frontend/features/games/commerce/lemonade.json`. The page requires the
matching hosted release and preview feature flags. Only the dev-commerce
branch URL activates paid drinks in the overlay. A different release or
a draft gets no checkout.

After the [shared build migration](versions.md), the versioned park uses the
same release URL path on both branches. The SDK's `store.available` reflects
the trusted parent page's public price announcement. Only the host can
approve an order. When the host offers no checkout, the park keeps its
ordinary free bottle interaction. The hash-pinned overlay above remains a
compatibility path for the earlier release only.

For a standalone SDK integration, declare the same products in
`game.json`. This example pays a test token sink.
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

The page saves a dedicated spending key after a visitor chooses a wallet.
It is scoped to the signed-in account, Luna Luna, wallet, network, token,
recipient and catalog. The same browser and branch origin can restore it
on the next visit. Sign-out disconnects the wallet. An external wallet
must still expose the original account on the correct network to resume
without a prompt. The testnet faucet supplies the spender's transaction
fees. The payer grants an exact TIP-20 `approve` limit. Each
`transferFromWithMemo` spends the declared amount and includes a hash
of the order id. The page requires a successful receipt with the expected
token, sender, recipient and amount. Revocation sets the allowance to zero
on chain.

Only Oncyber constructs transactions. The game cannot supply a signing
method, transaction data, token, spender, recipient override or limit.
The page rejects purchase requests with any extra fields. The owner's
only checkout transaction is an exact AlphaUSD approval for this world's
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
The host saves the spending key and optional browser test wallet in
IndexedDB, encrypted with a non-exportable Web Crypto key on this origin.
It never stores an external wallet's private key. This protects against
plaintext disclosure in storage. Code running on the host origin can still
use the stored key. The token approval limits the spender's amount and
does not enforce the game identity or recipient. This is a testnet pilot.

A revision check prevents two tabs from spending the same saved limit.
An unresolved payment blocks more purchases until reviewed and revoked.
Transactions already submitted can settle after a disconnect. Clearing
storage loses the keys but cannot revoke an external wallet's authorization.
There is no durable fulfillment ledger or recovery across devices.
