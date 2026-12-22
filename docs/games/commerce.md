# Game commerce

[Luna Luna on dev-commerce](https://oncyber-git-dev-commerce-oncyber.vercel.app/games/luna-luna-1987)
uses **real OUSD on Tempo mainnet** for lemonade. For your own games, use
the [SDK and local simulator](social-sdk.md) to test purchases, inventory,
gifts and shared goals with test credits. No game can select a network,
request a signature or provide payment data at checkout.

## Visit the Luna Luna pilot

1. Walk up to a lemonade stand. Press **E · Open a bottle · 2¢** or tap
   the same control. Guests and signed-in visitors can use checkout.
   Signing in to Oncyber does not start a Tempo session.
2. When [Privy is configured](#optional-providers-on-dev-commerce),
   signed-in players select **Continue** to open their game wallet.
   [Single sign-on](#oncyber-single-sign-on) uses the existing Oncyber
   session. Checkout never asks for a separate Privy login. Only after
   verifying the account can checkout create a wallet. With a low
   balance, checkout opens **Add funds**.
   **Add funds with Privy** shows available funding routes for OUSD on
   Tempo. Check the source, fees and destination before approving.
   You can also copy **Your Tempo address** and send OUSD on Tempo directly.
   Only a balance increase confirms that funds have arrived.
3. Guests, visitors with a restored direct allowance and builds without
   Privy use direct Tempo. Checkout has no wallet switcher. **Add funds**
   asks Tempo to confirm the account. Choose the suggested 10¢, a preset
   or a custom amount and select **Deposit OUSD**. Tempo shows supported
   networks and tokens. Use the deposit address it gives for that pair.
   After an increase, the browser remembers the requested amount for
   your signed-in account. Both flows check for incoming OUSD for up to
   90 seconds. You can also refresh manually. A deposit can arrive later.
   Check the balance before adding more. Funding never buys a drink.
4. Choose **Back to checkout**. Expand **Pay to** to review the shop
   address. **Pay 2¢** pays for one drink. A game wallet signs only that
   purchase, with up to 0.5¢ in network fees. With a direct Tempo account
   and auto-pay off, Tempo confirms the payment and sponsors the network
   fee. If offered a swap or deposit, review what you’ll spend first.
5. For repeat purchases with a direct Tempo account, turn on
   **Auto-pay in Luna Luna** and choose
   **Pay 2¢**. The 10¢ limit covers the first drink, later lemonades and
   fees. It never refills. The host rejects auto-pay fees above 0.5¢ per
   drink. The in-game count reserves that maximum for each drink, so 10¢
   covers four drinks. It shows how far the limit goes. The wallet must
   still hold enough OUSD to pay. Signed-in players
   using a direct Tempo account can keep the remaining amount across
   visits for up to seven days on the same browser. For guests or browsers
   without persistent storage the limit lasts up to 15 minutes and ends
   locally when you leave or reload. Check the duration beside the switch.
   Select the amount at the top of the game or **Account → Wallet** to
   pause or resume auto-pay. Pausing stops new automatic purchases on
   this browser. Choose **Remove allowance** and confirm in Tempo to
   revoke the key. Cancelling revocation leaves auto-pay paused. A pending
   payment may still settle. Auto cash-out has its own separate control.
6. **Stop waiting** ends the local wait. A submitted transaction can
   still settle. The host retries a missing receipt once while the order
   is open. For signed-in players with session storage, it also rechecks
   a known transaction in the same tab after a reload. This never resends
   money or fulfills a new order. If the outcome stays uncertain, Pay
   stays disabled in checkout until you review your activity. Acknowledging
   the warning never pays. Leaving before confirmation can lose the bottle.
   There is no automatic refund or cross-device recovery.

### Cash out to a personal wallet

1. Open **Account** in Luna Luna to see the OUSD balance on Tempo. This
   read uses your Oncyber session and never creates a wallet or prompts
   for a signature. An empty wallet shows **$0.00**. If the balance is
   unavailable, use the refresh button. Select **Manage wallet** to open
   wallet controls directly, or select **Wallet** on the payment receipt.
   Direct accounts use **Continue with Tempo**. The game has no wallet
   permissions.
2. Choose **Cash out**. In a browser with an injected Ethereum wallet,
   select an account you control that can receive OUSD on Tempo. Sign the
   link message there. It binds the destination to this spending account,
   preview origin and network for 30 days on this device. You can unlink
   it under **Personal wallet**. Contract wallets and pasted addresses
   are unsupported.
3. Enter an amount or choose **25%**, **50%** or **Max**. The host
   simulates the transfer and reserves a fee. Check the full address,
   network and amount. Use **Back** to edit, or **Refresh estimate**
   after a minute. Both require another review. Tempo shows the final
   terms of a direct payment. If the balance has changed and Tempo
   proposes a swap or deposit, review that separately. The receiving
   address gets OUSD on Tempo. There is no bank withdrawal or bridge.
4. Open **Activity** for the latest 12 verified purchases and cash-outs
   for this signed-in account and spending wallet on this browser. Select
   a receipt to open Tempo Explorer. Guests can use **Last transfer**.
   An interrupted transfer stays under **Check transfer** for review. If a transaction hash is missing, check wallet activity
   before dismissing the warning. A receipt check never resends funds.

**Auto cash-out** is optional for direct Tempo accounts in the game on
browsers with Web Locks. Choose a balance to keep. Review the source
account and linked destination, then approve a separate 15-minute key.
While the game is focused and checkout is closed, the host checks every
20 seconds for excess OUSD, including existing funds and new deposits.
Each transfer sends at least 0.10 OUSD and reserves up to 0.005 OUSD
for fees. The total budget is 10 OUSD including fees. The host enforces
the balance to keep. The key restricts the token, call, recipient, total
and expiry. **Stop auto cash-out** requests revocation in Tempo. Leaving
or reloading forgets the key locally. If revocation fails, the on-chain
permission lasts until expiry. No game API can enable this feature,
set a recipient or trigger a withdrawal.

### Optional providers on dev-commerce

-   Game wallets default to Oncyber’s existing Privy visitor app.
    Scope the server-only `PRIVY_APP_ID` and `PRIVY_APP_SECRET` pair to
    the Vercel preview. The same visitor may have the same embedded address
    on Sepolia and Tempo. Neither the postcard issuer nor the starter pool
    pays for purchases. Allow the preview origin in Privy and enable
    JWT authentication, Unified wallets (`privy-v2`) and Tempo support.
    Keep automatic creation on login off. Only after a signed-in visitor
    opens checkout or wallet management and confirms intent can a wallet be created.
-   Leave `PRIVY_GAME_WALLET` unset or use `tempo-mainnet`. Set `off` to
    keep only direct Tempo, or `moderato` for the test wallet. To isolate
    mainnet in another Privy app, set both `PRIVY_TEMPO_APP_ID` and
    `PRIVY_TEMPO_APP_SECRET`. A partial override disables embedded checkout.
    Rebuild after changes.
-   Enable the desired funding providers in Privy and confirm that they
    can deliver OUSD on chain 4217. The SDK requests available crypto and
    production fiat routes to the verified game wallet. Availability varies.
    Keep the app secret server-side. An embedded wallet supports individual
    purchases and cash-outs. Direct Tempo handles recurring allowances.
-   Set the server-only `GAME_TEMPO_SCREEN_KEY` to a dedicated OpenAI API
    key and rebuild to add risk screening for signed-in players. The server
    sends the action and coarse risk flags to the Responses API. Addresses,
    balances, game content and signing data stay out of model inputs. The
    model can request more review or block the action. It cannot sign or
    relax the host checks. Timeouts and the daily limit of 20 checks per
    account block the screened action. Guests and unconfigured builds use
    local checks. Screening runs at cash-out review or permission setup,
    not on every drink or transfer under an existing permission.
-   Verify each provider separately with a controlled account before
    broader rollout. Neither provider enables arbitrary smart contract
    calls, other assets, or real-money peer transfers.

### Oncyber single sign-on

[Oncyber account session key rotation](../session-rotation.md) is separate.
Keep the Oncyber session keys private to the services that verify them.

The Privy app credentials identify Oncyber to the provider. A fresh
browser needs a separate trust configuration to use its Oncyber session.
Without it, standard checkout can only reuse a Privy session that the server
verifies against the same Oncyber account. Otherwise it shows **Back to
game**. There is no fallback login or wallet picker.

For the temporary [Luna Luna wallet test](https://oncyber-git-dev-commerce-oncyber.vercel.app/games/luna-luna-1987?privyTest=1),
sign in to Oncyber with the invited primary wallet (`rayan.eth`). At the
lemonade stand press **E**, then **Continue**. The test reuses a matching
Privy session or asks you to sign in with the same wallet. A conflicting
session blocks checkout. Only the verified embedded wallet can pay.
**Pay 2¢** spends real OUSD on Tempo mainnet and network fees may apply.

Tempo requires a Unified embedded wallet. If the test says the app is
in legacy mode, check the embedded wallet settings for the Privy app
used by this preview. For an existing wallet, let Privy complete its
upgrade and verify the original address before funding. The test never
forces migration. When Privy omits signing flags, the server checks the
wallet and its owner quorum against the signed-in user. An explicit
restriction, ambiguous ownership or an additional signer blocks payment.

This link skips the publisher's live drafts, even with `&live`. On a
regular preview, loading a [live draft](live.md) disables checkout before
the draft runs. Open the wallet test link to play the published release.

The server checks the pinned admin address on every test request. The
test link selects wallet sign-in before any JWT exchange, even if a key is
configured. It never retries a failed JWT exchange with wallet sign-in.
Remove `?privyTest=1` to use standard checkout. Set
`PRIVY_GAME_PREVIEW_LOGIN=off` on `dev-commerce` and redeploy to disable
the test for everyone.

Before enabling, reconcile existing Privy users with their Oncyber accounts.
The external ID is `gameSubject(appId, account)` in
`frontend/features/games/commerce/moments/sepolia/oncyberSession.ts`.
Link that ID to the original verified Privy user. Confirm existing addresses
for both Google and wallet users, including Google-only accounts that an
email lookup might miss. The checkout rejects conflicting identities it
finds and cannot merge users or move balances. Test with existing and new
accounts before rollout.

1. Generate a dedicated P-256 key pair for this preview in a secure
   environment. In the selected Privy app, enable JWT-based authentication
   with ES256 and register the **public** verification key. Keep automatic
   wallet creation off. The issuer is
   `https://oncyber-git-dev-commerce-oncyber.vercel.app`, the audience is
   the Privy app ID and the external ID claim is `sub`.
2. In the linked Oncyber Vercel project, add the **private** PEM as a
   sensitive server-only variable on Preview → `dev-commerce` and redeploy.
   With the Vercel CLI, use
   `vercel env add PRIVY_GAME_JWT_PRIVATE_KEY preview dev-commerce --sensitive < /secure/path/private.pem`.
   Keep keys outside the repository. Never share the Oncyber session
   secret, Privy app secret or user cookies with the verifier.
3. Test in a clean browser signed into Oncyber. Open the lemonade counter
   and select **Continue**. Expect either the balance or **Add funds**
   without a login prompt. Test an existing user and confirm the original
   address before funding. A 409 on the session request means an existing
   account needs reconciliation. Stop and check the original user binding.
   Never share request bodies or response tokens when troubleshooting.

Once enabled, **Continue**, **Add funds** or **Manage wallet** starts the
exchange. The host validates the Oncyber cookie and issues a 60-second
token for this app, with the exact preview origin as issuer. Privy verifies
the token. The server then checks the returned Privy user’s verified
`custom_auth` link and the user-controlled wallet before use. Failed
exchanges cannot start another sign-in method or a direct Tempo purchase.
The login token never authorizes a purchase. A payment needs its own
confirmation.

### Mainnet boundaries

-   The build and browser restrict payment to the owned `dev-commerce`
    preview at the exact origin above and the promoted Luna Luna release.
    Set `GAME_TEMPO_MAINNET=off` and redeploy to disable new checkouts.
    Production, other branches, drafts and retained previews stay off.
-   The host pins chain 4217, OUSD
    (`0x20c0000000000000000000006a37DA5C996874BE`, six decimals), a
    20,000-unit price and merchant `0xCa24d739DE03Ac3035FD16a028A6E5b601B63040`
    in `frontend/features/games/commerce/mainnet/terms.ts`. Use a payer
    distinct from the merchant. The merchant address is never a deposit address.
-   The direct Tempo SDK uses the public [client metadata](https://oncyber-git-dev-commerce-oncyber.vercel.app/tempo-client.json)
    URL as its client ID. Serve that JSON without login or redirects.
    The only redirect URI is the exact preview origin above with a trailing
    slash. Verify both values in the Tempo window after deploying.
-   Direct one-time checkout uses the official Tempo payment window without an
    access key. Repeat checkout checks the signed Tempo access key for
    one non-renewing limit of 100,000 units and one allowed call,
    `transferWithMemo`, to that merchant on OUSD. For a remembered
    limit the host saves a non-exportable P-256 browser key in IndexedDB
    only after the first verified payment. The game receives no key,
    wallet identity or balance. Returning visits require the same Oncyber
    account, wallet and policy. The host validates the authorization and
    checks the live key, allowed calls and remaining limit with Tempo
    before reuse. A failed check requires manual review. Clearing site
    data removes local access. On-chain expiry and revocation are
    independent of page state.
-   The host requests a new 32-byte memo for each order. Fulfillment
    requires a successful mainnet receipt and a matching token event for
    the memo, sender, merchant and amount. Automatic purchases require
    recent browser activation in the focused game. The host checks again
    before signing and rejects automatic requests after five seconds, on
    focus loss or cancellation. It also checks the final OUSD call and
    maximum gas cost against the reviewed fee ceiling, remaining allowance
    and wallet balance. Browser activation cannot prove which key was pressed. A game with a grant can request
    purchases up to that grant. Use individual payments for full review.
-   This flow never authorizes gifts, peer transfers, NFT mints or other
    game items. Those experiments have separate settings and permissions.

## Try social commerce on a configured preview

Use a registered game with the social sandbox enabled. Luna Luna on
`dev-commerce` reserves its bottle counter for the mainnet pilot.

1. Sign in to the game.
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
    preview origin above or a local development server on loopback with
    `FIRESTORE_EMULATOR_HOST`. Other deployments, pull requests and drafts
    cannot use the API. The game needs a live registered release. The
    preview uses the same promoted game as production.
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

## Local Moderato bottle checkout

For local testing only, use `NEXT_PUBLIC_GAME_COMMERCE=moderato` on a
development server. A compatible promoted park release uses AlphaUSD on
Tempo Moderato (chain 42431). These test tokens have no cash value.
The following steps describe that test checkout.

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

### Test wallet in the account sidebar

The profile menu shows the selected payer's AlphaUSD balance on Moderato.
It excludes the login wallet and the Sepolia postcard balance. A failed
read shows an unavailable balance. Viewing the account cannot create a
wallet or approve a purchase. A previously approved external wallet can
still cover its original limit and revoke it. It cannot grant a new one
or sign a one-off payment.

### Optional Privy test integration

The mainnet bottle counter ignores these test options. The test integration uses the existing [Privy pilot](moments-sepolia.md) on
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

The dev-commerce preview loads Luna Luna from the publishing registry,
including the live room and save settings. New visits follow promotions
and rollbacks. The bundled dev park and retained version previews cannot
request checkout. The site and release must both support commerce.

The game's existing bottle prompt uses the SDK's `store.available` to
show the price when the parent advertises a matching catalog. The host
checks the purchase against its own mainnet terms or, for local Moderato
tests, `frontend/features/games/commerce/lemonade.json`.
Without checkout, the park keeps its free bottle interaction.
See [shared builds](versions.md) for the one pre-SDK rollback path.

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

### How the local Moderato wallet enforces test limits

A one-off test order uses TIP-20 `transferWithMemo` directly from the game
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
