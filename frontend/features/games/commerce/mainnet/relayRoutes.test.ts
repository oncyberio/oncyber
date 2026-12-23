/** @jest-environment node */
import { maxOutput, routeBody, type RouteRequest } from "./relayRoutes";
import { OUSD, RECIPIENT } from "./terms";

const owner = "0x" + "ab".repeat(20);
const request: RouteRequest = {
    owner,
    recipient: owner,
    destination: 1,
    output: 1_000_000_000_000_000n,
};

test.each([1n, request.output, 10_000_000_000_000_000n])(
    "requests exactly %s wei of native ETH for the payer",
    (output) => {
        const extras = {
            ...request,
            output,
            txs: [{ data: "0x1234" }],
            refundTo: "other",
            tradeType: "EXACT_INPUT",
        };
        expect(routeBody(extras)).toEqual({
            user: owner,
            recipient: owner,
            originChainId: 4217,
            originCurrency: OUSD.toLowerCase(),
            destinationChainId: 1,
            destinationCurrency: "0x" + "0".repeat(40),
            amount: output.toString(),
            tradeType: "EXACT_OUTPUT",
            explicitDeposit: true,
            includeProtocolData: true,
        });
    }
);

test.each([
    { destination: 8453 },
    { destination: 4217 },
    { destination: "1" },
    { recipient: "0x" + "2".repeat(40) },
    { recipient: undefined },
    { output: 0n },
    { output: -1n },
    { output: maxOutput + 1n },
    { output: "1000000000000000" },
    { output: 1e15 },
    { output: 1n << 256n },
])("rejects an unsupported output or recipient %p", (patch) => {
    expect(() => routeBody({ ...request, ...patch } as RouteRequest)).toThrow(
        "route"
    );
});

test.each([
    OUSD,
    RECIPIENT,
    "0x" + "0".repeat(40),
    "0X" + "a".repeat(40),
    "0x" + "z".repeat(40),
    "",
    undefined,
])("refuses an invalid or reserved wallet %s", (account) => {
    expect(() =>
        routeBody({ ...request, owner: account, recipient: account })
    ).toThrow("route");
});
