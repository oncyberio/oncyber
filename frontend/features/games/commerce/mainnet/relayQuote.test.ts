/** @jest-environment node */
import origins from "./origins.json";
import type { RouteRequest } from "./relayRoutes";
import { OUSD, RECIPIENT } from "./terms";

const mockValidate = jest.fn();
jest.mock("./relayOrder", () => ({
    validateRelayQuote: (...args: unknown[]) => mockValidate(...args),
}));

const intent: RouteRequest = {
    owner: "0x" + "12".repeat(20),
    recipient: "0x" + "12".repeat(20),
    destination: 1,
    output: 1_000_000_000_000_000n,
};
const eth = "0x" + "0".repeat(40);
const raw = { steps: [{ id: "never-execute", data: "opaque" }] };
const approved = Object.freeze({ orderId: "validated-order" });
const network = jest.fn();
const env = process.env;
const globals = ["fetch", "window", "location"].map((name) => ({
    name,
    prior: Object.getOwnPropertyDescriptor(globalThis, name),
}));

function preview(
    authenticated: boolean,
    origin = origins.preview,
    framed = false
) {
    process.env = {
        ...env,
        NEXT_PUBLIC_GAME_TEMPO_ORIGIN: origin,
        NEXT_PUBLIC_GAME_RELAY_V3: authenticated ? "1" : "",
        GAME_RELAY_API_KEY: "never-in-the-browser",
    };
    const page = { location: { origin } };
    Object.assign(page, { top: framed ? {} : page });
    Object.defineProperty(globalThis, "location", {
        configurable: true,
        value: page.location,
    });
    Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: page,
    });
    let get: (route: RouteRequest, signal: AbortSignal) => Promise<unknown>;
    jest.isolateModules(() => {
        get = require("./relayQuote").getRelayQuote;
    });
    return get;
}

beforeEach(() => {
    mockValidate.mockReset().mockResolvedValue(approved);
    globalThis.fetch = network.mockReset().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => raw,
    });
});
afterEach(() => {
    jest.useRealTimers();
    process.env = env;
    for (const { name, prior } of globals) {
        if (prior) Object.defineProperty(globalThis, name, prior);
        else Reflect.deleteProperty(globalThis, name);
    }
});

describe.each([false, true])("Relay preview with server proxy %s", (proxy) => {
    test("forwards only the intended fields and validates the response against the original request", async () => {
        const get = preview(proxy);
        const route = {
            ...intent,
            notes: "local only",
            token: "unused",
            txs: [{ data: "0xff" }],
        };
        const result = get(route, new AbortController().signal);
        route.output = 15_000_000n;
        route.recipient = RECIPIENT;
        expect(await result).toBe(approved);
        expect(network).toHaveBeenCalledTimes(1);
        const [url, options] = network.mock.calls[0];
        expect(url).toBe(
            proxy ? "/api/commerce/relay" : "https://api.relay.link/quote/v2"
        );
        expect(options).toMatchObject({
            method: "POST",
            cache: "no-store",
            redirect: "error",
            credentials: proxy ? "same-origin" : "omit",
            mode: proxy ? "same-origin" : "cors",
            // A same-origin POST with no-referrer would send a null Origin.
            referrerPolicy: proxy ? "strict-origin" : "no-referrer",
        });
        expect(options.headers).toEqual({
            "Content-Type": "application/json",
            ...(proxy && { "X-OC-Relay": "1" }),
        });
        expect(JSON.parse(options.body)).toEqual(
            proxy
                ? { ...intent, output: "1000000000000000" }
                : {
                      user: intent.owner,
                      recipient: intent.recipient,
                      originChainId: 4217,
                      originCurrency: OUSD.toLowerCase(),
                      destinationChainId: 1,
                      destinationCurrency: eth,
                      tradeType: "EXACT_OUTPUT",
                      amount: "1000000000000000",
                      explicitDeposit: true,
                      includeProtocolData: true,
                  }
        );
        expect(mockValidate).toHaveBeenCalledTimes(1);
        expect(mockValidate).toHaveBeenCalledWith(raw, intent);
        expect(Object.isFrozen(mockValidate.mock.calls[0][1])).toBe(true);
    });

    test("refuses production, frames, and a preview bundle served from a different site", async () => {
        const { signal } = new AbortController();
        await expect(
            preview(proxy, origins.production)(intent, signal)
        ).rejects.toThrow("route");
        await expect(
            preview(proxy, origins.preview, true)(intent, signal)
        ).rejects.toThrow("route");
        const get = preview(proxy);
        Object.assign(location, { origin: "https://other.test" });
        await expect(get(intent, signal)).rejects.toThrow("route");
        expect(network).not.toHaveBeenCalled();
    });

    test("validates the route and output bounds before any data leaves the browser", async () => {
        const get = preview(proxy);
        const { signal } = new AbortController();
        for (const patch of [
            { output: 0n },
            { output: 10_000_000_000_000_001n },
            { output: 100000 },
            { destination: 792703809 },
            { destination: 4217 },
            { owner: RECIPIENT },
            { owner: OUSD },
            { recipient: eth },
            { recipient: "0x" + "34".repeat(20) },
        ]) {
            await expect(
                get({ ...intent, ...patch } as RouteRequest, signal)
            ).rejects.toThrow("route");
        }
        expect(network).not.toHaveBeenCalled();
        expect(mockValidate).not.toHaveBeenCalled();
    });

    test("rejects errors without retrying, switching endpoints, or using unvalidated data", async () => {
        const get = preview(proxy);
        const { signal } = new AbortController();
        network.mockResolvedValueOnce({ ok: false, status: 429 });
        await expect(get(intent, signal)).rejects.toThrow("relay-busy");
        network.mockResolvedValueOnce({ ok: false, status: 401 });
        await expect(get(intent, signal)).rejects.toThrow("route");
        network.mockRejectedValueOnce(Error("offline"));
        await expect(get(intent, signal)).rejects.toThrow();
        network.mockResolvedValueOnce({
            ok: true,
            json: async () => {
                throw Error("invalid JSON");
            },
        });
        await expect(get(intent, signal)).rejects.toThrow();
        expect(mockValidate).not.toHaveBeenCalled();
        mockValidate.mockRejectedValueOnce(Error("invalid order"));
        await expect(get(intent, signal)).rejects.toThrow("invalid order");
        expect(network).toHaveBeenCalledTimes(5);
    });

    test("a cancellation or timeout stops pending fetches and JSON parsing", async () => {
        jest.useFakeTimers();
        const get = preview(proxy);
        const controller = new AbortController();
        network.mockImplementationOnce(() => new Promise(() => {}));
        const task = get(intent, controller.signal);
        controller.abort();
        await expect(task).rejects.toMatchObject({ name: "AbortError" });
        expect(network.mock.calls[0][1].signal.aborted).toBe(true);
        await expect(get(intent, controller.signal)).rejects.toMatchObject({
            name: "AbortError",
        });
        expect(network).toHaveBeenCalledTimes(1);
        network.mockResolvedValueOnce({
            ok: true,
            json: () => new Promise(() => {}),
        });
        const late = get(intent, new AbortController().signal);
        await Promise.resolve();
        jest.advanceTimersByTime(12001);
        await expect(late).rejects.toMatchObject({ name: "AbortError" });
        expect(network.mock.calls[1][1].signal.aborted).toBe(true);
        expect(mockValidate).not.toHaveBeenCalled();
    });
});
