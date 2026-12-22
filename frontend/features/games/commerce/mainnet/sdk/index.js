// Browser-only, installed independently from the legacy viem 1 dependency.
// Neither the account session nor the non-exportable signing key crosses
// the frame boundary or survives a reload.
import { Accounts, Permissions, Store } from "accounts";
import { dialog } from "accounts/plugins/dialog";
import { viem } from "accounts/plugins/viem";
import {
    createPublicClient,
    http,
    encodeFunctionData,
    parseAbi,
    parseEventLogs,
} from "viem";
import { tempo } from "viem/chains";
import { Scopes, Actions } from "viem/tempo";
import cashout from "./cashout.js";
import { sweep } from "./sweep.js";
import {
    ORIGIN,
    CHAIN,
    OUSD,
    RECIPIENT,
    CAP,
    PRICE,
    LIFETIME,
    exactGrant,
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
const now = () => Math.floor(Date.now() / 1000);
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
    const config = () => ({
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
    let access;
    function session() {
        if (!access || access.expires <= now()) throw Error("expired");
        return access;
    }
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
        async fund(owner, signal) {
            guard(signal);
            if (!address(owner) || same(owner, RECIPIENT))
                throw Error("account");
            const response = await direct.funding.open({
                mode: "popup",
                address: owner,
                chainId: CHAIN,
                amount: "0.10",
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
        async authorize(signal) {
            guard(signal);
            const api = keyedAccount();
            const expiry = now() + LIFETIME;
            const s = await api.dialog.signIn({
                mode: "popup",
                signal,
                accessKey: {
                    chainId: CHAIN,
                    expiry,
                    limits: [{ token: OUSD, limit: CAP }],
                    scopes: [scope(RECIPIENT)],
                },
            });
            guard(signal);
            const key = s.accessKey;
            const expires = Number(key?.keyAuthorization.expiry);
            if (
                !key ||
                !address(key.keyAuthorization.keyId) ||
                !address(key.account) ||
                (s.address && !same(s.address, key.account)) ||
                same(key.account, RECIPIENT) ||
                key.chainId !== CHAIN ||
                key.keyAuthorization.isAdmin ||
                expires > expiry ||
                !exactGrant(Permissions.fromAccessKey(key), expires, now())
            )
                throw Error("scope");
            access = {
                api,
                s,
                expires,
                address: key.account,
                keyId: key.keyAuthorization.keyId,
            };
            return { address: key.account, expires, remaining: CAP };
        },
        async spend(memo, signal) {
            guard(signal);
            const granted = session();
            const { api, s, expires, address: owner } = granted;
            if (!hash(memo) || (await chain.getChainId()) !== CHAIN)
                throw Error("network");
            const balance = await chain.readContract({
                address: OUSD,
                abi,
                functionName: "balanceOf",
                args: [owner],
            });
            if (balance <= PRICE) throw Error("funds");
            // Fixed session and no automatic retries, no silent key renewal
            // or second payment dialog if a spend hits its on-chain limit.
            const client = api.viem({ session: s, retry: false });
            const data = encodeFunctionData({
                abi,
                functionName: "transferWithMemo",
                args: [RECIPIENT, PRICE, memo],
            });
            guard(signal);
            if (
                granted !== session() ||
                document.hidden ||
                !same(client.account.address, owner)
            )
                throw Error("expired");
            const transaction = await client.sendTransaction({
                calls: [{ to: OUSD, data }],
                feeToken: OUSD,
                validBefore: Math.min(expires, now() + 30),
            });
            return { address: owner, transaction };
        },
        async remaining() {
            const { address: account, keyId } = session();
            const { remaining } = await limit(account, keyId);
            if (
                typeof remaining !== "bigint" ||
                remaining < 0 ||
                remaining > CAP
            )
                throw Error("scope");
            return remaining;
        },
        async revoke(signal) {
            guard(signal);
            const { api, keyId } = session();
            await api.dialog.revokeAccessKey({
                mode: "popup",
                accessKey: keyId,
                signal,
            });
            access = undefined;
        },
        forget() {
            access = undefined;
        },
        async verify(payment, memo, signal) {
            guard(signal);
            if (!hash(memo)) return false;
            const events = await receipt(payment, signal);
            return matchesPayment(events, payment.address, memo);
        },
    };
}
