import { createHash } from "crypto";
import type { Firestore } from "firebase-admin/firestore";
import type { PrivyClient } from "@privy-io/node";
import { providers, utils } from "ethers";
import { chainId, maxGas, type Delivery } from "./postcard";
import pilot from "./pilot.json";

const pool = pilot.starter;
const target = 2000000000000000n; // 0.002 Sepolia ETH
const cap = 5;
const caip2 = "eip155:11155111";
const hash = (value: string) =>
    createHash("sha256").update(value).digest("hex");
export type Starter = {
    state: "funded" | "eligible" | "unavailable" | "pending";
    balance: string;
    amount?: string;
    hash?: string;
};
export type Player = Delivery & { account: string; subject: string };

// A claim is never released on timeout. Even when a provider reply is lost
// we cannot safely assume that the transaction wasn't accepted.
export function claimStore(db: Firestore) {
    const ref = db
        .collection("privateMomentTrials")
        .doc("starter-" + pool.address);
    return async (person: Player, nonce: number, commit: boolean) => {
        const ids = [
            "oncyber:" + person.account,
            "privy:" + person.subject,
            "eth:" + person.wallet.toLowerCase(),
            "eth:" + person.recipient.toLowerCase(),
        ].map(hash);
        return db.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            const rows: { ids: string[] }[] = snap.exists
                ? snap.get("claims")
                : [];
            if (
                !Array.isArray(rows) ||
                rows.length !== nonce ||
                nonce >= cap ||
                rows.some(
                    (r) =>
                        !Array.isArray(r?.ids) ||
                        r.ids.length !== 4 ||
                        r.ids.some(
                            (x) => !/^[a-f0-9]{64}$/.test(x) || ids.includes(x)
                        )
                )
            )
                return false;
            if (commit) tx.set(ref, { claims: [...rows, { ids }] });
            return true;
        });
    };
}
export async function verifyPool(app: PrivyClient) {
    const w = await app.wallets().get(pool.wallet);
    if (
        w.id !== pool.wallet ||
        w.chain_type !== "ethereum" ||
        utils.getAddress(w.address) !== pool.address ||
        w.archived_at ||
        w.exported_at ||
        w.additional_signers?.length ||
        w.policy_ids.length !== 1 ||
        w.policy_ids[0] !== pool.policy
    )
        throw Error("Wrong starter wallet");
    const policy = await app.policies().get(pool.policy);
    const rule = policy.rules[0];
    if (
        policy.id !== pool.policy ||
        policy.chain_type !== "ethereum" ||
        policy.version !== "1.0" ||
        policy.rules.length !== 1 ||
        rule.action !== "ALLOW" ||
        rule.method !== "eth_sendTransaction" ||
        rule.conditions.length !== 3
    )
        throw Error("Wrong starter policy");
    for (const [field, operator, value] of [
        ["chain_id", "eq", 11155111n],
        ["value", "lte", target],
        ["data_byte_length", "eq", 0n],
    ] as const) {
        const condition = rule.conditions.find(
            (c) =>
                c.field_source === "ethereum_transaction" && c.field === field
        );
        if (
            condition?.operator !== operator ||
            typeof condition.value !== "string" ||
            !condition.value ||
            BigInt(condition.value) !== value
        )
            throw Error("Unsafe starter policy");
    }
}
export async function starterFunds(
    rpc: providers.StaticJsonRpcProvider,
    app: PrivyClient,
    reserve: ReturnType<typeof claimStore>,
    person: Player,
    consent: string | undefined,
    priceWei: string
): Promise<Starter> {
    if (Number(await rpc.send("eth_chainId", [])) !== chainId)
        throw Error("Wrong network");
    const to = utils.getAddress(person.recipient);
    const balance = (await rpc.getBalance(to)).toBigInt();
    const result: Starter = { state: "unavailable", balance: String(balance) };
    const fee = (await rpc.getGasPrice()).toBigInt();
    if (fee <= 0n) throw Error("No gas quote");
    const needed = BigInt(priceWei) + BigInt(maxGas) * fee;
    if (balance >= needed) return { ...result, state: "funded" };
    if (
        needed > target ||
        [pool.address, pilot.issuer, pilot.contract].includes(to) ||
        (await rpc.getCode(to)) !== "0x"
    )
        return result;
    const nonce = await rpc.getTransactionCount(pool.address, "pending");
    if (!Number.isSafeInteger(nonce) || nonce < 0 || nonce >= cap)
        return result;
    const amount = target - balance;
    if (!consent)
        return (await reserve(person, nonce, false))
            ? { ...result, state: "eligible", amount: String(amount) }
            : result;
    if (consent !== String(amount)) throw Error("Balance changed");
    await verifyPool(app);
    const gas = (
        await rpc.estimateGas({ from: pool.address, to, value: amount })
    ).toBigInt();
    const gasLimit = (gas * 12n) / 10n;
    const maxFee = 10000000n;
    if (
        gasLimit <= 0n ||
        gasLimit > 900000n ||
        fee >= maxFee ||
        (await rpc.getBalance(pool.address)).toBigInt() <
            amount + maxFee * gasLimit ||
        (await rpc.getBalance(to, "pending")).toBigInt() !== balance ||
        !(await reserve(person, nonce, true))
    )
        return result;
    // Only the verified payer can receive funds. A fixed nonce and a stable
    // idempotency key per slot also bound retries outside Firestore.
    const sent = await app
        .wallets()
        .ethereum()
        .sendTransaction(pool.wallet, {
            caip2,
            sponsor: false,
            idempotency_key: "luna87-" + pool.address + "-" + nonce,
            params: {
                transaction: {
                    type: 2,
                    chain_id: chainId,
                    to,
                    value: utils.hexValue(amount),
                    data: "0x",
                    nonce,
                    gas_limit: utils.hexValue(gasLimit),
                    max_fee_per_gas: utils.hexValue(maxFee),
                    max_priority_fee_per_gas: utils.hexValue(1250000),
                },
            },
        });
    if (sent.caip2 !== caip2 || !/^0x[0-9a-fA-F]{64}$/.test(sent.hash))
        throw Error("Missing transfer hash");
    return {
        ...result,
        state: "pending",
        amount: String(amount),
        hash: sent.hash,
    };
}
