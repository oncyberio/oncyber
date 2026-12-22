# Game commerce

For **purchases, inventory, gifts and shared goals**, start with the
[SDK and local simulator](social-sdk.md). For a **testnet bottle purchase**,
see [the original Luna Luna pilot](#visit-the-luna-luna-pilot). Neither
mode uses real money. The game can request a product by ID. Only Oncyber
can show a payment review or configure a spending limit.

## Try social commerce on a configured preview

1. Sign in to [Luna Luna](https://oncyber-git-dev-commerce-oncyber.vercel.app/games/luna-luna-1987).
   Open **Game wallet** and choose **Get $1 in test credits**. Each account
   can do this once. Signing in never creates a crypto wallet.
2. At a stand offering paid bottles, ask for a lemonade. Buy one for 2¢ or
   select **Don’t ask again for this game** and confirm 10¢ total. That
   leaves 8¢ for this game for up to 15 minutes. The limit covers eligible
   purchases across the catalog, up to $1 total. Changing the release or
   payment terms invalidates the limit. Remove it in **Game wallet**.
3. Have a second signed-in player in the same room choose **Game wallet →
   Allow gifts and tips** and confirm. Receiving starts off. Choose that
   player under **People → Send or gift**. Compare their player code with
   the one in their wallet. Send credits, buy them a gift or give them a
   giftable item from inventory. Each action needs a separate confirmation.
   A player who reconnects must be selected again.
4. Refresh the recipient's **Game wallet** to check inventory and activity.
   Credits and receiving preferences follow the account. Inventory stays
   in the game. **Limits and privacy** lets you freeze the wallet, remove
   all game allowances or set a daily spending limit. The default is $1
   per UTC day. Lowering it cancels all test credit allowances.

### Enable the sandbox on the host

-   Leave `GAME_SOCIAL_COMMERCE` blank by default. Set it to `sandbox`
    before building and on the Next.js server. Use the exact dev-commerce
    preview URL above or a local development server on loopback with
    `FIRESTORE_EMULATOR_HOST`. Other deployments, pull requests and drafts
    cannot use the API. The game needs a live registered release. The
    preview can also run the matching bundled Luna Luna branch build.
-   Use an isolated test Firestore project. Deny all direct client reads
    and writes to `gameSandboxLedger` and `gameSandboxPolicies`. Check for
    broader rules that grant access. The rules in `local-dev/firestore.rules`
    cover the emulator only. The host API authenticates a session and
    rechecks the release, publisher, prices and policy in a transaction.
-   For player transfers and challenges, run the matching arena server
    with the same test accounts and sign-in configuration. Set the same
    dedicated `GAME_ROOM_PROOF_SECRET` on both servers, using at least 32
    random bytes distinct from the sign-in key. Keep it out of the client.
    See [private game room proofs](../../multiplayer/README.md#private-game-room-proofs).
    Proofs expire within 15 seconds. The host obtains a fresh one before
    confirming a transfer. No game message can name a payout wallet.
-   A policy document at `gameSandboxPolicies/<game-id>` is optional.
    Set `disabled: true` to stop the sandbox for a game. Only an operator
    can configure `splits` or `targets` and the document's `owner` must
    equal the registered publisher. Each split has an account ID in
    `account` and a share in basis points in `bps`. The total may not
    exceed 10,000. The publisher gets the remainder.
-   With `targets: true`, the publisher can sponsor a free target challenge
    from **Game wallet**. The room checks four hits in five shots within
    15 seconds. A player can win 10¢ from the pool once per UTC day.
    This separate demo does not use Luna Luna's shooting stand or accept
    scores from games. Scripts can hit the targets. Keep payouts simulated.

### Optional testnet transfers between players

On the [configured Privy preview](#optional-privy-preview), also set
`GAME_TEMPO_TIPS=moderato`. Both players must explicitly link a Privy game
wallet in **Game wallet**. The registration lasts 24 hours. The receiver
must also allow incoming gifts and tips. The sender needs test AlphaUSD
on Moderato. Sandbox credits cannot fund a blockchain transaction.

Review the address and amount each time. Addresses and transfers are public
on the testnet. The server reserves each transfer once against a separate
daily budget capped at the lower of $1 and the selected daily limit. A
disconnect can leave a reservation pending even if the transaction went
through. Check the testnet receipt before trying again. No game allowance
can cover a player transfer.

## Original bottle checkout

With the social sandbox off, the existing pilot applies to compatible hosted
park releases. A signed-in visitor can pay for consumables from the game. Oncyber displays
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

The dev-commerce preview serves the bundled park from its own branch
room. Only the reviewed pack `80db03e81496da92` on its exact deployment
path gets the 2¢ lemonade checkout. It uses the original pilot unless the
social sandbox is configured and the player has signed in. Branch frames
inherit no minting permissions from the published park.

The earlier hosted release uses the pinned release overlay in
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
