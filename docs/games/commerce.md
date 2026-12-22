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
2. Choose **Use browser test wallet** or, on a configured preview,
   **Use Privy game wallet**. This is a separate payer. Signing in to
   Oncyber never creates one. **Fund my wallet** requests test dollars
   from the faucet. Check the balance before retrying if a request times
   out. A top-up cannot buy an item or set a limit.
3. For one bottle, leave **Don’t ask again for this game** unchecked.
   **Buy for 2¢** confirms one payment. The next bottle asks again.
4. To opt in to automatic purchases, check the box. Choose a total limit
   from 10¢, 25¢, 50¢, $1, $5, $10, $20 or $100 in test dollars. The
   separate spending address may need **Fund test gas** first. Review
   the amount, then press **Allow 10¢ and buy for 2¢** to buy one bottle
   and leave 8¢ for Luna Luna. Closing the panel before confirmation
   cancels the order. Moving the slider never approves it.
5. After a verified transfer the avatar opens the bottle. With a limit,
   subsequent presses pay automatically while the balance and remaining
   allowance cover the price. **Account → Wallet** shows what is left.
   Choose **Remove allowance** to stop automatic purchases. Revoke before
   clearing site data. Unused funds stay in the game wallet.

## Wallet in the account sidebar

The profile menu shows the selected payer's AlphaUSD balance on Moderato.
It excludes the login wallet and the Sepolia postcard balance. A failed
read shows an unavailable balance. Viewing the account cannot create a
wallet or approve a purchase. A previously approved external wallet can
still cover its original limit and revoke it. It cannot grant a new one
or sign a one-off payment.

## Optional Privy preview

This integration uses the existing [Privy pilot](moments-sepolia.md) on
the approved dev-commerce preview origin. Its server must pass the existing
account and application checks. Set `PRIVY_GAME_WALLET=moderato` there
to offer the wallet. Privy sign-in uses the same verified Oncyber identity.
Automatic creation at login is off. Only an explicit wallet choice can
create an embedded account. Restoring a saved payer never initiates a login
or creates a replacement. A linked sign-in address cannot be the payer.

Fiat funding is off by default. The pinned Privy React SDK (3.53.1)
exposes experimental `useAddFunds` for dashboard-enabled onramps, including
Stripe where supported. This does **not** establish that a provider supports
AlphaUSD on Moderato. Leave `PRIVY_GAME_ONRAMP` unset unless Privy and the
provider confirm a sandbox route for that exact asset, network and app.
Eligibility, minimums, identity checks and payment methods depend on the
provider and region.

Only `PRIVY_GAME_ONRAMP=moderato-alphausd-sandbox` with the wallet enabled
shows **Add funds with Privy · Sandbox**. It requests fiat funding in sandbox
mode to the verified embedded address on `eip155:42431` for AlphaUSD
(`0x20c0000000000000000000000000000000000001`). There is no production
route or asset fallback. Neither a submitted nor a confirmed onramp status
credits a balance locally. Checkout reads the token balance again and waits
for separate purchase confirmation. Use the faucet for this pilot.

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

A one-off order uses TIP-20 `transferWithMemo` directly from the game
wallet. No allowance or separate fee wallet funding is needed. An opt-in
limit uses an exact `approve` for a dedicated spending key. This key is
scoped to the signed-in account, Luna Luna, wallet, network, token,
recipient and catalog on this browser and origin. Sign-out disconnects
the wallet. The faucet can supply the spending key's transaction fees.
Each automatic purchase uses `transferFromWithMemo`. Both payment methods
include a hash of the order ID and require a successful receipt with the
expected token, sender, recipient and amount. Revocation sets the allowance
to zero on chain.

Only Oncyber constructs transactions. The game cannot supply a signing
method, transaction data, token, spender, recipient override or limit.
The page rejects purchase requests with any extra fields. The developer's
payout address never receives a spending permission. A new allowance stays
blocked for future orders until its first transfer succeeds. If an approval
was already submitted when checkout closed, review and revoke it in Wallet.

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
It never stores the private key of a Privy or external wallet. This protects against
plaintext disclosure in storage. Code running on the host origin can still
use the stored key. The token approval limits the spender's amount and
does not enforce the game identity or recipient. This is a testnet pilot.

A revision check prevents two tabs from spending the same saved limit.
An unresolved payment blocks more purchases until reviewed and revoked.
Transactions already submitted can settle after a disconnect. Clearing
storage loses the keys but cannot revoke an external wallet's authorization.
There is no durable fulfillment ledger or recovery across devices.
