// Browser-only, installed independently from the legacy viem 1 dependency.
// The game never receives wallet data. Session tokens stay in memory.
import { Accounts, Permissions, Store } from "accounts";
import { dialog } from "accounts/plugins/dialog";
import { viem } from "accounts/plugins/viem";
import { createPublicClient, http, parseAbi, parseEventLogs } from "viem";
import { tempo } from "viem/chains";
import { Scopes, Actions } from "viem/tempo";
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
const transport = () =>
    http("https://rpc.tempo.xyz", { retryCount: 0, timeout: 7000 });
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
    // All payment paths decode only the named transaction's successful
    // mainnet OUSD events. Each caller checks its own memo and terms.
    async function receipt(payment, signal) {
        guard(signal);
        const { address: owner, transaction } = payment;
        if (
            !address(owner) ||
            !hash(transaction) ||
            (await chain.getChainId()) !== CHAIN
        )
            return [];
        const r = await chain.waitForTransactionReceipt({
            hash: transaction,
            timeout: 14000,
            pollingInterval: 700,
            confirmations: 1,
            checkReplacement: false,
        });
        guard(signal);
        if (
            r.status !== "success" ||
            !hash(r.blockHash) ||
            !hash(r.transactionHash) ||
            r.transactionHash.toLowerCase() !== transaction.toLowerCase()
        )
            return [];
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
            receipt,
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
        async verify(payment, memo, signal) {
            guard(signal);
            if (!hash(memo)) return false;
            const events = await receipt(payment, signal);
            return matchesPayment(events, payment.address, memo);
        },
    };
}
