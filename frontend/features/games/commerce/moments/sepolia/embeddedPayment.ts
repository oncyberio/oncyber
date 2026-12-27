import {
    createPublicClient,
    encodeFunctionData,
    http,
    keccak256,
    parseAbi,
    type Hex,
} from "viem";
import { tempo } from "viem/chains";
import { Transaction } from "viem/tempo";
import {
    gasReserve,
    positiveUnits,
    type CashoutQuote,
} from "../../mainnet/cashout";
import {
    CHAIN,
    ORIGIN,
    MAX_DRINK_FEE,
    OUSD,
    PHOTO_PRICE,
    PRICE,
    RECIPIENT,
    address,
    hash,
    same,
    type Payment,
    type Sent,
} from "../../mainnet/terms";

const abi = parseAbi([
    "function transferWithMemo(address to, uint256 amount, bytes32 memo)",
    "function balanceOf(address owner) view returns (uint256)",
]);
const now = () => Math.floor(Date.now() / 1000);

import {
    splitCredits,
    type CreditOrder,
} from "@features/world-builder/credits";
export type PaymentRequest =
    | string
    | { photo: string }
    | { credits: CreditOrder }
    | CashoutQuote;

// Direct OUSD transfers have fixed sale terms. A withdrawal must
// already have passed host address verification and one-shot quote consumption.
export function embeddedTerms(
    owner: string,
    request: PaymentRequest
): Transfer {
    const time = now();
    if (!address(owner) || same(owner, OUSD) || same(owner, RECIPIENT))
        throw Error("account");
    const sale = (memo: unknown, units: bigint): Transfer => {
        if (!hash(memo)) throw Error("invalid");
        return {
            owner,
            to: RECIPIENT,
            memo,
            units,
            fee: MAX_DRINK_FEE,
            expires: time + 30,
        };
    };
    if (typeof request === "string") return sale(request, PRICE);
    if (!request || typeof request !== "object") throw Error("invalid");
    if ("photo" in request) return sale(request.photo, PHOTO_PRICE);
    if ("credits" in request) {
        const order = request.credits;
        const split = splitCredits(order.cents);
        if (
            process.env.NEXT_PUBLIC_STUDIO_CREDIT_CHECKOUT !== "1" ||
            process.env.NEXT_PUBLIC_GAME_TEMPO_EMBEDDED !== "1" ||
            process.env.NEXT_PUBLIC_GAME_TEMPO_ORIGIN !== ORIGIN ||
            order.origin !== ORIGIN ||
            !same(order.payer, owner) ||
            !same(order.recipient, RECIPIENT) ||
            order.hash ||
            split.creditMicros !== order.creditMicros ||
            split.feeMicros !== order.feeMicros ||
            !Number.isSafeInteger(order.createdAt) ||
            Math.abs(Date.now() - order.createdAt) > 5 * 60_000 ||
            !hash(order.memo) ||
            /^0x0+$/.test(order.memo)
        )
            throw Error("invalid");
        return sale(order.memo, BigInt(order.cents * 10_000));
    }
    if (!Object.isFrozen(request)) throw Error("invalid");
    const { to, units, memo, expires, fee } = request;
    if (
        !same(owner, request.owner) ||
        !address(to) ||
        same(to, owner) ||
        same(to, OUSD) ||
        !positiveUnits(units) ||
        !positiveUnits(fee) ||
        !hash(memo)
    )
        throw Error("invalid");
    if (
        !Number.isSafeInteger(expires) ||
        expires <= time ||
        expires > time + 60
    )
        throw Error("expired");
    return { owner, to, memo, units, fee, expires };
}

type Transfer = {
    owner: Hex;
    to: Hex;
    memo: Hex;
    units: bigint;
    fee: bigint;
    expires: number;
};
type Call = { to: Hex; data: Hex };
type SignRequest = {
    type: 118;
    from: Hex;
    chainId: number;
    calls: readonly [Call];
    feeToken: Hex;
    nonce: number;
    gasLimit: bigint;
    maxFeePerGas: bigint;
    maxPriorityFeePerGas: bigint;
    validBefore: number;
};

// The SDK signs only. Reject a different signer, call, authorization,
// network, fee or expiration before broadcasting the exact reviewed bytes.
export async function checkedEnvelope(request: SignRequest, raw: Hex) {
    if (!raw.startsWith("0x76")) throw Error("invalid");
    const { signature, from } = Transaction.deserialize(raw as `0x76${string}`);
    if (signature?.type !== "secp256k1" || !same(from, request.from))
        throw Error("account");
    const { gasLimit, type: _, ...rest } = request;
    const expected = await Transaction.serialize(
        { ...rest, type: "tempo", gas: gasLimit },
        signature
    );
    if (raw.toLowerCase() !== expected.toLowerCase()) throw Error("invalid");
    return raw as `0x76${string}`;
}

// A read that a dropped connection cost is asked again at once. A payment is
// only ever sent once, so that client never repeats anything.
const tempoClient = (retryCount: number) =>
    createPublicClient({
        chain: tempo,
        cacheTime: 0,
        transport: http("https://rpc.tempo.xyz", {
            retryCount,
            retryDelay: 100,
            timeout: 7000,
        }),
    });

/** Opens the connection a payment is about to need. */
export const reachTempo = () => tempoClient(1).getChainId();

type Sign = (request: SignRequest) => Promise<Hex>;

/**
 * `cleared` is what else has to agree before a signature: who is paying, and
 * their spending limit. It is asked while the chain is read, not before, so
 * a visitor waits for the slowest answer instead of for all of them in turn.
 */
export async function sendEmbedded(
    transfer: Transfer,
    check: () => void,
    sign: Sign,
    beforeBroadcast?: (payment: Payment) => void,
    cleared?: Promise<unknown>
): Promise<Sent> {
    const { owner, to, units, fee, memo, expires } = transfer;
    const live = () => {
        check();
        if (expires <= now()) throw Error("expired");
    };
    live();
    const client = tempoClient(1);
    const call = {
        address: OUSD,
        abi,
        functionName: "transferWithMemo",
        args: [to, units, memo],
    } as const;
    const reading = Promise.all([
        client.getChainId(),
        client.getCode({ address: to }),
        client.readContract({
            address: OUSD,
            abi,
            functionName: "balanceOf",
            authorizationList: undefined,
            args: [owner],
        }),
        client.getGasPrice(),
        client.getTransactionCount({ address: owner, blockTag: "pending" }),
        client.estimateContractGas({
            ...call,
            account: owner,
            feeToken: OUSD,
            authorizationList: undefined,
        }),
        client.simulateContract({
            ...call,
            account: owner,
            feeToken: OUSD,
            authorizationList: undefined,
        }),
        client.getBlock(),
    ]);
    // Only `cleared` can hold money back. See it end before passing on a
    // failed read, so nothing is still being set aside afterwards.
    reading.catch(() => {});
    await cleared;
    const [chain, code, balance, price, nonce, estimate, , block] =
        await reading;
    if (tempo.id !== CHAIN || chain !== CHAIN) throw Error("network");
    if ((code && code !== "0x") || !Number.isSafeInteger(nonce) || nonce < 0)
        throw Error("account");
    const reserve = gasReserve(estimate, price);
    if (reserve > fee)
        throw Object.assign(Error("fee"), { notSubmitted: true });
    if (balance < units + reserve)
        throw Object.assign(Error("funds"), { notSubmitted: true });
    live();
    // The time that is left, by the chain's clock. A computer that is a
    // minute behind would otherwise only ever send payments that are over.
    const validBefore = Number(block.timestamp) + expires - now();
    if (!Number.isSafeInteger(validBefore)) throw Error("network");
    const request: SignRequest = {
        type: 118,
        from: owner,
        chainId: CHAIN,
        feeToken: OUSD,
        nonce,
        calls: [{ to: OUSD, data: encodeFunctionData(call) }],
        gasLimit: estimate + 1024n,
        maxFeePerGas: price * 2n,
        maxPriorityFeePerGas: 0n,
        validBefore,
    };
    return signAndSend(request, live, sign, beforeBroadcast);
}

async function signAndSend(
    request: SignRequest,
    live: () => void,
    sign: Sign,
    beforeBroadcast?: (payment: Payment) => void
): Promise<Sent> {
    const owner = request.from;
    const raw = await sign({
        ...request,
        calls: [{ ...request.calls[0] }],
    });
    live();
    const serializedTransaction = await checkedEnvelope(request, raw);
    live();
    // Only the host broadcasts. Save the exact hash before the network can
    // accept the payment and lose the response.
    const transaction = keccak256(serializedTransaction);
    const payment = {
        address: owner,
        transaction,
        expires: request.validBefore,
    };
    beforeBroadcast?.(payment);
    const receipt = await broadcast(serializedTransaction, transaction);
    return { ...payment, ...(receipt && { receipt }) };
}

const unknownMethod = [-32601, -32004];
// Tempo settles in about half a second. Past this the receipt is looked up
// by its hash instead, so one lost reply can't hold up a drink already paid.
const settleMs = 2500;

/**
 * Sends the payment and waits for its receipt in the same call, instead of
 * asking for it again and again. The receipt still has to pass every check
 * in the SDK's `verify`. Undefined means: sent, look it up.
 */
async function broadcast(
    serializedTransaction: `0x76${string}`,
    expected: Hex
): Promise<unknown> {
    const client = tempoClient(0);
    const matches = (value: unknown) =>
        hash(value) && value.toLowerCase() === expected;
    let timer: ReturnType<typeof setTimeout>;
    try {
        const receipt = await Promise.race([
            client.sendRawTransactionSync({
                serializedTransaction,
                throwOnReceiptRevert: false,
            }),
            new Promise<undefined>((late) => {
                timer = setTimeout(() => late(undefined), settleMs);
            }),
        ]);
        if (receipt && !matches(receipt.transactionHash))
            throw Error("unconfirmed");
        return receipt;
    } catch (error) {
        // A node without this method has not taken the payment. After any
        // other failure it may be on its way: never send it again.
        if (!unknownMethod.includes(error?.code)) throw error;
    } finally {
        clearTimeout(timer);
    }
    if (!matches(await client.sendRawTransaction({ serializedTransaction })))
        throw Error("unconfirmed");
}
