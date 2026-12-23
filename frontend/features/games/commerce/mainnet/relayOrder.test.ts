/** @jest-environment node */
import { DEPOSITORY, isRelayQuote, validateRelayQuote } from "./relayOrder";
import type { RouteRequest } from "./relayRoutes";
import { CHAIN, OUSD } from "./terms";

const owner = "0x" + "1".repeat(40);
const other = "0x" + "2".repeat(40);
const requestId = "0x" + "3".repeat(64);
const token = OUSD.toLowerCase();
const fill = "0x0729e2a4716d9f7dd17858d5d504426d228697f7";
const router = "0x" + fill.slice(2).padStart(64, "0");
const eth = "0x" + "0".repeat(40);
const target: RouteRequest = {
    owner,
    recipient: owner,
    destination: 1,
    output: 1_000_000_000_000_000n,
};

// Public solver signature for a dummy self top-up of 0.001 ETH.
// The order ID matches @relay-protocol/settlement-sdk 0.0.165 getOrderId.
// The quote is reconstructed here without network access or a wallet.
const units = "1548424";
const deadline = 1798662091;
const salt =
    "0x3ea3c465ec3715e69b86f53786ca82c1a1b0de1fd4db21ff3ad3db177c557b30";
const orderId =
    "0xc2bf88e3acd46c5893f7be6ab3faf6cce32ac494e05875eb8b71342e5d26f45c";
const signature =
    "0x424683197c50f44a3ad95d97bc7701c913cbc5771896bbb9f161e13249103aab0d8537b7db53e3fc90b7113410bda343b0e00cd0ab8f0d643c67bbcc7080dea41b";

function fixture() {
    const chainId = "ethereum";
    const input = { chainId: "tempo", currency: token, amount: units };
    const refund = { minimumAmount: "0", deadline, extraData: router };
    const output = target.output.toString();
    const word = (addr: string) => addr.slice(2).padStart(64, "0");
    const orderData = {
        version: "v1",
        solverChainId: "base",
        solver: "0xf70da97812cb96acdf810712aa562db8dfa3dbef",
        salt,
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
                    { ...refund, chainId, recipient: owner, currency: eth },
                ],
            },
        ],
        output: {
            chainId,
            payments: [
                {
                    recipient: owner,
                    currency: eth,
                    minimumAmount: output,
                    expectedAmount: output,
                },
            ],
            deadline,
            calls: [] as string[],
            extraData: router,
        },
        fees: [] as unknown[],
    };
    const amount = BigInt(units).toString(16).padStart(64, "0");
    const steps = [
        {
            id: "approve",
            to: token,
            data: "0x095ea7b3" + word(DEPOSITORY) + amount,
        },
        {
            id: "deposit",
            to: DEPOSITORY,
            data:
                "0xe8017952" +
                word(owner) +
                word(token) +
                amount +
                word(orderId),
        },
    ].map(({ id, to, data }) => ({
        id,
        requestId,
        kind: "transaction",
        items: [
            {
                status: "incomplete",
                data: { chainId: CHAIN, from: owner, to, data, value: "0" },
                check:
                    id === "deposit"
                        ? {
                              method: "GET",
                              endpoint:
                                  "/intents/status/v3?requestId=" + requestId,
                          }
                        : undefined,
            },
        ],
    }));
    const currencyIn = {
        currency: { chainId: CHAIN, address: token, decimals: 6 },
        amount: units,
        minimumAmount: units,
    };
    return {
        requestId,
        steps,
        details: {
            sender: owner,
            recipient: owner,
            currencyIn,
            refundCurrency: { ...currencyIn },
            currencyOut: {
                currency: { chainId: 1, address: eth, decimals: 18 },
                amount: output,
                minimumAmount: output,
            },
        },
        protocol: {
            v2: {
                orderData,
                orderId,
                orderSignature: signature,
                hubType: "onchain",
                paymentDetails: { ...input, depository: DEPOSITORY as string },
            },
        },
    };
}

const at = 1798057291;
beforeEach(() => {
    jest.spyOn(Date, "now").mockReturnValue(at * 1000);
});
afterEach(() => {
    jest.restoreAllMocks();
});

test("issues an immutable self top-up for the exact signed amount of ETH", async () => {
    const q = await validateRelayQuote(fixture(), target);
    expect(q).toEqual({
        ...target,
        units: BigInt(units),
        fee: 5000n,
        orderId,
        requestId,
        expires: at + 60,
    });
    expect(Object.isFrozen(q)).toBe(true);
    expect(isRelayQuote(q)).toBe(true);
    expect(isRelayQuote({ ...q })).toBe(false);
    expect(isRelayQuote(null)).toBe(false);
    jest.spyOn(Date, "now").mockReturnValue((at + 60) * 1000);
    expect(isRelayQuote(q)).toBe(false);
});

test("accepts the equivalent flat v3 response", async () => {
    const raw = fixture();
    const steps = raw.steps.map(({ id, kind, items }) => ({
        id,
        kind,
        ...items[0],
    }));
    expect(
        isRelayQuote(await validateRelayQuote({ ...raw, steps }, target))
    ).toBe(true);
});

test("expires five seconds before the protocol deadline, if earlier", async () => {
    jest.spyOn(Date, "now").mockReturnValue((deadline - 15) * 1000);
    const q = await validateRelayQuote(fixture(), target);
    expect(q.expires).toBe(deadline - 5);
    jest.spyOn(Date, "now").mockReturnValue((deadline - 5) * 1000);
    expect(isRelayQuote(q)).toBe(false);
    await expect(validateRelayQuote(fixture(), target)).rejects.toThrow();
});

test("never publishes a quote that expired during validation", async () => {
    jest.spyOn(Date, "now")
        .mockReturnValueOnce(at * 1000)
        .mockReturnValue((at + 60) * 1000);
    await expect(validateRelayQuote(fixture(), target)).rejects.toThrow();
});

test.each([
    { owner: other },
    { recipient: other },
    { destination: 8453 },
    { destination: 4217 },
    { output: 0n },
    { output: 1_999_999n },
])("rejects different host terms %p", async (change) => {
    await expect(
        validateRelayQuote(fixture(), { ...target, ...change } as RouteRequest)
    ).rejects.toThrow();
});

type Quote = ReturnType<typeof fixture>;
const mutations: [string, (raw: Quote) => void][] = [
    [
        "redirecting to router",
        (q) => (q.protocol.v2.orderData.output.payments[0].recipient = fill),
    ],
    [
        "different wallet",
        (q) => (q.protocol.v2.orderData.output.payments[0].recipient = other),
    ],
    [
        "swap amount differs from requested wei",
        (q) =>
            (q.protocol.v2.orderData.output.payments[0].expectedAmount = "1"),
    ],
    [
        "wrong decimal precision",
        (q) => (q.details.currencyOut.currency.decimals = 6),
    ],
    [
        "non-native output",
        (q) => (q.protocol.v2.orderData.output.payments[0].currency = token),
    ],
    ["wrong chain", (q) => (q.protocol.v2.orderData.output.chainId = "base")],
    ["zero input", (q) => (q.protocol.v2.paymentDetails.amount = "0")],
    [
        "bad signature",
        (q) => (q.protocol.v2.orderSignature = "0x" + "6".repeat(128) + "1b"),
    ],
    ["signed salt", (q) => (q.protocol.v2.orderData.salt = requestId)],
    ["untrusted solver", (q) => (q.protocol.v2.orderData.solver = other)],
    [
        "wrong depository",
        (q) => (q.protocol.v2.paymentDetails.depository = other),
    ],
    [
        "input amount above cap including fees",
        (q) => (q.protocol.v2.paymentDetails.amount = "14995001"),
    ],
    [
        "decimal coercion",
        (q) => (q.protocol.v2.paymentDetails.amount = "01548424"),
    ],
    ["extra call", (q) => q.protocol.v2.orderData.output.calls.push("0x00")],
    ["extra fee", (q) => q.protocol.v2.orderData.fees.push({})],
    [
        "extra payee",
        (q) =>
            q.protocol.v2.orderData.output.payments.push(
                q.protocol.v2.orderData.output.payments[0]
            ),
    ],
    [
        "lower output floor",
        (q) => (q.protocol.v2.orderData.output.payments[0].minimumAmount = "0"),
    ],
    [
        "altered refund",
        (q) => (q.protocol.v2.orderData.inputs[0].refunds[0].recipient = other),
    ],
    [
        "wrong second recovery route",
        (q) => (q.protocol.v2.orderData.inputs[0].refunds[1].recipient = other),
    ],
    [
        "different approval spender",
        (q) =>
            (q.steps[0].items[0].data.data =
                q.steps[0].items[0].data.data.replace(
                    DEPOSITORY.slice(2),
                    owner.slice(2)
                )),
    ],
    ["extra calldata", (q) => (q.steps[1].items[0].data.data += "00")],
    [
        "order commitment",
        (q) =>
            (q.steps[1].items[0].data.data =
                q.steps[1].items[0].data.data.slice(0, -64) +
                requestId.slice(2)),
    ],
    ["wrong deposit contract", (q) => (q.steps[1].items[0].data.to = other)],
    ["native transfer", (q) => (q.steps[1].items[0].data.value = "1")],
    ["extra step", (q) => q.steps.push(q.steps[0])],
    ["extra item", (q) => q.steps[0].items.push(q.steps[0].items[0])],
    ["request ID mismatch", (q) => (q.steps[1].requestId = orderId)],
    [
        "order ID reused as request",
        (q) => {
            q.requestId = orderId;
            q.steps.forEach((step) => (step.requestId = orderId));
            q.steps[1].items[0].check.endpoint =
                "/intents/status/v3?requestId=" + orderId;
        },
    ],
    ["incorrect receipt destination", (q) => (q.details.recipient = other)],
    [
        "untrusted status endpoint",
        (q) => (q.steps[1].items[0].check.endpoint = "https://example.com"),
    ],
];
test.each(mutations)("rejects %s", async (_, change) => {
    const raw = fixture();
    change(raw);
    await expect(validateRelayQuote(raw, target)).rejects.toThrow();
});
