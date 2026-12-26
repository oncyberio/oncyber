# Game commerce

[Luna Luna on dev](https://oncyber-git-dev-oncyber.vercel.app/games/luna-luna-1987)
uses **real OUSD on Tempo mainnet** for lemonade and birds. For your own
games, use the [SDK and local simulator](social-sdk.md) to test purchases,
inventory, gifts and shared goals with test credits. No game can select a
network, request a signature or provide payment data at checkout.

One preview signs payments at a time. Since December 25, 2026 that is
[`dev`](#sign-on-dev-instead-of-dev-commerce). Where the setup below says
`dev-commerce`, the same goes for `dev` while it signs.

## Checkout artwork

Give each product in `game.json` an `image` next to its name and price.
Use a PNG, JPEG or WebP path relative to the built game's `index.html`.
Both [check and publish](publishing.md) verify that the release includes
the file. Existing releases without artwork still work.

For Luna Luna, the host reads `frontend/features/games/commerce/checkoutItems.json`.
For observations, it uses the [ERC-1155 contract](https://etherscan.io/address/0xCF24e99e8706fF84F90e92e73aD644a1e17bEB45#readProxyContract)'s
image and video templates. The collectible ID is
`(sanctuary - 1) * 100 + bird`. The host inserts those two verified IDs
into fixed Birds URLs. For example, bird 44 in sanctuary 2 is
[observation 144](https://birdsspaces.nyc3.cdn.digitaloceanspaces.com/sanctuaries/2/birds/44/idle-01.webp).
Reduced motion and data saver use the still. A local portrait of the same
bird is available if the media fails. The frontend build runs
`pnpm -C frontend check:checkout-images` to check the park products,
observation templates and 100 portraits. The shooting gallery uses the
player's own photo.

## Birdwatching on the signing site

[Open Luna Luna](https://oncyber-git-dev-oncyber.vercel.app/games/luna-luna-1987).
Look at a nearby bird. **Watch** appears when the bird is near the center
of the view. Press **E** or tap **Watch**. At a bench, use **Space** to
watch without changing seats. Press **E** to leave the close-up.

With an active Luna Luna limit, the host shows a fee-inclusive dollar
estimate beside **Pay** when the bird lands. Pressing that
priced button or **O** pays for the observation immediately. Looking at
a bird is free. The price renews itself while the visitor watches. Without
an active limit, **O** opens the payment sheet for review. With a controller, **A**
observes and **B** stops watching.

Once the payment has left the wallet, the visitor can walk on. The header
says which bird is being confirmed, then shows its portrait and price under
the profile. With active auto-pay, the receipt also shows the amount left.
Coming back to that bird picks its button up where it was.
Another bird waits for the one before it.

The park receives `bird-landings` with anonymous half-metre cells for
stationary visitors, including the local player, from the room's accepted
positions. Every client uses the same ordered inputs to choose from 81
landing sites, including when more visitors are present than the camera
can render. A change of perch never changes the onchain sanctuary ID.
The contract decides the occupant. The park animates its arrival and
departure. A visitor's camera has no effect on anyone else's bird.

[Open the published game](https://oncyber-git-dev-oncyber.vercel.app/games/birdwatching).
Choose a sanctuary with the arrows. Hold **Space** or **Hold to focus**
to add a bird to your field notes for free. The illustrations are original.
The live names, locations and observation price come from [Birds](https://www.birds.app/).
Practice mode works without a wallet or a live feed.

1. Choose **Observe onchain** for a live bird and sign in. You can pay
   once with auto-pay off or enable it and set a limit up to $15.
   In Luna Luna, the same game-wallet limit covers
   lemonade, observations and swaps. The signed-in preview can remember
   the unspent amount on this browser until you spend or remove it.
   Standalone Birdwatching has its own 15-minute limit. Leaving, reloading,
   changing account or removing the standalone limit ends it.
2. Checkout gets an estimate automatically. The **+** next to **Balance**
   opens funding. Expand **Price** for the wallet, contract and exact
   amounts. Changing the limit refreshes the quote.
   Existing ETH is valued at the reviewed Chainlink ETH/USD rate. Checkout
   reserves the maximum Ethereum cost, even if the transaction costs less.
3. **Pay** approves one
   observation and, only if ETH is short,
   the quoted [Privy swap](https://docs.privy.io/wallets/actions/swap/overview)
   from Tempo OUSD to ETH at the same wallet. These are separate transactions.
   The OUSD sale amount is fixed. The estimate includes a network fee
   reserve. The rate can change at execution and actual fees may take the
   debit over the limit. The visit reconciles reported fees and counts
   delivered ETH once. If the bird moves or the observation stops, unused
   ETH stays in the wallet.
4. The wallet calls [the Birds observation contract](https://etherscan.io/token/0xcf24e99e8706ff84f90e92e73ad644a1e17beb45)
   directly because it mints to the caller. A late change may still cost
   gas. Confirmation requires the matching event and ERC-1155 mint to this
   wallet. If a receipt is pending, check its status before trying again.

On the signing site, embedded mainnet checkout accepts observation requests
from published Birdwatching release `dc6f323b2ee27d7c` and the Luna Luna
build bundled with that preview: `LUNA_DEV_RELEASE` on `dev`, the reviewed
`d4c04c9e0475c5ec` on `dev-commerce`. The park must match the exact release,
asset URL, features, room and save namespace in `lunaBirdsRelease.ts`.
Opening a retained version does not enable observations.
Lemonade and observations take turns reserving funds against one verified
game wallet. A single timer and remaining amount apply whichever purchase
comes first. A pending reservation blocks the next charge. The host still
checks separate transaction terms for each product.

The game sends `request-birds` and receives `bird-list` with public IDs,
names and availability. The park also receives the Ethereum block number
and timestamp, even when every sanctuary is empty. The host refreshes
after each Ethereum slot and on a confirmed observation. If a read fails,
paid offers disappear until the next verified list. A focused player can
send `observe-bird` with two IDs and a single private reply port. The only
replies are `closed` and `confirmed`. The host checks both implementations,
current positions and fee. The game never receives an address, signature
or permission to spend. The park can also send a private `bird-focus`
invitation to display a price. Only the host renders the priced button.
The game can cancel the invitation but cannot select a quote or sign.

Once an observation is submitted, a new occupant at the sanctuary no
longer dismisses the receipt check. Ethereum block notifications prompt
an earlier read while the regular four-second checks remain available.
Only the verified receipt and mint events can show **Collected**. It shows
from the first block that holds them and is written down one block later,
in case that block is replaced. If nobody answers when the signed
transaction is sent, the same bytes are sent again, so it can only go
through once. One that Ethereum hasn't heard of after ten minutes counts as
lost. In a world, checkout opens behind the existing profile, balance and
remaining auto-pay amount. The close button sits across from them on the
left.

The host requests a quote only for the Oncyber account's existing verified
Privy wallet. The server never submits swaps. The embedded user signer
submits an exact-input request after review. Checkout stores the reference
first. Only the original purchase can continue with the reviewed
observation after verifying the swap action, delivery, fee, balance, current
bird and transaction. The price has to hold until the swap goes out. The
observation may follow for two minutes more, because the ETH needs a block
or two to arrive. After that, after a reload or after an incomplete delivery
it takes a fresh approval. A status read that fails is asked again and
changes nothing. A bird that left before anything was sent keeps the limit.
Reopening checkout can look up a pending receipt but cannot submit another
transaction.
Keep the legacy Relay receipt reader
for pending transfers from older releases. New Birdwatching swaps require
no Relay credentials. Luna Luna uses Relay separately for inbound funding.

For inbound estimates, configure `RELAY_API_KEY` on the server. The signed-in
`/api/commerce/funding-quotes` route requests indicative prices only. Without
a key, it uses the [legacy price endpoint](https://docs.relay.link/references/api/api_guides/migrating-to-quote-v3)
until February 23, 2027. If pricing is unavailable, direct transfers and
manual USDC reviews remain available. Native assets need a fresh price.

Keep `PRIVY_TEMPO_APP_SECRET` read-only for login and wallet checks.
Privy's [read-only access list](https://docs.privy.io/basics/get-started/dashboard/app-secrets)
does not include the [swap quote POST](https://docs.privy.io/api-reference/wallets/swap/quote).
An HTTP 424 on this action means Privy explicitly reported insufficient
app secret permissions. If approved, use a separate sensitive
`PRIVY_TEMPO_SWAP_SECRET` from the same app on the trusted
`dev-commerce` preview only. Privy grants this secret full app access.
The server uses it only for quotes, after wallet verification. Without
it the quote uses the usual app credentials and fails closed if denied.
Never put the secret in a public variable, a game, or shared previews.

## Photos from the shooting gallery

A round at Luna Luna's shooting gallery ends with a photo of the player.
**Mint** opens the same sheet as the drinks, with the photo, its price and
one button. The visitor pays $2.00 from their Oncyber balance and Oncyber
mints the photo on Ethereum into their wallet: the Ethereum address they
sign in with, or the one linked to the account, otherwise their Oncyber
wallet. They need no ETH and confirm nothing twice. The payment counts as
soon as Tempo has it, and the photo follows about a minute later. A visitor
who walks on reads it in the header.

The code is in `frontend/features/games/commerce/photos/`:

-   `LunaPhotos.sol` is the collection, "Luna Luna Photos" (`LUNA87`), an
    ERC-721 with one photo per order. Its owner,
    [`0x76DB02500F7631d57BC2DcDCa9d4cf782b99E119`](https://etherscan.io/address/0x76DB02500F7631d57BC2DcDCa9d4cf782b99E119),
    decides which wallets may mint. Nobody can change or take back a photo.
-   `service.ts` takes an order from the payment to the photo. It reads both
    chains at each step, so any step can be repeated and nothing happens
    twice: a payment carries its order's number, and the collection refuses
    an order it already has.
-   `endpoint.ts` is `/api/commerce/photos`. It allows 20 photos a day for an
    account and 500 for everybody. A `GET` says whether the shop is open.

### Open the photo shop

The shop is closed until its collection exists, and creating that can't be
undone. It needs the settings of the [signing site](#sign-on-dev-instead-of-dev-commerce),
`PINATA_JWT_KEY` and a little ETH, and no setting of its own:

1. Get the owner's yes, then set `MAY_CREATE` to `true` in `settings.ts` and
   push. Without it the server never creates anything.
2. `GET /api/commerce/photos` names Oncyber's `minter`. Its key follows from
   `PRIVY_GAME_SESSION_KEY` and never leaves the server.
3. Send that address the ETH. With the next visit to the park the server
   creates the collection and opens the shop. At 0.1 gwei the collection
   takes about 0.00015 ETH and a photo 0.00002.
4. Put the collection's address into `COLLECTION` in `settings.ts` and push.
   Until then the server finds it by the minter's address. With creation
   disabled and no configured collection, discovery alone cannot open sales.

The shop closes by itself when the ETH runs low or the network gets
expensive, and opens again afterwards. A photo somebody paid for is minted
as soon as it can be. `LUNA_PHOTOS=off` closes the shop by hand.

A new `PRIVY_GAME_SESSION_KEY`, such as production's own, is another minter.
The collection's owner has to allow it with `setMinter(address, true)`
before it can mint, and can stop the old one with `false`.

`contract.test.mjs` checks the collection in an in-memory Ethereum. After a
change to the contract run `node compile.mjs` in the same folder.

## Visit the Luna Luna pilot

1. Walk up to a lemonade stand. Press **E · Open a bottle · 2¢** or tap
   the same control. Guests and signed-in visitors can pay.
   Signing in to Oncyber does not start a Tempo session.
2. When [Privy is configured](#optional-providers-on-dev-commerce),
   the first interaction opens the signed-in player's game wallet in
   the background. You can set auto-pay and choose **Pay 2¢** while
   the wallet opens. The balance shown at first may be an estimate.
   Oncyber checks the wallet and its balance before using that choice.
   [Single sign-on](#oncyber-single-sign-on) uses the existing Oncyber
   session. If asked to confirm your account after choosing **Pay 2¢**,
   complete the check. A press expires after five seconds. If it expires,
   review the purchase and choose **Pay 2¢** again.

   **Stop waiting** or **Close** cancels a choice still waiting for the
   wallet. With a low balance, choose **Add funds** or follow the funding
   prompt. Funding alone never pays for a drink.
   Tap **+** by the balance and enter an amount from $0.05 to $15.
   **From** shows the suggested wallet and currency. **Advanced** shows
   the destination, transfer details and **Receive by address**.

   The sheet prefers the connected account used to sign in. If the match
   is unclear, choose a wallet first. The browser checks the selected
   account's balances through public network endpoints. For cross-chain
   estimates, the quote service receives the sending and receiving addresses,
   currency, networks and amount. The balances stay in the browser.
   Suggestions compare the estimated fees and amount received for routes
   that can cover the transfer. Use **Change** to pick a different source.
   A manual choice stays selected as the amount changes. **Choose
   automatically** restores suggestions.

   On the signed-in Luna Luna preview, a supported browser wallet such as
   MetaMask can send OUSD directly. Choose **Connect** if prompted. Check
   the sending account, amount and destination, then **Review in MetaMask**.
   Your wallet may ask to switch to Tempo before the transfer. It must
   support Tempo, hold enough OUSD and cover the network fee. Approve
   the exact transfer in the wallet. Funding never approves future spending.
   If the wallet closed mid-transfer, check wallet activity before retrying.
   Only a balance increase confirms funds have arrived.

   **Card or another wallet** opens Privy’s separate funding flow. Choose
   the amount and method there. Check the source, fees and destination
   before approving.
3. Guests and visitors with a restored direct allowance use direct Tempo.
   The preview also uses direct Tempo when the operator explicitly disables
   game wallets. Missing credentials block embedded payments. There’s no
   wallet switcher or automatic fallback. **Add funds**
   asks Tempo to confirm the account. Choose the suggested 10¢, a preset
   or a custom amount and select **Deposit OUSD**. Tempo shows supported
   networks and tokens. Use the deposit address it gives for that pair.
   After an increase, the browser remembers the requested amount for
   your signed-in account. Both flows check for incoming OUSD for up to
   90 seconds. You can also refresh manually. A deposit can arrive later.
   Check the balance before adding more. Funding never buys a drink.

   Cross-chain funding supports USDC from Base, Solana, Arbitrum, Polygon,
   Ethereum, Optimism and Avalanche. A connected wallet can also use ETH,
   SOL, POL or AVAX where a suitable estimate is available. **Review transfer**
   [opens Relay](https://docs.relay.link/references/api/api_guides/deep-linking)
   with the source chain, currency, input amount and your Tempo address.
   The new tab may have a different wallet connected. Check the sender,
   recipient, OUSD output and fees before approving.
   A small amount may fall below the route minimum. You may receive less
   OUSD than the amount of USDC you send. Return to the game to check
   your balance. Only on-chain OUSD counts toward your available funds.
4. Choose **Back**. Expand **Price** to review the shop
   address. **Pay 2¢** pays for one drink. A game wallet signs only that
   purchase, with up to 0.5¢ in network fees. With a direct Tempo account
   and auto-pay off, Tempo confirms the payment and sponsors the network
   fee. If offered a swap or deposit, review what you’ll spend first.
5. For repeat purchases, turn on **Auto-pay in Luna Luna**. This is off
   by default. The slider starts at 7.5¢ and runs from 5¢ to $15.
   Drag for small steps near the left end and larger steps near the
   right. Tap the amount to enter a dollar limit in $0.005 steps.
   **Pay 2¢** pays for one drink and authorizes eligible
   purchases up to the selected total. Moving the slider or editing
   the amount grants no permission. Existing limits stay unchanged.

   The limit includes this drink, later lemonades and fees. In the
   signed-in Luna Luna game wallet it also includes paid observations
   and any required swaps. The bolt beside the wallet balance shows the
   remaining limit in dollars to two decimals. Tap it to manage auto-pay.
   The receipt shows the same amount while auto-pay is active.
   The host checks the exact amount on each order.
   A repeat after the 2.6-second sip stays in the game. It may briefly
   wait for the previous browser activation to expire before signing.
   The bottle comes up as you press, you can walk on with it, and it opens
   when the payment's receipt arrives. A payment that hasn't left the wallet
   five seconds after the press is called off. Nothing is spent then and the
   limit stays as it was.
   When the selected limit exceeds your balance, **Top up balance**
   suggests the difference rounded down to whole cents.
   Check the quote and edit the amount as needed. Funding is separate
   from the game budget. After funding, turn auto-pay back on and review
   your selection. A new deposit never resets or raises an active limit.

   On the signed-in Luna Luna preview, **No expiry** means a newly approved
   limit stays on this browser until spent or removed. Signing in with the
   same account and game wallet restores only the remainder. It never
   refills. Earlier visit-only limits cannot be recovered. If browser
   storage or Web Locks are unavailable, the game wallet offers a limit
   for this visit only, up to 15 minutes. Check the duration by the slider.
   Open the remaining amount beside your balance or **Manage wallet** to
   pause, resume or remove permission. The separate hosted checkout window
   only supports single purchases.

   The **+** beside your game wallet balance opens funding. During checkout,
   tap your profile to open settings. In **Wallet**, tap the **Pending**
   item to return to the same checkout. Closing checkout removes this
   shortcut. Submitted transactions can still settle.

   Signed-in players using a direct Tempo account can keep the remaining
   amount across visits for up to seven days on the same browser.
   For guests or browsers without persistent storage, the limit lasts
   up to 15 minutes and ends locally when you leave or reload.
   Check the duration below the slider.
   Select the amount at the top of the game or **Account → Wallet** to
   pause or resume auto-pay. Pausing stops new automatic purchases on
   this browser. For a direct account, choose **Remove allowance** and
   confirm in Tempo to revoke the key. Cancelling revocation leaves
   auto-pay paused. A pending payment may still settle. Auto cash-out
   has its own separate control.
6. **Stop waiting** ends the local wait. A submitted transaction can
   still settle. While the order is open the host keeps asking for its
   receipt, and hands the drink over when it comes. **Check again** asks at
   once. A game wallet's payment holds for 30 seconds on the chain's own
   clock. Once that time is up and the chain has no receipt, it can never go
   through: checkout says that nothing was spent and gives the limit back.
   A payment the chain turned down costs the network fee only.

   For signed-in players with session storage, the host also rechecks
   a known transaction in the same tab after a reload. This never resends
   money or fulfills a new order. If the outcome stays uncertain, Pay
   stays disabled in checkout until you review your activity. Acknowledging
   the warning never pays. Leaving before confirmation can lose the bottle.
   There is no automatic refund or cross-device recovery.

### Cash out to a personal wallet

1. The navbar and **Account** share the signed-in player's OUSD balance
   on Tempo. Checking it never creates a wallet or prompts for a signature.
   Balances display two decimal places. Transfers use the exact amount.
   A verified purchase shows a receipt under the profile. A separate
   fee appears beside the balance only when the receipt identifies an
   OUSD fee paid by this wallet. The amount refreshes after a
   deposit or purchase. If a read fails, use the refresh button in **Account**.
   When the preview has no app credentials, **$0.00 available in game**
   describes what can be spent while payments are paused. The wallet's
   on-chain balance is unknown in that case. Select **Manage wallet** to open
   wallet controls directly, or select **Wallet** on the payment receipt.
   Direct accounts use **Open wallet**. The game has no wallet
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

-   Tempo uses a dedicated Privy app (`cmxp5lanf003w0hjjo7n5fi7u`) with
    [Oncyber single sign-on](#oncyber-single-sign-on). Wallets and balances
    from the visitor app used for Sepolia do not carry over. Always check
    the deposit address in the current game wallet before sending OUSD.
-   Leave `PRIVY_GAME_WALLET` unset or use `tempo-mainnet`. To explicitly
    disable embedded checkout, set it to `off` and redeploy the preview.
-   Enable the desired funding providers in Privy and confirm that they
    can deliver OUSD on chain 4217. The SDK requests available crypto and
    production fiat routes to the verified game wallet. Availability varies.
    Keep the app secret server-side. An embedded wallet supports individual
    purchases, visit auto-pay and cash-outs. Only direct Tempo accounts
    can remember an allowance across visits.
-   Set the server-only `GAME_TEMPO_SCREEN_KEY` to a dedicated OpenAI API
    key and rebuild to add risk screening for signed-in players. The server
    sends the action and coarse risk flags to the Responses API. Addresses,
    balances, game content and signing data stay out of model inputs. The
    model can request more review or block the action. It cannot sign or
    relax the host checks. Timeouts and the daily limit of 20 checks per
    account block the screened action. Unconfigured builds use local
    checks. On screened builds, guests need to sign in for limits above
    10¢. Every limit above 10¢ requires explicit review of the full amount.
    Screening runs at cash-out review or permission setup,
    not on every drink or transfer under an existing permission.
-   Verify each provider separately with a controlled account before
    broader rollout. Neither provider enables arbitrary smart contract
    calls, other assets, or real-money peer transfers.

### Oncyber single sign-on

Use one Privy app across releases. In **Vercel → oncyber → oncyber**,
share two public settings between **Preview (all branches)** and **Production**.

| Variable                    | Value during the preview                              |
| --------------------------- | ----------------------------------------------------- |
| `PRIVY_TEMPO_APP_ID`        | `cmxp5lanf003w0hjjo7n5fi7u`                           |
| `PRIVY_GAME_SIGNING_ORIGIN` | `https://oncyber-git-dev-commerce-oncyber.vercel.app` |

Only **Preview → dev-commerce** gets the three sensitive values below.
Restrict pushes and deployment access to trusted operators. Anyone who can
run code with the signing key can issue wallet sessions. Keep secrets out
of shared Preview settings, development, other branches and game code.
Leave the visitor app’s `PRIVY_APP_ID` and `PRIVY_APP_SECRET` unchanged.
[Oncyber session key rotation](../session-rotation.md) is independent.

1. In Privy, open app `cmxp5lanf003w0hjjo7n5fi7u`. Allow the exact origin
   `https://oncyber-git-dev-commerce-oncyber.vercel.app`. Under
   **Wallets → Advanced**, verify TEE execution. Keep automatic wallet
   creation on login off. Signing into Oncyber or reading the balance
   must never create a wallet.
2. Generate a [read-only app secret](https://docs.privy.io/basics/get-started/dashboard/app-secrets)
   for this app. Store it directly in Vercel as sensitive
   `PRIVY_TEMPO_APP_SECRET` on the trusted branch.
3. From the repository root, with OpenSSL 3 and the Vercel CLI signed in and authorized
   to manage the project’s variables, run the one-time installer.

    ```sh
    node frontend/scripts/luna-postcard/setup-game-jwt.mjs --install
    node frontend/scripts/luna-postcard/setup-game-jwt.mjs --install-session-key
    ```

    The first command generates a P-256 key pair in memory and sends the private PEM to
    Vercel as sensitive `PRIVY_GAME_JWT_PRIVATE_KEY` for this branch.
    **Save the entire X.509 certificate** printed on success, including
    `BEGIN CERTIFICATE` and `END CERTIFICATE`. It is valid for one year.
    Schedule rotation before it expires. The installer refuses
    to replace an existing project or branch key. If a key already exists,
    check its scope and use its saved certificate. If installation status is
    uncertain, check Vercel before retrying. The second command installs
    an independent 32-byte secret as sensitive `PRIVY_GAME_SESSION_KEY`
    to bind wallet access to a login on this site.

4. Redeploy the trusted site. Verify its [JWKS endpoint](https://oncyber-git-dev-commerce-oncyber.vercel.app/api/commerce/jwks)
   returns one ES256 public key without authentication. In the same Privy
   app, open **Authentication → JWT integration**. Allow **Client-side**
   authentication, set **User ID claim** to `sub` and leave **Sub-user ID
   claim** blank. Choose **JWKS endpoint** and enter
   `https://oncyber-git-dev-commerce-oncyber.vercel.app/api/commerce/jwks`.
   Use the exact signing origin without a trailing slash as the issuer
   (`iss`) and the app ID as the audience (`aud`) if requested. Save, then
   reload the dashboard and check the provider settings persisted.

    The endpoint exports only the public coordinates of the actual signer.
    The key ID (`kid`) matches the header of each Oncyber JWT. If using
    **Public verification certificate** instead, paste the full X.509
    certificate. Never paste an Oncyber token, session secret or private key.

5. In a clean browser, sign in to Oncyber and open
   the [Luna Luna preview](https://oncyber-git-dev-commerce-oncyber.vercel.app/games/luna-luna-1987?privyTest=1).
   Press **E** at the stand. Expect a balance and the auto-pay switch,
   or **Add funds** if the verified balance is low. Close the sheet
   without pressing **Pay 2¢** for a test without spending.
   **Pay 2¢** spends real OUSD and network fees may apply.

### Test checkout from a branch

On a Vercel Preview branch containing this code, visit
`/games/luna-luna-1987?privyTest=1`. This loads the promoted park even
on `dev` or with `&live`. A [live draft](live.md), archived version,
local development frame or branch build of the game cannot take payments.

-   On the selected signing site, checkout stays in the sidebar.
-   On other Oncyber branch previews, press **E** at the stand to open
    the same review in a window on the selected site. If the browser
    blocks the window, choose **Pay 2¢**. Sign in to Oncyber there
    if needed. Check the paying account and the 2¢ charge. This uses
    real funds. Closing the window never retries a purchase.
-   The checkout gets its own account from the trusted site's cookies.
    The branch can't supply payment terms or use a saved allowance.
    It receives only success or failure. A successful result follows a
    verified receipt and lets the game dispense the drink. This browser
    message cannot serve as a server-side entitlement.

No per-branch secrets or extra Privy allowed origins are needed. The
shared settings take effect on new builds. Pull request builds, forks,
custom domains and local development are excluded from the handoff.
The query flag grants no access to a wallet.

`dev` itself is the exception to the pull request rule. While it has one
open into `main`, Vercel gives every build of `dev` that number. Its shop
stays open, because the build is still `dev` at its own address
(`pullRequestBuild` in `serverConfig.js`). Every other pull request stays
excluded, a fork's branch called `dev` included.

**How verification works.** A successful Oncyber sign-in on the selected
site sets a host-only, HttpOnly proof bound to the account and session.
On an explicit wallet action, the host checks that proof, the Oncyber
session and the app’s TEE mode before issuing a 60-second JWT.
The opaque `sub` stays the same for this app and account across releases.
Privy verifies the JWT. The host checks the returned Privy identity for
one verified `custom_auth` link matching that subject and verifies the
user-controlled wallet before use. A failed exchange never starts another
login or payment.

An embedded purchase needs confirmation unless the player has opted in
to auto-pay. The host never delegates signing to a server. Each purchase must match the approved
network, asset, payer, merchant, product, price and fee cap. The budget
reserves the maximum fee before signing. All funding sources feed the
same Tempo OUSD wallet. The host only authorizes purchases against that
wallet. Relay funding requires separate approval on the sending chain.
The game never receives source-chain permissions. A bridge cannot trigger
a purchase or refill the spending limit.

On the signing site, the Luna host stores the approved cap, exact remaining
microdollars, prepaid ETH credit, pause state, wallet address and random
revision on this browser. The signed-in `/api/commerce/luna-allowance`
route stores only a keyed commitment in the server-only Firestore ledger.
Each restore checks that commitment and reconnects to the same wallet.
Before signing, a browser lock and a Firestore transaction consume the
old revision. This prevents a second tab or a restored copy from spending an
old amount. A verified receipt lets the host save the new remainder.

The hold on the old revision runs beside the other checks, and the wallet
signs only once the server has agreed to it. The remainder is saved in the
background, so the drink doesn't wait for it. When a connection drops, the
tab asks which revision the server took and goes on from that one. A
purchase that never left the wallet gives its hold back. One that was sent
counts for the most it can cost until its receipt says how much it was.
Clearing site data or interrupting settlement can require a fresh approval.
Reloading never resumes a purchase or signs a transaction.

**Troubleshooting.** Share only the status and error code. Keep cookies,
request bodies and tokens private.

-   For `preview-login`, the visitor stays signed in. A Google account still
    signed in to this browser is confirmed unseen. Otherwise the wallet asks
    them to confirm once with the primary Ethereum wallet or Google account
    (`frontend/features/auth/confirmAccount.ts`). Sessions from before setup
    and secondary linked logins lack the host-only proof.
-   For `preview-app`, check the trusted deployment’s secret and app ID.
-   For `preview-config` or `preview-credentials`, check the branch scope,
    deployed app ID, matching secret and signing key. Redeploy after edits.
-   For `preview-jwt-disabled` or “App does not have a configured external
    auth provider”, verify the saved provider, environment and JWKS URL in
    the correct app. Privy can show `custom_jwt_auth: true` without a
    configured provider. The build checks that flag only. A signed-in
    checkout tests the actual exchange with Privy.
-   For `preview-upgrade`, verify the app reports TEE mode
    `user-controlled-server-wallets-only`. For `preview-jwt`, check the
    client-side JWT setting, ES256 public key, `sub` and allowed origin.
-   HTTP 409 indicates a conflicting account binding. Stop and check the
    verified identity in this app before funding. Checkout cannot merge
    users, change the payer or move balances between apps.

### Sign on dev instead of dev-commerce

`dev` can be the signing site too. One preview signs at a time, so this
moves payments: afterwards `dev-commerce` opens dev's checkout in a window,
like any other branch, once its code knows dev's address. On `dev` a partial
setup leaves payments off, and nothing changes until step 3. Wallet
addresses stay the same.

1. In the same Privy app, also allow the origin
   `https://oncyber-git-dev-oncyber.vercel.app`.
2. Give **Preview → dev** its own three sensitive values. Store a read-only
   app secret as `PRIVY_TEMPO_APP_SECRET`, then run:

    ```sh
    node frontend/scripts/luna-postcard/setup-game-jwt.mjs --install --dev
    node frontend/scripts/luna-postcard/setup-game-jwt.mjs --install-session-key --dev
    ```

    [Photos](#photos-from-the-shooting-gallery) need nothing more. Until
    their shop opens `dev` offers the labeled simulator. Copy `PRIVY_TEMPO_SWAP_SECRET` and
    `GAME_TEMPO_SCREEN_KEY` if they are in use.

3. Set the shared `PRIVY_GAME_SIGNING_ORIGIN` to dev's origin and redeploy
   `dev`. Its [JWKS endpoint](https://oncyber-git-dev-oncyber.vercel.app/api/commerce/jwks)
   must return one key.
4. In Privy, under **Authentication → JWT integration**, replace the JWKS
   endpoint and the issuer with dev's. Checkout cannot sign players in
   between steps 3 and 4.
5. Open
   [Luna Luna](https://oncyber-git-dev-oncyber.vercel.app/games/luna-luna-1987) on `dev`, press **E** at the stand,
   confirm it's you if asked, and compare the wallet address before funding.
6. Remove the `dev-commerce` origin in Privy, revoke its app secret and
   delete its three values in Vercel.

To go back, restore the setting and the Privy endpoint and issuer. Luna Luna
sells there from dev's own build, `LUNA_DEV_RELEASE` in `lunaBirdsRelease.ts`.
Anyone who can push to `dev` can then run code beside the signing key.

### Promote the same wallet to main

Merging the code leaves payments off on `main`. To switch deliberately,
use a short maintenance window.

1. Stage a fresh read-only app secret in Production. Run each installer
   above with `--production` to generate independent Production keys.
   Save the new certificate. Keep the selector on the preview for now.
2. Set `GAME_TEMPO_MAINNET=off` on `dev-commerce` and redeploy. Retire
   preview access in Privy, revoke the preview app secret and invalidate
   active preview sessions. Remove the three preview secrets in Vercel.
   Earlier deployments retain their build-time environment.
3. In the **same** Privy app, replace the preview verification key with
   the Production certificate. Remove the preview origin and allow
   `https://www.oncyber.com` as the origin and issuer. Keep the audience,
   `sub` claim and app ID unchanged. Never trust both signing keys.
4. Set the shared `PRIVY_GAME_SIGNING_ORIGIN` to `https://www.oncyber.com`
   and redeploy `main` to Production. If using JWKS, confirm that
   `https://www.oncyber.com/api/commerce/jwks` serves the Production key
   before switching from the Production certificate to that URL. Remove
   all trust in preview URLs before release. Verify the preview cannot sign,
   then sign in on the production site and compare the existing game
   wallet address before funding. A changed issuer must preserve the address.
5. Rebuild the previews you use for testing so they open the production
   checkout. Clear the temporary `GAME_TEMPO_MAINNET=off` override on
   `dev-commerce` only after retiring its keys. It can then test as
   an ordinary branch.

### Mainnet boundaries

-   The build, host APIs and browser restrict payment to the selected
    deployment and the promoted Luna Luna release or the reviewed
    dev-commerce bundle. Vercel must build
    `oncyberio/oncyber` at Preview → `dev-commerce`, Preview →
    [`dev`](#sign-on-dev-instead-of-dev-commerce) or Production → `main`.
    Set `GAME_TEMPO_MAINNET=off` and redeploy to disable new checkouts.
    Other branches cannot sign. They can [open a hosted review](#test-checkout-from-a-branch).
-   The host pins chain 4217, OUSD
    (`0x20c0000000000000000000006a37DA5C996874BE`, six decimals), a
    20,000-unit price and merchant `0xCa24d739DE03Ac3035FD16a028A6E5b601B63040`
    in `frontend/features/games/commerce/mainnet/terms.ts`. Use a payer
    distinct from the merchant. The merchant address is never a deposit address.
-   The direct Tempo SDK uses the public [client metadata](https://oncyber-git-dev-commerce-oncyber.vercel.app/tempo-client.json)
    URL as its client ID. Serve that JSON without login or redirects.
    The build sets the client ID and redirect URI from the selected origin.
    The redirect URI ends in a slash. Verify both values after deploying.
-   Direct one-time checkout uses the official Tempo payment window without an
    access key. Repeat checkout checks the signed Tempo access key for
    the exact non-renewing limit (50,000 through 15,000,000 units in
    steps of 5,000) and one allowed call,
    `transferWithMemo`, to that merchant on OUSD. For a remembered
    limit the host saves a non-exportable P-256 browser key in IndexedDB
    only after the first verified payment. The game receives no key,
    wallet identity or balance. Returning visits require the same Oncyber
    account, wallet and policy. The host validates the authorization and
    checks the live key, allowed calls and remaining limit with Tempo
    before reuse. A failed check requires manual review. Clearing site
    data removes local access. On-chain expiry and revocation are
    independent of page state. Legacy records with no amount are valid
    only for the original 100,000 units.
-   The host requests a new 32-byte memo for each order. Fulfillment
    requires a successful mainnet receipt and a matching token event for
    the memo, sender, merchant and amount. Automatic purchases require
    recent browser activation in the focused game. The host checks again
    before signing and rejects automatic requests after five seconds, on
    focus loss or cancellation. It also checks the final OUSD call and
    maximum gas cost against the reviewed fee ceiling, remaining allowance
    and wallet balance. Browser activation cannot prove which key was pressed. A game with a grant can request
    purchases up to that grant. Use individual payments for full review.
-   The limit's hold, the check of who is paying and the chain's own numbers
    are asked for together, and the wallet signs when all three agree. If the
    signature takes more than three seconds, the host asks who is paying
    again before it sends. The payment is sent once and never repeated. The
    same call brings its receipt back.
-   The drink signer can only pay for lemonade. Birds require the
    separate priced action described above. Other NFT mints, peer
    transfers and gifts cannot draw on this limit.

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

On the [configured Privy preview](#optional-privy-test-integration), also set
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

On the `dev` and `dev-commerce` aliases, Luna Luna uses a bundled build with
its own multiplayer room and local saves. The page and the asset API both
check the deployment ID and branch. The registry must still list an active
park whose live release declares both `commerce` and `moments`. A pause on
the park, the live release or the bundled release also stops this visit. On
`dev` the bundle can request checkout only while `dev` signs payments.
Retained version previews cannot.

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

// When the player comes within reach of the counter.
store.prepare("lemonade");

async function requestDrink() {
    if (!label || store.pending) return;
    const result = await store.buy("lemonade", { onPaying: raiseBottle });
    if (result.bought) return openBottle(result.order);
    lowerBottle();
    if (result.reason === "unavailable") showMessage("Checkout unavailable");
    if (result.reason === "failed") showMessage("Payment unconfirmed");
    // A cancelled or busy request needs no further action.
}

// Call store.dispose() in the game's dispose() hook.
```

Keep the key hint, item label and price inside the same game control.
Call `requestDrink` once from that control’s existing action, including tap
and keyboard through `bindPageKeys`. Avoid a second button or key listener.
Ignore key repeats. `onPaying` runs when the player's own limit covers the
order: bring the closed bottle up there, and lower it again if the payment
doesn't go through ([why](social-sdk.md#make-a-purchase-feel-instant)). Keep
opening it, the drink and any inventory change behind `bought`. Each success
carries one order id. The SDK returns `busy`,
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
