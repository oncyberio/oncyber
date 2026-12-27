import { utils } from "ethers";
import {
    BASE_ID,
    BASE_USDC,
    depositDigest,
    splitCredits,
    type CreditOrder,
} from "@features/world-builder/credits";
import { ORIGIN, address, same, hash, type Payment } from "../../mainnet/terms";

// The reviewed payment authorizes only one standard USDC transfer on Base.
// Gas is paid in ETH. No token allowance, delegate, swap or automatic retry.
const token = new utils.Interface([
    "function transfer(address to, uint256 amount) returns(bool)",
    "function balanceOf(address owner) view returns (uint256)",
]);
const endpoint = "https://mainnet.base.org";
const qty = (n: string) => {
    if (!/^0x(0|[1-9a-f][a-f0-9]*)$/i.test(n)) throw Error("quantity");
    return BigInt(n);
};
async function rpc(method: string, params: unknown[], signal: AbortSignal) {
    const res = await fetch(endpoint, {
        method: "POST",
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: 1, jsonrpc: "2.0", method, params }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    });
    if (!res.ok) throw Error("Base RPC");
    const b = await res.json();
    if (b?.id !== 1 || b?.jsonrpc !== "2.0" || b.error || b.result == null)
        throw Error("Base unavailable");
    return b.result;
}
export async function baseBalance(owner: string, signal: AbortSignal) {
    if (!address(owner)) throw Error("wallet");
    const [id, stable, native] = await Promise.all([
        rpc("eth_chainId", [], signal),
        rpc(
            "eth_call",
            [
                {
                    to: BASE_USDC,
                    data: token.encodeFunctionData("balanceOf", [owner]),
                },
                "latest",
            ],
            signal
        ),
        rpc("eth_getBalance", [owner, "latest"], signal),
    ]);
    if (qty(id) !== BigInt(BASE_ID) || !/^0x[a-f0-9]{64}$/i.test(stable))
        throw Error("network");
    return { stable: BigInt(stable), native: qty(native) };
}
export function checkedRecipient(value: string) {
    return (
        address(value) &&
        utils.sha256(utils.toUtf8Bytes(value.toLowerCase())).slice(2) ===
            depositDigest
    );
}
export function baseCall(order: CreditOrder, owner: string) {
    if (
        order.rail !== "base-usdc" ||
        !hash(order.memo) ||
        !address(owner) ||
        !same(owner, order.payer) ||
        !checkedRecipient(order.recipient) ||
        same(owner, order.recipient) ||
        order.origin !== ORIGIN ||
        order.feeMicros !== 0 ||
        order.creditMicros !== splitCredits(order.cents).creditMicros ||
        order.hash ||
        !Number.isSafeInteger(order.createdAt) ||
        order.createdAt > Date.now() + 30000 ||
        Date.now() - order.createdAt > 5 * 60_000
    )
        throw Error("quote");
    return {
        from: owner as `0x${string}`,
        to: BASE_USDC,
        data: token.encodeFunctionData("transfer", [
            order.recipient,
            order.creditMicros,
        ]) as `0x${string}`,
    } as const;
}
// Cap execution at 100k gas and 0.1 gwei. Base additionally prices L1 data.
export const maxExecutionWei = 10_000_000_000_000n;
export type BaseTx = ReturnType<typeof baseCall> & {
    chainId: number;
    type: 2;
    gasLimit: bigint;
    value: bigint;
    maxFeePerGas: bigint;
    maxPriorityFeePerGas: bigint;
    nonce: number;
};
export async function payBase(
    order: CreditOrder,
    owner: string,
    signal: AbortSignal,
    check: () => void,
    sign: (tx: BaseTx) => Promise<string>,
    record: (tx: Payment) => void
) {
    check();
    const call = baseCall(order, owner);
    const [balance, gas, price, next, success] = await Promise.all([
        baseBalance(owner, signal),
        rpc("eth_estimateGas", [call], signal),
        rpc("eth_gasPrice", [], signal),
        rpc("eth_getTransactionCount", [owner, "pending"], signal),
        rpc("eth_call", [call, "latest"], signal),
    ]);
    const fee = qty(price) * 2n + 1_000_000n,
        nonce = Number(qty(next));
    if (
        balance.stable < BigInt(order.creditMicros) ||
        balance.native < maxExecutionWei ||
        qty(gas) > 100000n ||
        !Number.isSafeInteger(nonce) ||
        fee * 100000n > maxExecutionWei ||
        !/^0x0{63}1$/i.test(success)
    )
        throw Error("gas");
    const tx: BaseTx = {
        ...call,
        nonce,
        gasLimit: 100000n,
        maxFeePerGas: fee,
        maxPriorityFeePerGas: 1_000_000n,
        type: 2,
        chainId: BASE_ID,
        value: 0n,
    };
    check();
    const raw = await sign({ ...tx });
    check();
    baseCall(order, owner);
    const parsed = utils.parseTransaction(raw);
    if (
        parsed.type !== 2 ||
        parsed.chainId !== BASE_ID ||
        parsed.nonce !== nonce ||
        !same(parsed.from, owner) ||
        !same(parsed.to, BASE_USDC) ||
        parsed.data !== call.data ||
        !parsed.value.isZero() ||
        !parsed.gasLimit.eq(tx.gasLimit) ||
        !parsed.maxFeePerGas?.eq(tx.maxFeePerGas) ||
        !parsed.maxPriorityFeePerGas?.eq(tx.maxPriorityFeePerGas) ||
        parsed.accessList?.length
    )
        throw Error("signature");
    const payment = { address: owner, transaction: utils.keccak256(raw) };
    check();
    record(payment);
    const sent = await rpc("eth_sendRawTransaction", [raw], signal);
    if (!hash(sent) || sent.toLowerCase() !== payment.transaction)
        throw Error("receipt");
    return payment;
}
