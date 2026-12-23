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
    MAX_DRINK_FEE,
    OUSD,
    PRICE,
    RECIPIENT,
    address,
    hash,
    same,
    type Payment,
} from "../../mainnet/terms";

const abi = parseAbi([
    "function transferWithMemo(address to, uint256 amount, bytes32 memo)",
    "function balanceOf(address owner) view returns (uint256)",
]);
const now = () => Math.floor(Date.now() / 1000);

// The only two direct OUSD transfers. A withdrawal must
// already have passed host address verification and one-shot quote consumption.
export function embeddedTerms(
    owner: string,
    request: string | CashoutQuote
): Transfer {
    const time = now();
    if (!address(owner) || same(owner, OUSD) || same(owner, RECIPIENT))
        throw Error("account");
    if (typeof request === "string") {
        if (!hash(request)) throw Error("invalid");
        return {
            owner,
            to: RECIPIENT,
            memo: request,
            units: PRICE,
            fee: MAX_DRINK_FEE,
            expires: time + 30,
        };
    }
    if (!request || !Object.isFrozen(request)) throw Error("invalid");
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

async function tempoClient() {
    const client = createPublicClient({
        chain: tempo,
        cacheTime: 0,
        transport: http("https://rpc.tempo.xyz", {
            retryCount: 0,
            timeout: 7000,
        }),
    });
    if (tempo.id !== CHAIN || (await client.getChainId()) !== CHAIN)
        throw Error("network");
    return client;
}

type Sign = (request: SignRequest) => Promise<Hex>;
type Client = Awaited<ReturnType<typeof tempoClient>>;

export async function sendEmbedded(
    transfer: Transfer,
    check: () => void,
    sign: Sign,
    beforeBroadcast?: (payment: Payment) => void
): Promise<Payment> {
    const { owner, to, units, fee, memo, expires } = transfer;
    const live = () => {
        check();
        if (expires <= now()) throw Error("expired");
    };
    live();
    const client = await tempoClient();
    const call = {
        address: OUSD,
        abi,
        functionName: "transferWithMemo",
        args: [to, units, memo],
    } as const;
    const [code, balance, price, nonce, estimate] = await Promise.all([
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
    ]);
    if ((code && code !== "0x") || !Number.isSafeInteger(nonce) || nonce < 0)
        throw Error("account");
    const reserve = gasReserve(estimate, price);
    if (reserve > fee)
        throw Object.assign(Error("fee"), { notSubmitted: true });
    if (balance < units + reserve)
        throw Object.assign(Error("funds"), { notSubmitted: true });
    live();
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
        validBefore: expires,
    };
    return signAndSend(client, request, live, sign, beforeBroadcast);
}

async function signAndSend(
    client: Client,
    request: SignRequest,
    live: () => void,
    sign: Sign,
    beforeBroadcast?: (payment: Payment) => void
): Promise<Payment> {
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
    const expected = keccak256(serializedTransaction);
    beforeBroadcast?.({ address: owner, transaction: expected });
    const transaction = await client.sendRawTransaction({
        serializedTransaction,
    });
    if (!hash(transaction) || transaction.toLowerCase() !== expected)
        throw Error("unconfirmed");
    return { address: owner, transaction };
}
