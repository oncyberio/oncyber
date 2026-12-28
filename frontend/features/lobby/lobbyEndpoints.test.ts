import {
    invalidateLobbyEndpoint,
    parseLobbyEndpoints,
    selectLobbyEndpoint,
} from "./lobbyEndpoints";

beforeEach(() => {
    globalThis.fetch = jest.fn();
    invalidateLobbyEndpoint();
    delete process.env.NEXT_PUBLIC_LOBBY_REGION;
});
afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
});

test("regional endpoints are bounded deployment configuration, never arbitrary insecure URLs", () => {
    expect(
        parseLobbyEndpoints(
            JSON.stringify([
                { id: "eu", httpUrl: "https://eu.example.com" },
                { id: "local", httpUrl: "http://127.0.0.1:2568" },
                { id: "bad", httpUrl: "http://example.com" },
                { id: "secret", httpUrl: "https://user:pass@example.com" },
                { id: "eu", httpUrl: "https://duplicate.example.com" },
            ])
        )
    ).toEqual([
        {
            id: "eu",
            httpUrl: "https://eu.example.com",
            wsUrl: "wss://eu.example.com",
        },
        {
            id: "local",
            httpUrl: "http://127.0.0.1:2568",
            wsUrl: "ws://127.0.0.1:2568",
        },
    ]);
});

test("selection ignores incompatible servers and caches a reachable v1 region", async () => {
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation(
        async (url) =>
            ({
                ok: true,
                json: async () => ({
                    lobbyProtocol: String(url).includes("eu.") ? 1 : 0,
                }),
            } as Response)
    );
    const config = JSON.stringify([
        { id: "us", httpUrl: "https://us.example.com" },
        { id: "eu", httpUrl: "https://eu.example.com" },
    ]);
    expect(
        (await selectLobbyEndpoint(new AbortController().signal, config)).id
    ).toBe("eu");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await selectLobbyEndpoint(new AbortController().signal, config);
    expect(fetchMock).toHaveBeenCalledTimes(3);
});

test.each([false, true])(
    "one region gets a single health check, even on a cold connection (pinned=%s)",
    async (pinned) => {
        jest.useFakeTimers();
        const regions = [
            { id: "dev", httpUrl: "https://dev.example.com", protocol: 2 },
        ];
        if (pinned) {
            process.env.NEXT_PUBLIC_LOBBY_REGION = "dev";
            regions.push({
                id: "eu",
                httpUrl: "https://eu.example.com",
                protocol: 2,
            });
        }
        (globalThis.fetch as jest.Mock).mockImplementationOnce(
            (_url, { signal }) =>
                new Promise((resolve, reject) => {
                    signal.addEventListener("abort", () => reject(new Error()));
                    setTimeout(
                        () =>
                            resolve({
                                ok: true,
                                json: async () => ({ lobbyProtocol: 2 }),
                            }),
                        2000
                    );
                })
        );
        const selection = selectLobbyEndpoint(
            new AbortController().signal,
            JSON.stringify(regions)
        );
        jest.advanceTimersByTime(2000);
        await expect(selection).resolves.toMatchObject(regions[0]);
        expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    }
);

test("a stalled single-region check respects cancellation and its own deadline", async () => {
    jest.useFakeTimers();
    const config = JSON.stringify([
        { id: "dev", httpUrl: "https://dev.example.com", protocol: 2 },
    ]);
    (globalThis.fetch as jest.Mock).mockImplementation(
        (_url, { signal }) =>
            new Promise((_resolve, reject) =>
                signal.addEventListener("abort", () => reject(new Error()))
            )
    );
    const controller = new AbortController();
    const cancelled = selectLobbyEndpoint(controller.signal, config);
    controller.abort();
    await expect(cancelled).rejects.toThrow("cancelled");
    const stalled = selectLobbyEndpoint(new AbortController().signal, config);
    jest.advanceTimersByTime(4000);
    await expect(stalled).rejects.toThrow("No lobby region");
});

test("explicit region routing does not fall back into an unrelated legacy room", async () => {
    jest.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    await expect(
        selectLobbyEndpoint(
            new AbortController().signal,
            JSON.stringify([{ id: "eu", httpUrl: "https://eu.example.com" }])
        )
    ).rejects.toThrow("No lobby region");
    const aborted = new AbortController();
    aborted.abort();
    await expect(selectLobbyEndpoint(aborted.signal)).rejects.toThrow(
        "cancelled"
    );
});

test("invalid explicit regional configuration never silently selects legacy Arena", async () => {
    await expect(
        selectLobbyEndpoint(new AbortController().signal, "{broken json")
    ).rejects.toThrow("No valid lobby regions");
    await expect(
        selectLobbyEndpoint(new AbortController().signal, "[]")
    ).rejects.toThrow("No valid lobby regions");
    expect(globalThis.fetch).not.toHaveBeenCalled();
});

test("shared world protocol is an explicit endpoint opt-in and health version must match", async () => {
    const config = JSON.stringify([
        { id: "world", httpUrl: "http://127.0.0.1:2580", protocol: 2 },
    ]);
    expect(parseLobbyEndpoints(config)[0]).toMatchObject({ protocol: 2 });
    expect(
        parseLobbyEndpoints(
            JSON.stringify([
                { id: "invalid", httpUrl: "https://example.com", protocol: 3 },
            ])
        )
    ).toEqual([]);
    (globalThis.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({ lobbyProtocol: 2 }),
    });
    expect(
        await selectLobbyEndpoint(new AbortController().signal, config)
    ).toMatchObject({ protocol: 2 });
    invalidateLobbyEndpoint();
    (globalThis.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => ({ lobbyProtocol: 1 }),
    });
    await expect(
        selectLobbyEndpoint(new AbortController().signal, config)
    ).rejects.toThrow("No lobby region");
});
