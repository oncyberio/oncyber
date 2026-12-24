import {
    bytesToHex,
    formatUnits,
    recoverMessageAddress,
    stringToHex,
} from "viem";
import { CHAIN, OUSD, address, hash, same } from "../terms.ts";
import {
    currentProof,
    gasReserve,
    positiveUnits,
    proofFields,
    proofMessage,
} from "../cashout.ts";

const now = () => Math.floor(Date.now() / 1000);
const nonce = () => bytesToHex(crypto.getRandomValues(new Uint8Array(32)));

// Recover an EIP-191 signer locally. Do not accept contract signatures,
// wallet-provided verification results or an unsigned saved address.
export async function validateWallet(owner, wallet) {
    if (!currentProof(owner, wallet, now())) return false;
    try {
        const signer = await recoverMessageAddress({
            message: proofMessage(wallet),
            signature: wallet.signature,
        });
        return same(signer, wallet.address);
    } catch {
        return false;
    }
}

function gesture() {
    if (document.hidden || navigator.userActivation?.isActive === false)
        throw Error("unavailable");
}

/** @returns {import("../cashout.ts").CashoutProvider} */
export default function cashout({
    chain,
    abi,
    popup,
    guard,
    receipt,
    linked = {},
}) {
    let current;
    let revision = 0;
    function consume(quote) {
        guard();
        if (
            !quote ||
            current !== quote ||
            quote.expires <= now() ||
            document.hidden
        )
            throw Error("expired");
        current = undefined;
    }
    return {
        async link(owner, signal) {
            guard(signal);
            gesture();
            if (!address(owner)) throw Error("account");
            const injected = window.ethereum;
            if (typeof injected?.request !== "function") throw Error("wallet");
            current = undefined;
            linked.wallet = linked.consumed = undefined;
            revision++;
            const accounts = await injected.request({
                method: "eth_requestAccounts",
            });
            guard(signal);
            if (!Array.isArray(accounts)) throw Error("account");
            const proof = proofFields(owner, accounts[0], nonce(), now());
            const signature = await injected.request({
                method: "personal_sign",
                params: [stringToHex(proofMessage(proof)), proof.address],
            });
            guard(signal);
            const wallet = Object.freeze({ ...proof, signature });
            if (!(await validateWallet(owner, wallet))) throw Error("proof");
            guard(signal);
            linked.wallet = wallet;
            return wallet;
        },
        async validate(owner, wallet) {
            guard();
            const proof = Object.freeze({ ...wallet });
            linked.wallet = undefined;
            if (!(await validateWallet(owner, proof))) return false;
            guard();
            linked.wallet = proof;
            return true;
        },
        async quote(owner, wallet, units, signal) {
            guard(signal);
            current = undefined;
            linked.consumed = undefined;
            const version = ++revision;
            const proof = { ...wallet };
            if (units !== "max" && !positiveUnits(units))
                throw Error("invalid");
            if (!(await validateWallet(owner, proof))) throw Error("proof");
            guard(signal);
            if ((await chain.getChainId()) !== CHAIN) throw Error("network");
            const to = proof.address;
            const [code, balance, price] = await Promise.all([
                chain.getCode({ address: to }),
                chain.readContract({
                    address: OUSD,
                    abi,
                    functionName: "balanceOf",
                    args: [owner],
                }),
                chain.getGasPrice(),
            ]);
            guard(signal);
            if (code && code !== "0x") throw Error("account");
            const initial = units === "max" ? 1n : units;
            if (!positiveUnits(balance) || balance <= initial)
                throw Error("funds");
            const memo = nonce();
            if (!hash(memo)) throw Error("invalid");
            const call = (amount) => ({
                account: owner,
                address: OUSD,
                abi,
                functionName: "transferWithMemo",
                args: [to, amount, memo],
                feeToken: OUSD,
            });
            // A full-balance estimate can fail before the fee is known.
            // Estimate one base unit for Max, then simulate the exact amount.
            const gas = await chain.estimateContractGas(call(initial));
            const fee = gasReserve(gas, price);
            const amount = units === "max" ? balance - fee : units;
            if (!positiveUnits(amount) || amount + fee > balance)
                throw Error("funds");
            guard(signal);
            const exact = call(amount);
            const [, finalGas] = await Promise.all([
                chain.simulateContract(exact),
                units === "max" ? chain.estimateContractGas(exact) : gas,
            ]);
            guard(signal);
            if (!positiveUnits(finalGas) || finalGas > gas + 1024n)
                throw Error("network");
            const expires = Math.min(proof.expires, now() + 60);
            if (version !== revision || expires <= now())
                throw Error("expired");
            current = Object.freeze({
                owner,
                to,
                units: amount,
                memo,
                expires,
                fee,
            });
            return current;
        },
        consume(quote) {
            consume(quote);
            linked.consumed = quote;
        },
        async send(quote, signal) {
            guard(signal);
            gesture();
            consume(quote);
            // Stay in the click stack. No access key, retries or game data.
            const payment = await popup.pay({
                account: quote.owner,
                chainId: CHAIN,
                token: OUSD,
                amount: formatUnits(quote.units, 6),
                to: quote.to,
                note: "Transfer to my personal wallet",
                memo: quote.memo,
                mode: "popup",
                signal,
            });
            guard(signal);
            if (
                !same(payment?.address, quote.owner) ||
                !hash(payment.transaction)
            )
                throw Error("unconfirmed");
            return payment;
        },
        async verify(quote, payment, signal) {
            guard(signal);
            // A delayed receipt can outlive the quote's signing window.
            if (
                !quote ||
                !same(quote.owner, payment?.address) ||
                !address(quote.to) ||
                same(quote.to, quote.owner) ||
                !hash(quote.memo) ||
                !positiveUnits(quote.units)
            )
                return false;
            const events = await receipt(payment, signal);
            const rows = events.filter(
                ({ args }) =>
                    args.memo.toLowerCase() === quote.memo.toLowerCase()
            );
            return (
                rows.length === 1 &&
                same(rows[0].args.from, quote.owner) &&
                same(rows[0].args.to, quote.to) &&
                rows[0].args.amount === quote.units
            );
        },
    };
}
