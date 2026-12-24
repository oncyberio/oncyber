/** @jest-environment node */
import {
    compareFunding,
    fundingCandidates,
    fundingLink,
    fundingOptions,
    fundingUnits,
    nativeAmount,
    nowSeconds,
} from "./fundingOptions";
import { solanaId, type FundingQuote } from "./fundingAssets";
import { CHAIN, OUSD } from "./terms";
import { relaySources } from "./relayFunding";

const evm = "0x" + "ab".repeat(20);
const owner = "0x" + "12".repeat(20);
const solana = "9xQeWvG816bUx9EPfEZP1U8hVhnktZRewRiQCcLsPkZ4";
const quote = (extra: Partial<FundingQuote> = {}): FundingQuote => ({
    source: evm,
    id: 8453,
    kind: "stable",
    input: "5000000",
    inputUsd: "5000000",
    output: "4980000",
    gas: "1000",
    gasUsd: "1000",
    expires: nowSeconds() + 25,
    ...extra,
});
const balances = {
    [CHAIN]: { stable: 4_900_000n },
    8453: { stable: 7_000_000n, native: 2000n },
    1: { stable: 99_000_000n, native: 8_000_000_000_000_000n },
    [solanaId]: { stable: 4_999_999n, native: 200_000_000n },
};

test("only considers relevant senders, known balances and exact cent amounts", () => {
    expect(fundingUnits("5.01")).toBe(5010000n);
    for (const amt of ["0.04", "15.01", "5.001", "NaN", "1e1"])
        expect(fundingCandidates({ evm }, balances, amt)).toEqual([]);
    expect(fundingCandidates({ solana }, balances, "5")).toEqual([
        { id: solanaId, source: solana, kind: "native" },
    ]);
    expect(
        fundingCandidates(
            { evm },
            { 8453: { stable: 4_999_999n }, 1: { stable: 5_000_000n } },
            "5"
        )
    ).toEqual([{ id: 1, source: evm, kind: "stable" }]);
    expect(
        fundingCandidates({ evm }, { [CHAIN]: { stable: 5_000_000n } }, "5")
    ).toEqual([]);
});

test("compares total cost including sender gas without charging the bridge fee twice", () => {
    const all = fundingOptions({ evm }, balances, "5", [
        quote({ id: 1, output: "4999900", gasUsd: "40000" }),
        quote(),
        quote({
            id: 1,
            kind: "native",
            input: "2400000000000000",
            gasUsd: "2000",
            output: "4999000",
        }),
    ]);
    expect(all.map((o) => [o.id, o.kind, o.cost, o.blocked])).toEqual([
        [1, "native", 3000n, false],
        [8453, "stable", 21000n, false],
        [1, "stable", 40100n, false],
        [CHAIN, "stable", 5000n, true],
    ]);
    const direct = fundingOptions(
        { evm },
        { ...balances, [CHAIN]: { stable: 5001000n } },
        "5",
        [quote()],
        1000n
    );
    expect(direct[0]).toMatchObject({ id: CHAIN, blocked: false, cost: 1000n });
});

test("stable and native options must cover the fee paid in the native token", () => {
    const native = quote({ id: 1, kind: "native", input: "8000000000000000" });
    const offers = fundingOptions(
        { evm },
        { ...balances, 8453: { stable: 8_000_000n, native: 999n } },
        "5",
        [native, quote()]
    );
    expect(offers).toHaveLength(3);
    expect(offers.every((o) => o.blocked)).toBe(true);
    for (const offer of offers)
        expect(
            fundingLink(owner, offer.id, offer.kind, "5", offer)
        ).toBeUndefined();
    expect(
        fundingOptions({ evm }, { 8453: { stable: 7_000_000n } }, "5", [
            quote(),
        ])[0].blocked
    ).toBe(true);
});

test("manual native reviews use the quoted token amount in human units, with a fixed destination", () => {
    expect(nativeAmount("1234567890123456", 18)).toBe("0.001234567890123456");
    expect(nativeAmount("1000000000", 9)).toBe("1");
    const q = quote({
        source: solana,
        id: solanaId,
        kind: "native",
        input: "50000000",
    });
    const [option] = fundingOptions({ solana }, balances, "5", [q]);
    expect(option.available).toBe(20_000_000n);
    const url = new URL(fundingLink(owner, solanaId, "native", "5", option));
    expect(url.origin).toBe("https://relay.link");
    expect(url.searchParams.get("amount")).toBe("0.05");
    expect(url.searchParams.get("fromCurrency")).toBe("1".repeat(32));
    expect(url.searchParams.get("toCurrency")).toBe(OUSD.toLowerCase());
    expect(url.searchParams.get("toAddress")).toBe(owner);
    expect(fundingLink(owner, 1, "native", "5", option)).toBeUndefined();
    expect(
        fundingLink(owner, solanaId, "native", "10", option)
    ).toBeUndefined();
    q.expires = nowSeconds();
    expect(fundingLink(owner, solanaId, "native", "5", option)).toBeUndefined();
    expect(fundingLink(owner, 1, "native", "5")).toBeUndefined();
    expect(
        new URL(fundingLink(owner, 1, "stable", "5")).searchParams.get(
            "fromCurrency"
        )
    ).toBe(relaySources.find((s) => s.id === 1).token);
});

test("a stale quote or ambiguous response cannot supply a suggestion", () => {
    const q = quote();
    for (const quotes of [
        [q, q],
        [quote({ expires: nowSeconds() })],
        [quote({ source: owner })],
        [quote({ input: "5100000" })],
        [quote({ output: "-1" })],
        [quote({ inputUsd: "4900000" })],
        [quote({ gas: "1.2" })],
        [quote({ gas: "0" })],
        [quote({ gasUsd: "0" })],
        [quote({ gas: "1".repeat(90) })],
        [quote({ output: "99000000" })],
    ]) {
        expect(
            fundingOptions({ evm }, { 8453: balances[8453] }, "5", quotes)
        ).toEqual([]);
    }
});

test("quote lookup only sends the shortlisted sources, never wallet balances or executable transactions", async () => {
    const original = global.fetch;
    const fetcher = jest.fn(async (input, init) => {
        const response = (value: unknown) =>
            ({ ok: true, json: async () => value } as Response);
        const body = JSON.parse(String(init.body));
        if (input === "https://rpc.tempo.xyz") {
            expect(body.map((r) => r.method)).toEqual([
                "eth_estimateGas",
                "eth_gasPrice",
            ]);
            expect(body[0].params[0].to).toBe(OUSD);
            return response([
                { id: 2, result: "0x3b9aca00" },
                { id: 1, result: "0x10000" },
            ]);
        }
        expect(input).toBe("/api/commerce/funding-quotes");
        expect(body).toEqual({
            owner,
            amount: "5",
            routes: [
                { id: 8453, kind: "stable", source: evm },
                { id: 8453, kind: "native", source: evm },
            ],
        });
        return response({ quotes: [quote()] });
    });
    global.fetch = fetcher;
    try {
        const controller = new AbortController();
        const data = { 8453: balances[8453], [CHAIN]: { stable: 6_000_000n } };
        const result = await compareFunding(
            { evm },
            data,
            owner,
            "5",
            controller.signal
        );
        expect(result.map((o) => [o.id, o.cost])).toEqual([
            [CHAIN, 66n],
            [8453, 21000n],
        ]);
        controller.abort();
        expect(
            await compareFunding({ evm }, data, owner, "5", controller.signal)
        ).toEqual([]);
        expect(fetcher).toHaveBeenCalledTimes(2);
    } finally {
        global.fetch = original;
    }
});
