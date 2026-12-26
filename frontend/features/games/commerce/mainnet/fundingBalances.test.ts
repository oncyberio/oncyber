/** @jest-environment node */
import { readFundingBalances } from "./fundingBalances";
import { relaySources } from "./relayFunding";
import { CHAIN, OUSD, RECIPIENT } from "./terms";

jest.mock("@env", () => ({
    nodeEnv: {
        ETH_RPC: "https://ethereum.fixture",
        BASE_RPC: "https://base.fixture",
        POLYGON_RPC: "https://polygon.fixture",
        SOLANA_NETWORK: "https://solana.fixture",
    },
}));

const evm = "0x" + "ab".repeat(20);
const solana = "1".repeat(31) + "2";
const solanaId = 792703809;
const mint: string = relaySources.find((c) => c.id === solanaId).token;
const genesis = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const rpc = jest.fn();
const fetchBefore = global.fetch;
beforeEach(() => {
    rpc.mockReset();
    global.fetch = rpc;
});
afterEach(() => {
    global.fetch = fetchBefore;
    jest.useRealTimers();
});
const signal = () => new AbortController().signal;
const response = (...results: unknown[]) => ({
    ok: true,
    json: async () =>
        results.map((result, id) => ({ jsonrpc: "2.0", id, result })).reverse(),
});
const word = (units: bigint) => "0x" + units.toString(16).padStart(64, "0");

test("one read-only batch per EVM network returns exact stable and native units, irrespective of reply order", async () => {
    const chains = [
        { id: CHAIN, token: OUSD },
        ...relaySources.filter((c) => c.id !== solanaId),
    ];
    const units = 2n ** 90n + 3n;
    rpc.mockImplementation(async (_, options) => {
        const token = JSON.parse(options.body)[1].params[0].to;
        const { id } = chains.find((c) => c.token === token);
        const result = ["0x" + id.toString(16), word(units)];
        if (id !== CHAIN) result.push("0x0");
        return response(...result);
    });
    const update = jest.fn();
    const result = await readFundingBalances({ evm }, signal(), update);
    expect(rpc).toHaveBeenCalledTimes(chains.length);
    expect(update).toHaveBeenCalledTimes(chains.length);
    expect(Object.keys(update.mock.calls[0][0])).toHaveLength(1);
    expect(update).toHaveBeenLastCalledWith(result);
    for (const { id, token } of chains) {
        expect(result[id].stable).toBe(units);
        expect(result[id].native).toBe(id === CHAIN ? undefined : 0n);
        const [url, options] = rpc.mock.calls.find(([, o]) =>
            o.body.includes(token)
        );
        if (id === 8453) expect(url).toBe("https://base.fixture");
        expect(options).toMatchObject({
            method: "POST",
            credentials: "omit",
            redirect: "error",
            referrerPolicy: "no-referrer",
            cache: "no-store",
        });
        const batch = JSON.parse(options.body);
        expect(batch.map((r) => r.method)).toEqual([
            "eth_chainId",
            "eth_call",
            ...(id === CHAIN ? [] : ["eth_getBalance"]),
        ]);
        expect(batch[1].params).toEqual([
            { to: token, data: "0x70a08231" + "0".repeat(24) + evm.slice(2) },
            "latest",
        ]);
        if (id !== CHAIN) expect(batch[2].params).toEqual([evm, "latest"]);
    }
});

test("network mismatches, broken balances, HTTP failures and ambiguous batch IDs never count as zero", async () => {
    rpc.mockImplementation(async (url) => {
        if (url === "https://base.fixture")
            return response("0x2105", "0x05", "0x20");
        if (url === "https://ethereum.fixture")
            return response("0x1", word(0n), "0x0123");
        if (url === "https://polygon.fixture")
            return {
                ok: true,
                json: async () =>
                    [0, 0, 1].map((id) => ({
                        id,
                        jsonrpc: "2.0",
                        result: id === 0 ? "0x89" : word(1n),
                    })),
            };
        if (url === "https://rpc.tempo.xyz") return response("0x1", word(40n));
        if (url.includes("optimism")) return { ok: false };
        throw Error("offline");
    });
    expect(await readFundingBalances({ evm }, signal())).toEqual({
        8453: { native: 32n },
        1: { stable: 0n },
    });
});

test("an unconfigured build uses public browser-compatible RPCs", async () => {
    jest.resetModules();
    jest.doMock("@env", () => ({
        nodeEnv: {
            ETH_RPC: "https://ethereum-rpc.publicnode.com",
            BASE_RPC: "https://mainnet.base.org",
            POLYGON_RPC: "https://polygon-rpc.com",
            SOLANA_NETWORK: "https://api.mainnet-beta.solana.com",
        },
    }));
    const { readFundingBalances: read } = await import("./fundingBalances");
    rpc.mockResolvedValue({ ok: false });
    await read({ evm, solana }, signal());
    expect(rpc.mock.calls.map(([url]) => url)).toEqual(
        expect.arrayContaining([
            "https://base-rpc.publicnode.com",
            "https://polygon-bor-rpc.publicnode.com",
            "https://arbitrum-one-rpc.publicnode.com",
            "https://solana-rpc.publicnode.com",
        ])
    );
});

const account = (amount: string, state = "initialized") => ({
    owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    data: {
        program: "spl-token",
        parsed: {
            type: "account",
            info: {
                mint,
                owner: solana,
                state,
                tokenAmount: { amount, decimals: 6, uiAmount: 99 },
            },
        },
    },
});
test("Solana reads only the mainnet owner's USDC associated token account and keeps lamports separate", async () => {
    const value = account("2000011");
    rpc.mockResolvedValue(response(genesis, { value }, { value: 12000000 }));
    expect(await readFundingBalances({ solana }, signal())).toEqual({
        [solanaId]: { stable: 2000011n, native: 12000000n },
    });
    expect(rpc).toHaveBeenCalledTimes(1);
    const [url, options] = rpc.mock.calls[0];
    expect(url).toBe("https://solana.fixture");
    const calls = JSON.parse(options.body);
    expect(calls.map((c) => c.method)).toEqual([
        "getGenesisHash",
        "getAccountInfo",
        "getBalance",
    ]);
    expect(calls[1].params).toEqual([
        "G9xKTRhM57AL4my3ZRVNqM95mxtACgKdNRPX6EVhB7hv",
        { encoding: "jsonParsed", commitment: "confirmed" },
    ]);
    expect(calls[2].params).toEqual([solana, { commitment: "confirmed" }]);
});

test("Solana cluster and token-account checks permit a valid zero but reject malformed assets", async () => {
    const token = account("6500000");
    const read = () => readFundingBalances({ solana }, signal());
    rpc.mockResolvedValueOnce(
        response("devnet", { value: token }, { value: 0 })
    );
    expect(await read()).toEqual({});
    rpc.mockResolvedValueOnce(response(genesis, { value: null }, { value: 0 }));
    expect(await read()).toEqual({ [solanaId]: { stable: 0n, native: 0n } });
    rpc.mockResolvedValueOnce(
        response(genesis, { value: account("123456", "frozen") }, { value: 0 })
    );
    expect(await read()).toEqual({ [solanaId]: { stable: 0n, native: 0n } });
    const wrong = account("1234");
    wrong.data.parsed.info.mint = mint.toLowerCase();
    for (const value of [[token, token], wrong, account("2.3")]) {
        rpc.mockResolvedValueOnce(
            response(genesis, { value }, { value: Number.MAX_SAFE_INTEGER + 1 })
        );
        expect(await read()).toEqual({});
    }
});

test("no addresses, malformed accounts, and an already cancelled request never start discovery", async () => {
    for (const input of [
        {},
        { evm: RECIPIENT },
        { evm: "user-id", solana: "not-a-key" },
        { solana: "1".repeat(32) },
    ]) {
        expect(await readFundingBalances(input, signal())).toEqual({});
    }
    const controller = new AbortController();
    controller.abort();
    expect(
        await readFundingBalances({ evm, solana }, controller.signal)
    ).toEqual({});
    expect(rpc).not.toHaveBeenCalled();
});

test("cancellation stops queued reads and prevents late updates even when fetch ignores abort", async () => {
    const update = jest.fn();
    rpc.mockReturnValue(new Promise(() => {}));
    const controller = new AbortController();
    const reading = readFundingBalances(
        { evm, solana },
        controller.signal,
        update
    );
    controller.abort();
    expect(await reading).toEqual({});
    expect(rpc).toHaveBeenCalledTimes(3);
    expect(rpc.mock.calls.every(([, r]) => r.signal.aborted)).toBe(true);
    expect(update).not.toHaveBeenCalled();
});

test("a hung endpoint cannot starve queued reads or hold the picker open forever", async () => {
    const realTimer = setTimeout;
    jest.useFakeTimers();
    rpc.mockReturnValue(new Promise(() => {}));
    const reading = readFundingBalances({ evm, solana }, signal());
    await new Promise<void>((resolve) => realTimer(resolve, 0));
    expect(rpc).toHaveBeenCalledTimes(4);
    for (const count of [8, 8]) {
        jest.advanceTimersByTime(1950);
        await new Promise<void>((resolve) => realTimer(resolve, 0));
        expect(rpc).toHaveBeenCalledTimes(count);
    }
    expect(await reading).toEqual({});
    expect(rpc).toHaveBeenCalledTimes(8);
    expect(rpc.mock.calls.every(([, r]) => r.signal.aborted)).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
});
