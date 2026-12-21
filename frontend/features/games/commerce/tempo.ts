/** Only the host reads balances or asks a visitor for wallet access. */
import { BigNumber, Contract, providers, utils, Wallet } from "ethers";
import type { Storefront } from "../../../../games/runtime/src/storefront";
import { maxAllowanceCents, spendingLimits } from "./spendingLimit";
import type { WalletConnection } from "@dapp/connect";
import { CheckoutError, FundingIssue, WalletStep } from "./checkout";
import { activityKey, saveReceipt } from "./walletActivity";
import { limitScope, worldLimit, worldPayer, type Limit } from "./worldLimit";

const RPC = "https://rpc.moderato.tempo.xyz";
const CHAIN = 42431;
const TOKEN = "0x20c0000000000000000000000000000000000001"; // AlphaUSD, 6 decimals
const UNITS = 10_000; // one cent
const abi = new utils.Interface([
    "function balanceOf(address) view returns (uint256)",
    "function allowance(address,address) view returns (uint256)",
    "function approve(address,uint256) returns (bool)",
    "function transferFromWithMemo(address,address,uint256,bytes32) returns (bool)",
    "event Transfer(address indexed from,address indexed to,uint256 amount)",
]);

/** A successful call alone is insufficient, including a token returning false. */
export function confirmsPayment(
    logs: readonly Pick<providers.Log, "address" | "topics" | "data">[],
    owner: string,
    recipient: string,
    cents: number
) {
    return logs.some((log) => {
        if (
            log.address.toLowerCase() !== TOKEN ||
            log.topics[0] !== abi.getEventTopic("Transfer")
        )
            return false;
        const { from, to, amount } = abi.parseLog(log).args;
        return from === owner && to === recipient && amount.eq(cents * UNITS);
    });
}

const network = () =>
    new providers.StaticJsonRpcProvider(
        {
            url: RPC,
            timeout: 12_000,
            throttleLimit: 1,
            // With one attempt, ethers v5 otherwise sleeps on HTTP 429 then
            // drops its status. Surface the refusal without a retry.
            throttleCallback: async () => false,
        },
        CHAIN
    );

// Read only the AlphaUSD balance of the payer selected by checkout. For a
// first visit an Ethereum login can preview its own public address. No
// extension RPC, network switch, provisioning or signature is involved.
export async function readWalletPreview(
    account: string,
    primary: string | undefined,
    shop: Storefront
) {
    const saved = await worldPayer(limitScope(account, shop, CHAIN, TOKEN));
    const payer =
        saved ??
        (primary && utils.isAddress(primary)
            ? { address: primary, external: true }
            : null);
    if (!payer) return null;
    const address = utils.getAddress(payer.address);
    const external = payer.external;
    if (
        external &&
        utils.isAddress(account) &&
        account.toLowerCase() !== address.toLowerCase()
    )
        throw changed();
    try {
        const rpc = network();
        if (Number(await rpc.send("eth_chainId", [])) !== CHAIN)
            throw changed();
        const amount: BigNumber = await new Contract(TOKEN, abi, rpc).balanceOf(
            address
        );
        return { address, external, cents: amount.div(UNITS).toNumber() };
    } catch {
        return { address, external, cents: null };
    }
}

export interface Funds {
    balance: number;
    remaining: number;
    unexpectedApproval?: boolean;
    needsFees?: boolean;
}
export interface WorldWallet {
    address: string;
    spender: string;
    external: boolean;
    read(wait?: AbortSignal): Promise<Funds>;
    fund(fees?: boolean, wait?: AbortSignal): Promise<Funds>;
    allow(cents: number): Promise<Funds>;
    charge(id: string, request: string): Promise<void>;
    dispose(): void;
}

const changed = () =>
    new CheckoutError("Wallet or network changed. Reconnect to continue.");
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function externalWallet(
    restore: boolean,
    expected: string | undefined,
    login: WalletConnection | undefined,
    signal: AbortSignal
) {
    const connected =
        login?.type === "ethereum" &&
        expected &&
        login.walletId?.toLowerCase() === expected.toLowerCase()
            ? login.eth
            : null;
    const eth =
        connected ?? (await import("@dapp/connect")).getMetamaskProvider();
    const hint = expected
        ? expected.slice(0, 6) + "…" + expected.slice(-4)
        : "your wallet";
    if (!eth)
        throw new WalletStep(
            "Check wallet again",
            "Open this page in the wallet browser for " + hint + "."
        );
    const provider = new providers.Web3Provider(eth, "any");
    let accounts = await provider.send("eth_accounts", []);
    if (signal.aborted) throw changed();
    if (!accounts?.[0] && !restore)
        accounts = await provider.send("eth_requestAccounts", []);
    if (!accounts?.[0])
        throw new WalletStep(
            "Reconnect wallet",
            "Unlock " + hint + " to continue."
        );
    if (expected && accounts[0].toLowerCase() !== expected.toLowerCase())
        throw new WalletStep(
            "Check wallet again",
            "Select the same address you used to sign in (" +
                hint +
                ") in your wallet."
        );
    const chainId = utils.hexValue(CHAIN);
    if (Number(await provider.send("eth_chainId", [])) !== CHAIN) {
        if (signal.aborted) throw changed();
        if (restore)
            throw new WalletStep(
                "Switch to Tempo testnet",
                "Use " +
                    hint +
                    " on Tempo testnet to continue. This won’t spend anything."
            );
        try {
            await provider.send("wallet_switchEthereumChain", [{ chainId }]);
        } catch (error) {
            if (error.code !== 4902 || signal.aborted) throw error;
            await provider.send("wallet_addEthereumChain", [
                {
                    chainId,
                    chainName: "Tempo Moderato",
                    nativeCurrency: { name: "USD", symbol: "USD", decimals: 6 },
                    rpcUrls: [RPC],
                    blockExplorerUrls: ["https://explore.testnet.tempo.xyz"],
                },
            ]);
        }
    }
    return {
        provider,
        eth,
        address: utils.getAddress(accounts[0]),
    };
}

/**
 * One spender per account, wallet and world. The owner grants only an
 * exact AlphaUSD limit. Keep all keys and providers outside the frame.
 */
export async function openWorldWallet(
    shop: Storefront,
    external: boolean,
    signal: AbortSignal,
    onChanged: () => void,
    options?: {
        account: string;
        restore?: boolean;
        login?: WalletConnection;
        thumbnail?: () => Promise<string | undefined>;
    }
): Promise<WorldWallet | undefined> {
    const rpc = network();
    rpc.pollingInterval = 500;
    const token = new Contract(TOKEN, abi, rpc);
    const recipient = utils.getAddress(shop.recipient);
    if (signal.aborted) throw changed();
    const vault =
        options &&
        (await worldLimit(limitScope(options.account, shop, CHAIN, TOKEN)));
    const saved = vault?.value;
    const primary =
        options && utils.isAddress(options.account)
            ? options.account
            : undefined;
    if (options?.restore && !saved) {
        if (!primary) return;
        external = true;
    }
    if (saved) {
        if (
            !Number.isSafeInteger(saved.remaining) ||
            saved.remaining < 0 ||
            saved.remaining > maxAllowanceCents
        )
            throw new CheckoutError("Invalid limit. Recheck your wallet.");
        if (options?.restore) external = !saved.testKey;
        else if (
            external !== !saved.testKey &&
            (saved.remaining || saved.pending)
        )
            throw new CheckoutError(
                "Reconnect the original wallet and remove its allowance before switching."
            );
    }
    if (signal.aborted) throw changed();
    const connection = external
        ? await externalWallet(
              !!options?.restore,
              primary ?? (saved && !saved.testKey ? saved.owner : undefined),
              options?.login,
              signal
          )
        : null;
    if (
        connection &&
        options &&
        utils.isAddress(options.account) &&
        options.account.toLowerCase() !== connection.address.toLowerCase()
    )
        throw new CheckoutError(
            "Connect the same address you used to sign in."
        );
    if (signal.aborted) throw changed();
    const owner = connection
        ? connection.provider.getSigner(connection.address)
        : (saved?.testKey
              ? new Wallet(saved.testKey)
              : Wallet.createRandom()
          ).connect(rpc);
    const address = await owner.getAddress();
    const returning =
        saved && address === saved.owner && external === !saved.testKey;
    if (
        saved &&
        !returning &&
        (saved.remaining || saved.pending || options?.restore)
    )
        throw new CheckoutError(
            "Choose the original wallet for your Luna Luna allowance."
        );
    // A signed-in wallet can see its balance without provisioning anything.
    // A new spending key is needed only after the user asks for test funds.
    let spender = returning
        ? new Wallet(saved.spenderKey).connect(rpc)
        : external && options?.restore
        ? undefined
        : Wallet.createRandom().connect(rpc);
    // Only a checkout approval can raise this ceiling. A balance refresh or
    // an allowance edited in an extension must never increase the budget.
    let ceiling = returning ? saved.remaining : 0;
    let disposed = false;
    let uncertain = returning && saved.pending;
    const persist = async () => {
        if (!vault || !spender) return;
        const state: Limit = {
            owner: address,
            spenderKey: spender.privateKey,
            remaining: ceiling,
            pending: !!uncertain,
        };
        if (!external) state.testKey = (owner as Wallet).privateKey;
        await vault.save(state);
    };
    const assertLive = (wait?: AbortSignal) => {
        if (signal.aborted || disposed || wait?.aborted) throw changed();
    };
    async function verify() {
        assertLive();
        if (Number(await rpc.send("eth_chainId", [])) !== CHAIN)
            throw changed();
        if (connection) {
            const [chain, accounts] = await Promise.all([
                connection.provider.send("eth_chainId", []),
                connection.provider.send("eth_accounts", []),
            ]);
            if (
                Number(chain) !== CHAIN ||
                accounts[0]?.toLowerCase() !== address.toLowerCase()
            )
                throw changed();
        }
        assertLive();
    }
    async function read(wait?: AbortSignal) {
        await verify();
        assertLive(wait);
        const [balance, allowed, fees]: BigNumber[] = await Promise.all([
            token.balanceOf(address),
            spender
                ? token.allowance(address, spender.address)
                : BigNumber.from(0),
            spender ? token.balanceOf(spender.address) : BigNumber.from(0),
        ]);
        assertLive(wait);
        // Compare base units before converting to JS numbers. This also
        // handles unlimited approvals and fractions of a cent safely.
        const unexpectedApproval = !!uncertain || allowed.gt(ceiling * UNITS);
        const previous = ceiling;
        ceiling = unexpectedApproval ? 0 : allowed.div(UNITS).toNumber();
        if (previous !== ceiling) await persist();
        return {
            balance: balance.div(UNITS).toNumber(),
            remaining: ceiling,
            unexpectedApproval,
            needsFees: fees.isZero(),
        };
    }
    async function faucet(to: string, wait?: AbortSignal) {
        assertLive(wait);
        await verify();
        assertLive(wait);
        const before: BigNumber = await token.balanceOf(to);
        // A slow preflight must not issue a faucet request after dismissal.
        assertLive(wait);
        // One POST per explicit request. A lost reply can still be followed
        // by a credit. Keep looking for it without submitting a second time.
        const fees = to !== address;
        const label = fees ? "fee wallet" : "wallet";
        const started = Date.now();
        type Reply = "limited" | "unavailable" | "pending" | "unknown";
        async function submitOnce(): Promise<Reply> {
            try {
                const result = await rpc.send("tempo_fundAddress", [to]);
                return result === undefined ? "unknown" : "pending";
            } catch (error) {
                // Use fixed messages only. Provider responses may include addresses,
                // arbitrary strings or the entire JSON-RPC payload.
                const code = error?.error?.code ?? error?.code;
                const status =
                    error?.status ??
                    error?.error?.status ??
                    error?.response?.status;
                if (
                    status === 429 ||
                    code === 429 ||
                    code === -32005 ||
                    /rate.limit|too many requests|retry after|cooldown|quota exceeded/i.test(
                        String(error?.message)
                    )
                )
                    return "limited";
                if (
                    code === -32601 ||
                    code === -32602 ||
                    status === 403 ||
                    /method not found|faucet disabled/i.test(
                        String(error?.message)
                    )
                )
                    return "unavailable";
                return "unknown";
            }
        }
        // A credit can land before the HTTP reply. Start checking after
        // half a second and keep listening for that same request's result.
        const reply = submitOnce();
        async function waitForReply(ms: number) {
            let timer: ReturnType<typeof setTimeout>;
            try {
                return await Promise.race([
                    reply,
                    new Promise<undefined>((resolve) => {
                        timer = setTimeout(() => resolve(undefined), ms);
                    }),
                ]);
            } finally {
                clearTimeout(timer);
            }
        }
        let reason = await waitForReply(500);
        const cutoff = started + 35000;
        let checks = 0;
        do {
            assertLive(wait);
            try {
                if ((await token.balanceOf(to)).gt(before)) return;
                checks++;
            } catch {
                /* A failed read is not proof of an unfunded wallet. */
            }
            assertLive(wait);
            if (
                reason === "limited" ||
                reason === "unavailable" ||
                Date.now() >= cutoff
            )
                break;
            const interval = Date.now() - started < 6000 ? 1000 : 2500;
            // A late refusal wakes the poll for one last balance check.
            // Once settled, never race the resolved promise in a loop.
            if (reason === undefined) reason = await waitForReply(interval);
            else await delay(interval);
        } while (true);
        assertLive();
        const message =
            reason === "limited"
                ? "Tempo is rate-limiting test funds. Wait before trying again."
                : reason === "unavailable"
                ? "Tempo’s automatic faucet is unavailable."
                : !checks
                ? "Couldn’t check the " +
                  label +
                  " balance. Test funds may still arrive."
                : reason === "pending"
                ? "Waiting for AlphaUSD in the " +
                  label +
                  ". Check the balance before requesting more."
                : "Tempo didn’t confirm funding for the " +
                  label +
                  ". Funds may still arrive.";
        throw new FundingIssue(to, fees, message);
    }
    // Legacy EVM transactions also work on Moderato. Pin chain and gas
    // price explicitly: ethers v5 assumes an ETH-denominated priority fee.
    // The owner's only operation is an exact approval (or zero to revoke)
    // for this world's key. A purchase can never select the owner as signer.
    async function send(
        action: { approve: number } | { product: string; request: string }
    ) {
        assertLive();
        const signer = "approve" in action ? owner : spender;
        const data =
            "approve" in action
                ? abi.encodeFunctionData("approve", [
                      spender.address,
                      action.approve * UNITS,
                  ])
                : abi.encodeFunctionData("transferFromWithMemo", [
                      address,
                      recipient,
                      shop.products[action.product].cents * UNITS,
                      utils.id(action.request),
                  ]);
        const from = await signer.getAddress();
        const tx = { to: TOKEN, data, chainId: CHAIN, type: 0, value: 0 };
        const [gasPrice, estimate, nonce] = await Promise.all([
            rpc.getGasPrice(),
            rpc.estimateGas({ ...tx, from }),
            rpc.getTransactionCount(from, "pending"),
        ]);
        await verify();
        const populated = {
            ...tx,
            gasPrice,
            nonce,
            gasLimit: estimate.mul(125).div(100),
        };
        // Check the lifetime again immediately before broadcasting a signed
        // order. A session may have ended during fee estimation or signing.
        const sendLocal = async (key: Wallet) => {
            const signed = await key.signTransaction(populated);
            assertLive();
            return rpc.sendTransaction(signed);
        };
        // Use the extension only to present the approval and return its hash.
        // Its own polling loop can otherwise stall before our receipt timeout.
        const hash =
            signer instanceof Wallet
                ? (await sendLocal(signer)).hash
                : await signer.sendUncheckedTransaction(populated);
        if (!utils.isHexString(hash, 32))
            throw new CheckoutError(
                "Check your wallet for the last transaction."
            );
        // Keep waiting on the original hash inside the SDK's pending window.
        // A slow confirmation never triggers a second broadcast.
        const receipt = await rpc.waitForTransaction(
            hash,
            1,
            "product" in action ? 120_000 : 35_000
        );
        if (
            receipt?.status !== 1 ||
            receipt.to?.toLowerCase() !== TOKEN ||
            receipt.from?.toLowerCase() !== from.toLowerCase()
        )
            throw new CheckoutError("Payment was not confirmed.");
        return receipt;
    }
    const dispose = () => {
        disposed = true;
        signal.removeEventListener("abort", dispose);
        for (const event of ["accountsChanged", "chainChanged", "disconnect"])
            connection?.eth.removeListener?.(event, reset);
    };
    const reset = () => {
        dispose();
        onChanged();
    };
    await verify();
    if (!returning) await persist();
    assertLive();
    for (const event of ["accountsChanged", "chainChanged", "disconnect"])
        connection?.eth.on?.(event, reset);
    signal.addEventListener("abort", dispose, { once: true });
    function record(
        receipt: providers.TransactionReceipt,
        cents: number,
        product?: string
    ) {
        if (!options?.account) return;
        void saveReceipt(
            activityKey(options.account, address, shop),
            { hash: receipt.transactionHash, time: Date.now(), cents, product },
            product && !disposed ? options.thumbnail : undefined
        );
    }
    return {
        address,
        get spender() {
            return spender?.address;
        },
        external,
        read,
        dispose,
        async fund(fees = false, wait?: AbortSignal) {
            try {
                assertLive(wait);
                if (!spender) {
                    await verify();
                    assertLive(wait);
                    spender = Wallet.createRandom().connect(rpc);
                    try {
                        await persist();
                    } catch (error) {
                        spender = undefined;
                        throw error;
                    }
                }
                await faucet(fees ? spender.address : address, wait);
                assertLive(wait);
                return await read(wait);
            } catch (error) {
                if (error instanceof CheckoutError) throw error;
                throw new CheckoutError(
                    fees
                        ? "Couldn't verify test gas for Luna Luna. Refresh the balance before retrying."
                        : "Couldn't verify your AlphaUSD balance. Refresh the balance before retrying."
                );
            }
        },
        async allow(cents) {
            if (!spender)
                throw new CheckoutError("Fund test gas before approving.");
            if (
                !Number.isSafeInteger(cents) ||
                cents < 0 ||
                cents > maxAllowanceCents ||
                (cents !== 0 &&
                    !Object.values(shop.products).some((product) =>
                        spendingLimits(product.cents).includes(cents)
                    ))
            )
                throw new RangeError();
            if (cents) {
                const funds = await read();
                if (
                    uncertain ||
                    funds.balance < cents ||
                    funds.remaining ||
                    funds.unexpectedApproval
                )
                    throw new CheckoutError(
                        "Check the balance and remove any previous allowance first."
                    );
                if (funds.needsFees)
                    throw new CheckoutError(
                        "Fund the Luna Luna fee wallet before approving."
                    );
            }
            // Reserve this revision before requesting an external approval.
            await persist();
            const receipt = await send({ approve: cents });
            ceiling = cents;
            uncertain = false;
            await persist();
            const funds = await read();
            if (!funds.unexpectedApproval && funds.remaining !== cents)
                throw new CheckoutError("Check your wallet approval.");
            if (!funds.unexpectedApproval) record(receipt, cents);
            return funds;
        },
        async charge(id, request) {
            if (uncertain || !Object.hasOwn(shop.products, id))
                throw new CheckoutError(
                    "Review the last payment before continuing."
                );
            const { cents } = shop.products[id];
            if (cents > ceiling)
                throw new CheckoutError("Insufficient world allowance.");
            // Mark an attempt before broadcasting. A reload, another tab
            // or a missing receipt cannot turn it into a second transfer.
            uncertain = true;
            ceiling -= cents;
            await persist();
            const receipt = await send({ product: id, request });
            if (!confirmsPayment(receipt.logs, address, recipient, cents))
                throw new CheckoutError("No matching transfer found.");
            record(receipt, cents, id);
            uncertain = false;
            await persist();
        },
    };
}
