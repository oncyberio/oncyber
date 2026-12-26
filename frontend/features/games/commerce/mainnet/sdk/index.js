// Browser-only, installed independently from the legacy viem 1 dependency.
// The game never receives wallet data. Session tokens stay in memory.
import { Accounts, Permissions, Store } from "accounts";
import { dialog } from "accounts/plugins/dialog";
import { viem } from "accounts/plugins/viem";
import { createPublicClient, http, parseAbi, parseEventLogs } from "viem";
import { tempo } from "viem/chains";
import { Scopes, Actions, Addresses } from "viem/tempo";
import { allowance } from "./allowance.js";
import cashout from "./cashout.js";
import { sweep } from "./sweep.js";
import {
    ORIGIN,
    CHAIN,
    OUSD,
    RECIPIENT,
    fundingAmount,
    matchesPayment,
    CENTS,
    same,
    hash,
    address,
} from "../terms.ts";

const abi = parseAbi([
    "function transferWithMemo(address to, uint256 amount, bytes32 memo)",
    "function balanceOf(address owner) view returns (uint256)",
    "event TransferWithMemo(address indexed from, address indexed to, uint256 amount, bytes32 indexed memo)",
]);
const feeAbi = parseAbi([
    "event Transfer(address indexed from, address indexed to, uint256 amount)",
]);
// Tempo's TIP-20 transfer_fee_post_tx emits the payer's actual spending
// net of the refund for unused gas, before any validator fee swap.
function payerFee(receipt, owner, payments) {
    if (!same(receipt.feePayer, owner) || !same(receipt.feeToken, OUSD)) return;
    const manager = Addresses.feeManager;
    const rows = parseEventLogs({
        abi: feeAbi,
        logs: receipt.logs.filter((log) => same(log.address, OUSD)),
        strict: true,
    }).filter(({ args }) => same(args.to, manager) || same(args.from, manager));
    // A second transfer or explicit reversal makes attribution ambiguous.
    if (rows.length !== 1) return;
    const fee = rows[0];
    const { args } = fee;
    const confirmed = (log) =>
        !log.removed &&
        Number.isSafeInteger(log.logIndex) &&
        log.logIndex >= 0 &&
        hash(log.transactionHash) &&
        log.transactionHash.toLowerCase() ===
            receipt.transactionHash.toLowerCase();
    if (
        confirmed(fee) &&
        payments.every(
            (log) => confirmed(log) && log.logIndex < fee.logIndex
        ) &&
        same(args.from, owner) &&
        same(args.to, manager) &&
        typeof args.amount === "bigint" &&
        args.amount > 0n
    )
        return args.amount;
}
const transport = () =>
    http("https://rpc.tempo.xyz", { retryCount: 0, timeout: 7000 });
// Seconds that every node gets to hear of a payment made at the last moment.
const settling = 10;
function guard(signal) {
    if (
        window.location.origin !== ORIGIN ||
        window !== window.top ||
        signal?.aborted
    )
        throw Error("unavailable");
}
export function openTempo() {
    guard();
    const chain = createPublicClient({
        chain: tempo,
        transport: transport(),
        cacheTime: 0,
    });
    // Publish one explicit public client for every popup. A popup posts
    // back to this exact origin, regardless of the current game route.
    const config = () => ({
        clientId: `${ORIGIN}/tempo-client.json`,
        redirectUri: `${ORIGIN}/`,
        chain: CHAIN,
        scope: "",
        accessKey: /** @type {const} */ (false),
        store: Store.memory(),
    });
    // A one-time payment can never pick up an access key from another flow.
    const direct = Accounts.create({
        ...config(),
        plugins: [dialog({ mode: "popup" })],
    });
    // Each explicit grant gets a distinct configuration, memory store and
    // signer. Neither the game nor the wallet can renew a grant on refusal.
    const keyedAccount = () =>
        Accounts.create({
            ...config(),
            plugins: [
                dialog({ mode: "popup" }),
                viem({ transport: transport(), feeToken: OUSD, retry: false }),
            ],
        });
    const scope = (to) =>
        Scopes.tip20(OUSD).transferWithMemo({ recipients: [to] });
    const limit = (account, accessKey) =>
        Actions.accessKey.getRemainingLimit(chain, {
            account,
            accessKey,
            token: OUSD,
        });
    const linked = {};
    const named = (r, transaction) =>
        hash(r.blockHash) &&
        hash(r.transactionHash) &&
        r.transactionHash.toLowerCase() === transaction.toLowerCase();
    const settled = (r, transaction) =>
        r?.status === "success" &&
        Array.isArray(r.logs) &&
        named(r, transaction);
    // All payment paths decode only the named transaction's successful
    // mainnet OUSD events. Each caller checks its own memo and terms.
    async function confirmedReceipt(payment, signal, known) {
        guard(signal);
        const { address: owner, transaction } = payment;
        if (!address(owner) || !hash(transaction)) return;
        // The network answered the payment itself with this receipt. The
        // host worked out the hash from the bytes it signed for this chain,
        // so a receipt with that hash is from this chain too.
        if (settled(known, transaction)) return known;
        const { expires } = payment;
        const late = expires && (expires + settling) * 1000 < Date.now();
        // Both operations are public reads. Start the receipt lookup on the
        // same round trip and require the correct chain before accepting it.
        const [chainId, r] = await Promise.all([
            chain.getChainId(),
            chain
                .waitForTransactionReceipt({
                    hash: transaction,
                    timeout: late ? 2000 : 14000,
                    pollingInterval: 250,
                    confirmations: 1,
                    checkReplacement: false,
                    signal,
                })
                .catch((error) => ({ error })),
        ]);
        guard(signal);
        if (chainId !== CHAIN) return;
        if (r?.error) throw (await lapsed(payment)) ? Error("lapsed") : r.error;
        if (settled(r, transaction)) return r;
        if (expires && r?.status === "reverted" && named(r, transaction))
            throw Error("reverted");
    }
    // Tempo only takes a payment before the time written into it. When a
    // block is well past that and nobody has a receipt, it never went
    // through and never will.
    async function lapsed({ transaction, expires }) {
        if (!expires) return false;
        // The block first, and only then the receipt for the last time.
        const { timestamp } = await chain.getBlock();
        if (timestamp < BigInt(expires + settling)) return false;
        return chain.getTransactionReceipt({ hash: transaction }).then(
            () => false,
            (error) => error?.name === "TransactionReceiptNotFoundError"
        );
    }
    function paymentEvents(r) {
        if (!r) return [];
        return parseEventLogs({
            abi,
            logs: r.logs.filter(
                (log) => !log.removed && same(log.address, OUSD)
            ),
            strict: true,
        });
    }
    return {
        cashout: cashout({
            chain,
            abi,
            guard,
            receipt: async (payment, signal) =>
                paymentEvents(await confirmedReceipt(payment, signal)),
            linked,
            popup: Accounts.create({
                ...config(),
                plugins: [dialog({ mode: "popup" })],
            }),
        }),
        sweep: sweep({
            chain,
            abi,
            guard,
            linked,
            keyedAccount,
            scope,
            limit,
            permissions: Permissions.fromAccessKey,
        }),
        async connect(signal) {
            guard(signal);
            // Third-party sign-in without a key only returns an address
            // when the user confirms a message. Never accept game text.
            const s = await direct.dialog.signIn({
                mode: "popup",
                accessKey: false,
                signal,
                challenge:
                    "Show my Tempo deposit address on " +
                    ORIGIN +
                    ". No payment or spending permission. Request " +
                    crypto.randomUUID(),
            });
            guard(signal);
            if (!address(s.address) || s.accessKey) throw Error("account");
            return s.address;
        },
        async fund(owner, signal, amount = "0.10") {
            guard(signal);
            if (!address(owner) || same(owner, RECIPIENT))
                throw Error("account");
            if (!fundingAmount(amount)) throw Error("amount");
            const response = await direct.funding.open({
                mode: "popup",
                address: owner,
                chainId: CHAIN,
                amount,
                token: OUSD,
                signal,
            });
            return response?.status;
        },
        async balance(owner) {
            guard();
            if (!address(owner) || (await chain.getChainId()) !== CHAIN)
                throw Error("network");
            return chain.readContract({
                address: OUSD,
                abi,
                functionName: "balanceOf",
                args: [owner],
            });
        },
        async once(memo, signal, owner) {
            guard(signal);
            if (!hash(memo)) throw Error("invalid");
            if (
                owner !== undefined &&
                (!address(owner) || same(owner, RECIPIENT))
            )
                throw Error("account");
            const payment = await direct.pay({
                account: owner,
                chainId: CHAIN,
                token: OUSD,
                amount: (CENTS / 100).toFixed(2),
                to: RECIPIENT,
                note: "Luna Luna · Cold lemonade",
                memo,
                mode: "popup",
                signal,
            });
            if (owner !== undefined && !same(owner, payment?.address))
                throw Error("unconfirmed");
            return payment;
        },
        ...allowance({ chain, abi, guard, keyedAccount, scope, limit }),
        async verify(payment, memo, signal, onFee, known, units) {
            guard(signal);
            if (!hash(memo)) return false;
            const r = await confirmedReceipt(payment, signal, known);
            const events = paymentEvents(r);
            if (!matchesPayment(events, payment.address, memo, units))
                return false;
            if (onFee) {
                try {
                    const fee = payerFee(r, payment.address, events);
                    if (fee !== undefined) onFee(fee);
                } catch {
                    // Optional fee details cannot invalidate a verified purchase.
                }
            }
            return true;
        },
    };
}
