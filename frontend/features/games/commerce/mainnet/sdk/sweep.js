import { encodeFunctionData } from "viem";
import {
    CHAIN,
    OUSD,
    LIFETIME,
    hash,
    same,
    address,
    exactTransferLimit,
} from "../terms.ts";
import { excess, SWEEP_CAP, MAX_FEE, MIN_EXCESS } from "../sweep.ts";
import { currentProof, positiveUnits, proofMessage } from "../cashout.ts";
import { validateWallet } from "./cashout.js";

const now = () => Math.floor(Date.now() / 1000);

// A separate memory-only signer, never the purchase grant or a one-off popup.
export function sweep({
    chain,
    abi,
    guard,
    linked,
    keyedAccount,
    scope,
    limit,
    permissions,
}) {
    let current, opening;
    function foreground(signal) {
        guard(signal);
        if (document.hidden || !document.hasFocus()) throw Error("inactive");
    }
    function forget() {
        current = opening = undefined;
        linked.consumed = undefined;
    }
    async function start(wallet, keep, signal) {
        foreground(signal);
        const proof = linked.wallet;
        const expiry = now() + LIFETIME;
        // Link/restore has already verified this exact proof. Compare its
        // signed fields synchronously so the popup stays in the click.
        if (
            current ||
            opening ||
            !positiveUnits(keep) ||
            !currentProof(proof?.owner, proof, now()) ||
            !currentProof(proof.owner, wallet, now()) ||
            proof.signature !== wallet.signature ||
            proofMessage(proof) !== proofMessage(wallet) ||
            proof.expires <= expiry ||
            navigator.userActivation?.isActive === false
        )
            throw Error("proof");
        const { owner, address: to } = proof;
        const api = keyedAccount();
        opening = api;
        linked.consumed = undefined;
        try {
            const session = await api.dialog.signIn({
                mode: "popup",
                signal,
                accessKey: {
                    chainId: CHAIN,
                    expiry,
                    limits: [{ token: OUSD, limit: SWEEP_CAP }],
                    scopes: [scope(to)],
                },
            });
            const key = session.accessKey;
            const authorization = key?.keyAuthorization;
            const expires = Number(authorization?.expiry);
            if (
                !address(authorization?.keyId) ||
                !same(key.account, owner) ||
                (session.address && !same(session.address, owner)) ||
                authorization.isAdmin ||
                key.chainId !== CHAIN ||
                expires > expiry ||
                !exactTransferLimit(
                    permissions(key),
                    expires,
                    now(),
                    to,
                    SWEEP_CAP
                ) ||
                !(await validateWallet(owner, proof))
            )
                throw Error("scope");
            guard(signal);
            if (opening !== api || proof !== linked.wallet)
                throw Error("expired");
            const plan = Object.freeze({
                owner,
                to,
                keep,
                expires,
                remaining: SWEEP_CAP,
            });
            current = {
                api,
                session,
                keyId: authorization.keyId,
                plan,
                spent: 0n,
            };
            return plan;
        } finally {
            if (opening === api) opening = undefined;
        }
    }
    async function send(quote, signal) {
        foreground(signal);
        const granted = current;
        if (!granted || granted.busy || granted.stopped) throw Error("expired");
        // Only a freshly simulated quote consumed on this provider can sign.
        if (!quote || linked.consumed !== quote || !Object.isFrozen(quote))
            throw Error("scope");
        linked.consumed = undefined;
        const { plan, api, session, keyId } = granted;
        const { owner, to, expires } = plan;
        const validBefore = Math.min(expires, quote.expires, now() + 30);
        if (
            !same(quote.owner, owner) ||
            !same(quote.to, to) ||
            !hash(quote.memo) ||
            !positiveUnits(quote.units) ||
            quote.units < MIN_EXCESS ||
            !positiveUnits(quote.fee) ||
            quote.fee > MAX_FEE ||
            !Number.isSafeInteger(validBefore) ||
            validBefore <= now() + 2
        )
            throw Error("scope");
        granted.busy = true;
        try {
            if ((await chain.getChainId()) !== CHAIN) throw Error("network");
            const client = api.viem({ session, retry: false });
            if (
                client.chain?.id !== CHAIN ||
                client.account?.type !== "local" ||
                client.account.source !== "accessKey" ||
                !same(client.account.accessKeyAddress, keyId) ||
                !same(client.account.address, owner)
            )
                throw Error("account");
            const data = encodeFunctionData({
                abi,
                functionName: "transferWithMemo",
                args: [to, quote.units, quote.memo],
            });
            // Prepare with the real key authorization. Rebuild the call from
            // host terms and copy only the bounded gas fields from the fill.
            const tx = () => ({
                calls: [{ to: OUSD, data }],
                feeToken: OUSD,
                validBefore,
            });
            const {
                gas,
                maxFeePerGas,
                maxPriorityFeePerGas = 0n,
            } = await client.prepareTransactionRequest(tx());
            if (
                !positiveUnits(gas) ||
                !positiveUnits(maxFeePerGas) ||
                typeof maxPriorityFeePerGas !== "bigint" ||
                maxPriorityFeePerGas < 0n ||
                maxPriorityFeePerGas > maxFeePerGas ||
                gas * maxFeePerGas > MAX_FEE * 1_000_000_000_000n
            )
                throw Error("fee");
            // The first send registers the fresh key. Subsequent sends must
            // respect the live on-chain budget, including fees already paid.
            const [balance, { remaining }] = await Promise.all([
                chain.readContract({
                    address: OUSD,
                    abi,
                    functionName: "balanceOf",
                    args: [owner],
                }),
                granted.spent ? limit(owner, keyId) : { remaining: SWEEP_CAP },
            ]);
            if (
                !positiveUnits(balance) ||
                !positiveUnits(remaining) ||
                remaining > SWEEP_CAP - granted.spent ||
                quote.units > excess({ ...plan, remaining }, balance, now()) ||
                validBefore <= now() + 2 ||
                granted !== current ||
                !same(linked.wallet?.address, to) ||
                !same(linked.wallet?.owner, owner)
            )
                throw Error("scope");
            foreground(signal);
            // A lost hash is ambiguous. Never send again using this key.
            granted.stopped = true;
            const transaction = await client.sendTransaction({
                ...tx(),
                gas,
                maxFeePerGas,
                maxPriorityFeePerGas,
            });
            if (!hash(transaction)) throw Error("unconfirmed");
            granted.spent += quote.units;
            granted.stopped = false;
            return { address: owner, transaction };
        } finally {
            granted.busy = false;
        }
    }
    async function revoke(signal) {
        guard(signal);
        const key = current;
        if (!key) throw Error("expired");
        forget();
        await key.api.dialog.revokeAccessKey({
            mode: "popup",
            chainId: CHAIN,
            account: key.plan.owner,
            accessKey: key.keyId,
            signal,
        });
    }
    return { start, send, revoke, forget };
}
