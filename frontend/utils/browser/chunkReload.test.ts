import {
    isChunkLoadError,
    reloadForChunkError,
    watchChunkErrors,
    withChunkReload,
    withLocalChunkRetry,
} from "./chunkReload";

const chunkError = Object.assign(
    new Error(
        "Loading chunk 6320 failed. (timeout: /_next/static/chunks/6320.js)"
    ),
    {
        name: "ChunkLoadError",
    }
);

function memoryStorage() {
    const data = new Map<string, string>();
    return {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => void data.set(k, v),
    } as any;
}

test("recognises chunk failures only", () => {
    expect(isChunkLoadError(chunkError)).toBe(true);
    expect(isChunkLoadError(new Error("Loading CSS chunk 12 failed"))).toBe(
        true
    );
    expect(
        isChunkLoadError(
            new TypeError("Failed to fetch dynamically imported module: /x.js")
        )
    ).toBe(true);
    expect(isChunkLoadError(new Error("Cannot read properties of null"))).toBe(
        false
    );
    expect(isChunkLoadError(undefined)).toBe(false);
});

test("reloads once, not again within a minute", () => {
    const storage = memoryStorage();
    const reload = jest.fn();
    expect(
        reloadForChunkError(chunkError, { storage, reload, now: 1_000_000 })
    ).toBe(true);
    expect(
        reloadForChunkError(chunkError, { storage, reload, now: 1_030_000 })
    ).toBe(false);
    expect(
        reloadForChunkError(chunkError, { storage, reload, now: 1_070_000 })
    ).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
});

test("other errors never reload", () => {
    const reload = jest.fn();
    reloadForChunkError(new Error("boom"), {
        storage: memoryStorage(),
        reload,
    });
    expect(reload).not.toHaveBeenCalled();
});

test("without storage it doesn't risk a loop", () => {
    const reload = jest.fn();
    const storage = {
        getItem: () => {
            throw new Error("blocked");
        },
        setItem: jest.fn(),
    } as any;
    expect(reloadForChunkError(chunkError, { storage, reload })).toBe(false);
    expect(reload).not.toHaveBeenCalled();
});

test("a sessionStorage that throws on access doesn't break the listener", () => {
    const reload = jest.fn();
    Object.defineProperty(globalThis, "sessionStorage", {
        configurable: true,
        get() {
            throw new Error("SecurityError");
        },
    });
    try {
        expect(reloadForChunkError(new Error("unrelated"), { reload })).toBe(
            false
        );
        expect(reloadForChunkError(chunkError, { reload })).toBe(false);
        expect(reload).not.toHaveBeenCalled();
    } finally {
        delete (globalThis as any).sessionStorage;
    }
});

test("a failed dynamic loader is reported, then fails as before", async () => {
    const report = jest.fn();
    const loader = withChunkReload(() => Promise.reject(chunkError), report);
    await expect(loader()).rejects.toBe(chunkError);
    expect(report).toHaveBeenCalledWith(chunkError);
    const fine = withChunkReload(() => Promise.resolve("module"), report);
    await expect(fine()).resolves.toBe("module");
    expect(report).toHaveBeenCalledTimes(1);
});

test("only the duplicate rejection of a locally retryable chunk is handled", async () => {
    const target = new EventTarget();
    const stop = watchChunkErrors(target as Window);
    const reject = (reason: unknown) => {
        const event = Object.assign(
            new Event("unhandledrejection", { cancelable: true }),
            { reason }
        );
        target.dispatchEvent(event);
        return event.defaultPrevented;
    };
    const failure = new Error(chunkError.message);
    const other = new Error("Render failed");
    const reload = jest.fn();
    (globalThis as any).window = { location: { reload } };
    try {
        for (const error of [failure, other]) {
            const run = withLocalChunkRetry(() => Promise.reject(error));
            await expect(run()).rejects.toBe(error);
        }
        expect(reject(failure)).toBe(true);
        expect(reload).not.toHaveBeenCalled();
        expect(reject(new Error(failure.message))).toBe(false);
        expect(reject(other)).toBe(false);
        expect(reload).toHaveBeenCalledTimes(1);
    } finally {
        stop();
        delete (globalThis as any).window;
    }
    expect(reject(failure)).toBe(false);
});
