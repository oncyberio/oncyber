# Luna Luna Moments on Ethereum Sepolia

## One park, optional collection

The dev-commerce page uses the [isolated preview](./moments.md) of the current
`luna-luna-1987` release. Other branches keep the ordinary game. The [park fixture](../../scripts/games/fixtures/luna-moments/README.md)
contains the game patch and its SDK preparation. A player who finishes a
local turn with at least one shot receives a physical print in their hands.
E drops it. R drops it and starts another round. These work without a wallet
or a commerce host.

Only an eligible Oncyber page sends the current game frame a
`moments-ready` capability with mode `sepolia`. The game then shows **N · Mint**.
It hides the action if the capability is withdrawn. While the pilot is off, the branch and the independent loopback demo
offer a simulation capability for **N · Collect**. That demo uses
fictional accounts and cannot upload, sign or transact.

The page validates the active opaque frame, trusted top-level host, focus,
activation, rate, single-use message port, dimensions and integer result.
The frame may send one 1000 × 800 bitmap and score data on request. The page
rebuilds the ticket and shows exactly what the visitor will publish. The
game receives only a status. It has no wallet SDK, address, credentials,
allowances, recipient selector, transaction API or signing powers. The Tempo
checkout and its visit limits are independent.

## Testnet pilot

1. Oncyber only considers the hosted park after sign-in. A same-origin
   preflight checks an exact origin, branch, verified account,
   server configuration, Sepolia chain ID, deployed runtime hash, sponsor
   address, relay policy membership and a minimum test ETH balance. Without
   these the game still gives out the photo. The host loads the wallet UI
   only after the visitor asks to collect.
2. The user signs in to Privy with the same Google account or external
   Ethereum wallet. This separate pilot login is intentional. The Next API
   validates the Oncyber cookie independently of the
   [Privy access token](https://docs.privy.io/authentication/user-authentication/access-tokens)
   and reads the current Privy user. It compares Google's provider subject
   from Firebase Admin or requires the primary Ethereum address as a verified
   external Privy link. A Google account with one linked Ethereum parent
   must also verify that parent in Privy. Inconsistent or ambiguous links
   block collection. Never choose a recipient by email or display name.
3. If needed, **Create my Privy wallet** explicitly requests an embedded
   Ethereum wallet. The app accepts one non-imported, non-delegated wallet
   the user can sign with. Account creation and wallet recovery settings
   are Privy app responsibilities. No automatic wallet creation on load.
4. **Publish photo to IPFS** is a separate public disclosure. The server
   rechecks delivery, limits attempts to three per account and 25 total per
   UTC day, decodes the 1064 × 1064 PNG, removes metadata and re-encodes it.
   It pins the image and JSON through [Pinata](https://docs.pinata.cloud/files/uploading-files).
   Pins may persist even if signing is declined or delivery fails. Maintain
   the pins and backups for availability. The image and score are supplied by
   the game. They are souvenirs, unsuitable as evidence for prizes or value.
5. **Sign & mint** rechecks the account. An eight-minute
   [EIP-712 approval](https://docs.privy.io/wallets/using-wallets/ethereum/sign-typed-data)
   covers chain, contract, wallet, recipient, sanitized image digest,
   metadata URI, score, cans, nonce and deadline. Oncyber checks the signature
   and atomically claims the intent in Firestore. A dedicated server wallet
   in a separate Privy app pays Sepolia gas. The transaction is zero-value,
   limited to one contract function, 450,000 gas and 15 gwei per gas. The
   maximum configured budget is 0.00675 test ETH per submission. No user
   gas, broad token approvals or payment-wallet access are requested.
6. [LunaMoments.sol](../../frontend/features/games/commerce/moments/sepolia/LunaMoments.sol)
   is an [OpenZeppelin ERC-721](https://docs.openzeppelin.com/contracts/5.x/api/token/erc721)
   restricted to Sepolia and the configured sponsor. The contract recovers
   the user's signature and mints to the embedded address. When linked, the
   same call immediately transfers to the parent. Rejected forwarding reverts
   the mint. The token ID hashes the embedded address and photo digest.
   **Check transaction** verifies two confirmations, ordered Transfer events,
   owner and URI at the receipt block before announcing success.
   If the relay response is lost, reconcile by the stored nonce and transaction
   records. A pending intent cannot send twice. Closing cannot cancel a
   submitted transaction. Pending receipt recovery across reloads is manual.

## Local development

The optional Privy dependencies use their own lockfile. A disabled build
resolves the live host and endpoint to a dependency-free 404 response and
never needs this package. For an enabled deployment, install the isolated
package before the frontend build, using the following command with
`--omit=dev` in CI. Keep the dev dependencies for local compilation and QA. The contract tests run compiled runtime
bytecode in an in-memory EVM with fixed immutable values. They use a public
test vector. They do not run a constructor deployment or broadcast.

```sh
kit=frontend/features/games/commerce/moments/sepolia
npm ci --prefix "$kit" --legacy-peer-deps --ignore-scripts --no-audit --no-fund
node "$kit/compile.mjs" /tmp/LunaMoments-Sepolia.json
node --test "$kit/contract.test.mjs"
pnpm -C frontend test --runInBand --watchman=false features/games/commerce/moments
node --test --test-concurrency=1 games/runtime/test/{contract,commerce,moments}.test.mjs
```

## Required before a real trial

Only enable `MOMENTS_NETWORK=sepolia` for a new dev-commerce build after
reviewing these items. Every signed-in Google or Ethereum account is
eligible subject to verification. Guests keep the simulator. All deployment
secrets belong in the server settings, outside the repo and browser.

- The API only accepts same-origin requests to
  `https://oncyber-git-dev-commerce-oncyber.vercel.app` in a Vercel preview
  of `dev-commerce`. It uses
  the existing verified Oncyber cookie, Firebase Admin and Firestore. Deny
  all direct client reads and writes to `privateMomentTrials`. Configure its
  `expires` TTL and verify Firestore rules in an isolated environment.
- Review Privy recovery, MFA, origin allowlisting, login methods, Google
  redirect settings, account linking and wallet permissions. The visitor app
  uses `PRIVY_APP_ID` and `PRIVY_APP_SECRET`. The API returns
  only public wallet configuration and the authenticated user's own details.
- Provide an isolated Sepolia relay with `MOMENTS_RELAY_APP_ID`,
  `MOMENTS_RELAY_SECRET`, `MOMENTS_RELAY_ID`, `MOMENTS_RELAY_ADDRESS` and
  `MOMENTS_RELAY_POLICY`. Verify the actual [policy rules](https://docs.privy.io/security/wallet-infrastructure/policy-and-controls)
  restrict that wallet to Sepolia, zero value, this contract and collect
  selector, with hard spending limits and no general signing. The code checks
  the policy ID, not the policy contents. Ensure the relay is authorized for
  the server SDK and funded only with test ETH.
- Review the contract before deployment. The test compiler is solc 0.8.34
  with OpenZeppelin 5.6.1, Cancun and 200 optimizer runs. Independently verify
  the constructor's relay address, deployed bytecode and expected chain.
  Configure `MOMENTS_CONTRACT`, `MOMENTS_RUNTIME_HASH` (keccak256 of the actual
  deployed runtime, including immutables), `MOMENTS_SEPOLIA_RPC` and a scoped
  `MOMENTS_PINATA_TOKEN`. Keep every secret on the server. Review storage,
  provider and RPC quotas and charges before enabling the trial.
- Verify one published release on both sites. Test a Google
  account and a verified linked parent, cancellation, rejected delivery,
  reload, mobile wallet return, attribution, IPFS retrieval and explorer
  receipts. The loopback demo and mocked tests cannot certify those steps.
  Never enable the pilot on production or Ethereum mainnet.
