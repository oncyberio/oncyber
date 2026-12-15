# Paid Luna Luna postcards on Ethereum Sepolia

## Trial boundaries

The [existing demo](./moments.md) uses the same SDK and 3D print. Its
**Simulate mint** button performs no upload, signing, transaction or payment.
A Privy app ID and secret alone cannot enable a live trial. All registered
Google and Ethereum users are eligible after identity checks. Guests keep
the simulation. The game has no access to credentials, wallet selection,
payment requests or receipts.

A configured Oncyber page offers **N · Mint** only on the exact
[dev-commerce preview](https://oncyber-git-dev-commerce-oncyber.vercel.app/games/luna-luna-1987).
The server checks the branch, deployment environment, request origin, host,
fetch metadata, explicit header, signed Oncyber cookie and current account.
It verifies the deployed contract, issuer policy ID and price feed before
advertising the capability. Entry checks for the same deployment share one
15-second cache per worker. Identity and payment checks are never cached.

## Review and payment

1. The user opens the sidebar. Privy loads on demand. The API validates the
   [Privy access token](https://docs.privy.io/authentication/user-authentication/access-tokens)
   and compares the Google provider subject or Ethereum primary wallet with
   the Oncyber account. It requires proof of a linked parent and refuses
   ambiguous links. Wallet creation requires a separate click.
2. The visitor explicitly chooses **Publish photo to IPFS**. Oncyber checks
   the payer's Sepolia balance, reserves an attempt, validates and re-encodes
   the PNG and pins it with metadata. The cap is three attempts per account
   and 25 total per UTC day. Public pins may persist even after cancellation.
   The game supplies the image and score. They cannot prove a prize claim.
3. The server uses the [Chainlink ETH/USD feed](https://docs.chain.link/data-feeds/api-reference)
   on Ethereum mainnet in read-only mode. It requires eight decimals and
   rejects stale, future or incomplete rounds. The $2 equivalent uses test ETH
   on Sepolia. It rounds up by less than 50 wei to split the price exactly.
   A restricted Privy issuer signs only EIP-712 postcards valid for four
   minutes, bound to the contract, Sepolia, both wallets, print, score,
   amount, nonce and expiry. The issuer needs no funds.
4. **Review gas** estimates the cost. **Pay & mint** checks identity,
   destination, amount and signature again before prompting the receiving
   wallet. The verified linked parent pays through its Ethereum provider.
   Otherwise the embedded Privy wallet pays. The wallet must have Sepolia
   ETH for the quoted price plus gas. No Oncyber gas sponsorship, Tempo
   wallet, token approvals, payment delegation or mainnet signing is involved.
   A failed transaction can still consume gas.
5. [LunaMoments.sol](../../frontend/features/games/commerce/moments/sepolia/LunaMoments.sol)
   checks the exact price and final payer. It mints to the embedded address
   and forwards to the verified parent in the same call if present.
   Rejected delivery rolls back the mint and split. The same wallet and
   photo digest cannot mint twice. Check transaction verifies two confirmations,
   transfers, payment event, final ownership and URI. Closing a panel does
   not cancel a submitted transaction. Keep the explorer hash for recovery.
6. The contract credits the creator **98%** ($1.96 equivalent) and Oncyber
   **2%** ($0.04). Gas is separate. These are withdrawable balances. Anyone
   can call `withdraw(payee)` but only the credited address receives funds.
   No owner can redirect them. The creator is the Ethereum address resolved
   for rayan.eth at review, `0x76DB02500F7631d57BC2DcDCa9d4cf782b99E119`.
   Oncyber is `0xD52b58d3a0B9d19FBABC9a9Cf98ffCDcC9a8161E`.
   Reconfirm both before deployment, including control on Sepolia.

## Before a live test

- Put the existing visitor app settings `PRIVY_APP_ID` and `PRIVY_APP_SECRET`
  on the server. Review permitted origins, Google redirects, link methods,
  recovery and MFA. Never expose a secret in a public environment variable.
- Provision an unfunded, server-controlled Privy issuer restricted by
  [wallet policy](https://docs.privy.io/security/wallet-infrastructure/policy-and-controls)
  to signing the Sepolia postcard domain and type. Deny funds transfers,
  arbitrary signing and key export. Verify the policy contents independently.
  The code checks its ID. Configure `MOMENTS_ISSUER_ID`,
  `MOMENTS_ISSUER_ADDRESS` and `MOMENTS_ISSUER_POLICY`.
- Review and deploy the contract on **Sepolia only** with the issuer address
  as its sole constructor argument. Verify the runtime including immutables,
  creator, platform and issuer. Set `MOMENTS_CONTRACT`, `MOMENTS_RUNTIME_HASH`
  (keccak256 of deployed runtime), `MOMENTS_ETHEREUM_RPC` (read only),
  `MOMENTS_SEPOLIA_RPC` and a dedicated `MOMENTS_PINATA_TOKEN`.
- Verify Firestore denies direct reads and writes to `privateMomentTrials`
  and configure expiry using its `expires` field. Review provider/storage
  costs, media rights and abuse controls before enabling public access.
- Install the isolated frontend dependencies for the enabled build. The
  preview normally excludes both live entry points and uses no Privy package.
  Only set `MOMENTS_NETWORK=sepolia` on dev-commerce after the above checks.
  Verify both login paths, wallet rejection, mobile return, IPFS retrieval,
  decimals, receipts and withdrawals with test ETH. No mainnet payments.

## Offline checks

Run in the repository with Node 24 and the frontend dependencies available.
The optional lockfile isolates the wallet libraries. CI needs only production
dependencies for an enabled build (add `--omit=dev` to the first command).
The compiler emits an unsigned artifact and reproducible Solidity input.
The EVM tests exercise runtime bytecode with fixed immutables, without a
constructor deployment, real account, signature request or broadcast.

```sh
kit=frontend/features/games/commerce/moments/sepolia
npm ci --prefix "$kit" --legacy-peer-deps --ignore-scripts --no-audit --no-fund
node "$kit/compile.mjs" /tmp/LunaMoments-Paid-Sepolia.json
node --test "$kit/contract.test.mjs"
pnpm -C frontend test --runInBand --watchman=false features/games/commerce/moments
```
