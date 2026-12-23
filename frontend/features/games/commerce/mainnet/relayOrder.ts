import { quoteLifetime, routeBody, type RouteRequest } from "./relayRoutes";
import { CHAIN, MAX_CAP, MAX_DRINK_FEE, hash, same } from "./terms";

// Independently pinned from /chains and the protocol addresses. ETH goes
// directly to the payer's Ethereum address, with no destination calls.
export const DEPOSITORY = "0x4cd00e387622c35bddb9b4c962c136462338bc31";
const SOLVER = "0xf70da97812cb96acdf810712aa562db8dfa3dbef";
const ROUTER = "0x0729e2a4716d9f7dd17858d5d504426d228697f7";
const extraData = "0x" + ROUTER.slice(2).padStart(64, "0");

export type RelayQuote = Readonly<
    RouteRequest & {
        units: bigint;
        fee: bigint;
        expires: number;
        orderId: string;
        requestId: string;
    }
>;
const issued = new WeakSet<RelayQuote>();
const now = () => Math.floor(Date.now() / 1000);
export function isRelayQuote(value: unknown): value is RelayQuote {
    const quote = value as RelayQuote;
    return issued.has(quote) && quote.expires > now();
}

function check(condition: unknown): asserts condition {
    if (!condition) throw Error("Invalid payment quote");
}
function object(value: unknown): Record<string, unknown> {
    check(value && typeof value === "object" && !Array.isArray(value));
    return value as Record<string, unknown>;
}

// Closed shape for the signed order. Response envelopes can carry ignored
// metadata, but arrays (steps, calls, refunds, fees, etc.) must always match
// exactly, so an extra operation can never ride along with a valid one.
function match(actual: unknown, expected: unknown, exact = false) {
    if (Array.isArray(expected)) {
        check(Array.isArray(actual) && actual.length === expected.length);
        expected.forEach((x, i) => match(actual[i], x, exact));
    } else if (expected && typeof expected === "object") {
        const data = object(actual);
        const entries = Object.entries(expected);
        if (exact) check(Object.keys(data).length === entries.length);
        for (const [key, value] of entries) match(data[key], value, exact);
    } else {
        check(actual === expected || same(actual, expected));
    }
}

function checkStep(
    raw: unknown,
    id: "approve" | "deposit",
    requestId: string,
    from: string,
    to: string,
    data: string,
    nested: boolean
) {
    const step = object(raw);
    match(step, { id, kind: "transaction" });
    let item = step;
    if (nested) {
        check(step.requestId === requestId && step.data === undefined);
        check(Array.isArray(step.items) && step.items.length === 1);
        item = object(step.items[0]);
    } else {
        check(step.items === undefined && step.requestId === undefined);
    }
    check(!step.depositAddress);
    match(item, {
        status: "incomplete",
        data: { chainId: CHAIN, from, to, data, value: "0" },
    });
    if (id === "deposit") {
        match(item.check, {
            method: "GET",
            endpoint: "/intents/status/v3?requestId=" + requestId,
        });
    }
}

export async function validateRelayQuote(
    raw: unknown,
    { owner, recipient, destination, output }: RouteRequest
): Promise<RelayQuote> {
    const started = now();
    const {
        originCurrency: token,
        destinationCurrency: eth,
        amount: wei,
    } = routeBody({
        owner,
        recipient,
        destination,
        output,
    });
    check(![ROUTER, SOLVER, DEPOSITORY].some((t) => same(owner, t)));
    const quote = object(raw);
    const protocol = object(object(quote.protocol).v2);
    const order = object(protocol.orderData);
    const { requestId } = quote;
    const { orderId, orderSignature } = protocol;
    check(hash(requestId) && hash(orderId));
    check(requestId.startsWith("0x") && orderId.startsWith("0x"));
    check(requestId.toLowerCase() !== orderId.toLowerCase());
    check(
        typeof orderSignature === "string" &&
            /^0x[0-9a-f]{130}$/.test(orderSignature)
    );
    check(protocol.hubType === "onchain" && hash(order.salt));
    const { amount } = object(protocol.paymentDetails);
    check(typeof amount === "string" && /^[1-9]\d{0,7}$/.test(amount));
    const units = BigInt(amount);
    // units are six-decimal OUSD. The requested output is wei and cannot
    // be compared or summed with the amount reserved on Tempo.
    check(units > 0n && units + MAX_DRINK_FEE <= MAX_CAP);
    const { deadline } = object(order.output);
    check(typeof deadline === "number" && Number.isSafeInteger(deadline));
    const expires = Math.min(started + quoteLifetime, deadline - 5);
    check(expires > started);

    const input = { chainId: "tempo", currency: token, amount };
    match(protocol.paymentDetails, { ...input, depository: DEPOSITORY }, true);
    const refund = {
        minimumAmount: "0",
        deadline,
        extraData,
    };
    // Both recovery routes and the destination payment must name the
    // payer. The solver must commit to the full requested amount.
    const terms = {
        version: "v1",
        solverChainId: "base",
        solver: SOLVER,
        salt: order.salt,
        inputs: [
            {
                payment: { ...input, weight: "1" },
                refunds: [
                    {
                        ...refund,
                        chainId: "tempo",
                        recipient: owner,
                        currency: token,
                    },
                    {
                        ...refund,
                        chainId: "ethereum",
                        recipient: owner,
                        currency: eth,
                    },
                ],
            },
        ],
        output: {
            chainId: "ethereum",
            payments: [
                {
                    recipient: owner,
                    currency: eth,
                    minimumAmount: wei,
                    expectedAmount: wei,
                },
            ],
            deadline,
            calls: [],
            extraData,
        },
        fees: [],
    };
    match(order, terms, true);
    const currencyIn = {
        currency: { chainId: CHAIN, address: token, decimals: 6 },
        amount,
        minimumAmount: amount,
    };
    const details = object(quote.details);
    match(details, {
        sender: owner,
        recipient,
        currencyIn,
        currencyOut: {
            currency: { chainId: destination, address: eth, decimals: 18 },
            amount: wei,
            minimumAmount: wei,
        },
    });
    const { steps } = quote;
    check(Array.isArray(steps) && steps.length === 2);
    const nested = Array.isArray(object(steps[0]).items); // v2 or flat v3
    if (nested || details.refundCurrency !== undefined)
        match(details.refundCurrency, currencyIn);
    const { relayCalldata, signedOrder } = await import("./sdk/relayProof");
    const [approve, deposit] = relayCalldata(
        owner.toLowerCase(),
        token,
        units,
        DEPOSITORY,
        orderId
    );
    checkStep(steps[0], "approve", requestId, owner, token, approve, nested);
    checkStep(
        steps[1],
        "deposit",
        requestId,
        owner,
        DEPOSITORY,
        deposit,
        nested
    );
    check(signedOrder(terms, orderId, orderSignature, SOLVER));
    check(expires > now());
    const verified = Object.freeze({
        owner,
        recipient,
        destination,
        output,
        units,
        fee: MAX_DRINK_FEE,
        expires,
        orderId,
        requestId,
    });
    issued.add(verified);
    return verified;
}
