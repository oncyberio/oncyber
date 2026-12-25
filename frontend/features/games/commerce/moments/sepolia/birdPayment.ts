import { utils } from "ethers";
import { createPublicClient, http, type Hex } from "viem";
import { mainnet } from "viem/chains";
import {
    OBSERVATIONS,
    observeData,
    readBirds,
    type Sighting,
} from "../../../birdwatch/birds";
import type { BirdQuote } from "../../mainnet/embedded";
import { address, hash, same, type Payment } from "../../mainnet/terms";

const now = () => Math.floor(Date.now() / 1000);
const gasCeiling = 1_500_000n;
const pending = "pending" as const;

type Request = {
    type: 2;
    chainId: 1;
    from: Hex;
    to: Hex;
    data: Hex;
    value: bigint;
    nonce: number;
    gasLimit: bigint;
    maxFeePerGas: bigint;
    maxPriorityFeePerGas: bigint;
};

// Recover the caller and re-encode exactly the intended EIP-1559 transaction.
// Never broadcast an altered payload, extra access list, or chain change.
function checked(request: Request, raw: Hex) {
    if (!raw?.startsWith("0x02")) throw Error("invalid");
    const { from, ...fields } = request;
    const signed = utils.parseTransaction(raw);
    if (!same(signed.from, from)) throw Error("account");
    const { r, s, v } = signed;
    if (utils.serializeTransaction(fields, { r, s, v }) !== raw.toLowerCase())
        throw Error("invalid");
    return raw as `0x02${string}`;
}

// readBirds checks chain, runtime and current sightings at a pinned block.
// Later blocks may describe the same sighting, but no other field may change.
async function refresh(expected: Sighting, signal: AbortSignal) {
    const found = (await readBirds(signal)).find(
        (row) =>
            row.sanctuary === expected.sanctuary &&
            row.bird === expected.bird &&
            row.name === expected.name &&
            row.place === expected.place &&
            row.fee === expected.fee &&
            row.block >= expected.block
    );
    if (!found || signal.aborted) throw Error("expired");
    return Object.freeze(found);
}

// The base fee can rise by an eighth with every block. Room for it to double
// keeps a payment from being left behind, since nothing speeds one up later.
// Only what a block really asks for is ever charged.
const chain = { ...mainnet, fees: { baseFeeMultiplier: 2 } };

function ethereum() {
    return createPublicClient({
        chain,
        cacheTime: 0,
        transport: http("https://ethereum-rpc.publicnode.com", {
            retryCount: 0,
            timeout: 7000,
            fetchOptions: {
                credentials: "omit",
                cache: "no-store",
                referrerPolicy: "no-referrer",
                redirect: "error",
            },
        }),
    });
}

async function account(client: ReturnType<typeof ethereum>, owner: Hex) {
    const params = { address: owner, blockTag: pending };
    const [chain, code, balance, nonce] = await Promise.all([
        client.getChainId(),
        client.getCode(params),
        client.getBalance(params),
        client.getTransactionCount(params),
    ]);
    if (chain !== 1 || mainnet.id !== 1) throw Error("network");
    if (
        (code !== undefined && code !== "0x") ||
        typeof balance !== "bigint" ||
        balance < 0n ||
        !Number.isSafeInteger(nonce) ||
        nonce < 0
    )
        throw Error("account");
    return { balance, nonce };
}

// Signed bytes can only ever be this one payment, so after a lost answer they
// can be handed over again. A node that has them already is as good as one
// that takes them. An answer that names another payment is never retried.
async function broadcast(
    client: ReturnType<typeof ethereum>,
    serializedTransaction: Hex,
    expected: Hex
) {
    for (let attempt = 0; ; attempt++) {
        try {
            return await client.sendRawTransaction({ serializedTransaction });
        } catch {
            const known = await client.getTransaction({ hash: expected }).then(
                () => true,
                () => false
            );
            if (known) return expected;
            if (attempt === 2) throw Error("unconfirmed");
            await new Promise((done) => setTimeout(done, 1000 << attempt));
        }
    }
}

// One short-lived quote for this connection. Only the host keeps the exact
// transaction. Neither a game nor a Relay order supplies any of its fields.
export function birdPayments(owner: string) {
    let current: { quote: BirdQuote; request: Request } | undefined;
    async function quote(
        sighting: Sighting,
        signal: AbortSignal
    ): Promise<BirdQuote> {
        current = undefined;
        if (
            !address(owner) ||
            !address(OBSERVATIONS) ||
            same(owner, OBSERVATIONS)
        )
            throw Error("account");
        if (
            signal.aborted ||
            !Number.isSafeInteger(sighting?.block) ||
            sighting.block <= 0
        )
            throw Error("expired");
        const client = ethereum();
        const [
            fresh,
            { balance, nonce },
            { maxFeePerGas, maxPriorityFeePerGas },
        ] = await Promise.all([
            refresh({ ...sighting }, signal),
            account(client, owner),
            client.estimateFeesPerGas(),
        ]);
        if (
            typeof maxFeePerGas !== "bigint" ||
            maxFeePerGas <= 0n ||
            typeof maxPriorityFeePerGas !== "bigint" ||
            maxPriorityFeePerGas < 0n ||
            maxPriorityFeePerGas > maxFeePerGas
        )
            throw Error("fee");
        const data = observeData(fresh);
        const fields = {
            to: OBSERVATIONS,
            data,
            value: fresh.fee,
            nonce,
            maxFeePerGas,
            maxPriorityFeePerGas,
        };
        // Some RPCs check the sender's balance even for gas estimation. A
        // balance override may only be used for this read-only estimate.
        const estimate = (override: boolean) =>
            client.estimateGas({
                ...fields,
                account: owner,
                blockTag: pending,
                prepare: false,
                ...(override && {
                    stateOverride: [
                        {
                            address: owner,
                            balance: fresh.fee + gasCeiling * maxFeePerGas,
                        },
                    ],
                }),
            });
        const unfunded = balance < fresh.fee + 21_000n * maxFeePerGas;
        const units = await estimate(unfunded).catch((error) => {
            if (
                unfunded ||
                signal.aborted ||
                balance >= fresh.fee + gasCeiling * maxFeePerGas
            )
                throw error;
            return estimate(true);
        });
        const gasLimit = (units * 12n + 9n) / 10n;
        if (units < 21_000n || gasLimit > gasCeiling) throw Error("fee");
        if (signal.aborted) throw Error("expired");
        const quote = Object.freeze({
            owner,
            sighting: fresh,
            balance,
            gas: gasLimit * maxFeePerGas,
            expires: now() + 45,
        });
        current = {
            quote,
            request: { type: 2, chainId: 1, from: owner, ...fields, gasLimit },
        };
        return quote;
    }

    async function observe(
        quote: BirdQuote,
        signal: AbortSignal,
        check: () => void,
        sign: (request: Request) => Promise<Hex>,
        beforeBroadcast: (payment: Payment) => void,
        identify: () => Promise<void>,
        until = quote?.expires
    ): Promise<Payment> {
        if (
            !current ||
            current.quote !== quote ||
            typeof beforeBroadcast !== "function" ||
            typeof identify !== "function"
        )
            throw Error("invalid");
        const { request } = current;
        current = undefined;
        const live = () => {
            check();
            if (signal.aborted || !(now() < until)) throw Error("expired");
        };
        live();
        const client = ethereum();
        const { type: _, from, chainId: _chain, gasLimit, ...fields } = request;
        // Who is paying and what the chain says are asked together, before
        // the signature and again after it.
        const verify = async () => {
            const [sighting, { balance, nonce }] = await Promise.all([
                refresh(quote.sighting, signal),
                account(client, from),
                identify(),
            ]);
            live();
            if (nonce !== fields.nonce || observeData(sighting) !== fields.data)
                throw Error("expired");
            if (balance < fields.value + quote.gas) throw Error("funds");
            await client.call({
                ...fields,
                account: from,
                gas: gasLimit,
                blockTag: pending,
                batch: false,
            });
            live();
        };
        await verify();
        const raw = await sign({ ...request });
        live();
        const serializedTransaction = checked(request, raw);
        // Chain-1 type 2 has no transaction expiry. Revalidate the actual
        // funded call after the prompt and never persist signed bytes.
        await verify();
        const expected = utils.keccak256(serializedTransaction) as Hex;
        beforeBroadcast({ address: owner, transaction: expected });
        live();
        const transaction = await broadcast(
            client,
            serializedTransaction,
            expected
        );
        if (!hash(transaction) || transaction.toLowerCase() !== expected)
            throw Error("unconfirmed");
        return { address: owner, transaction };
    }
    return { quote, observe };
}
