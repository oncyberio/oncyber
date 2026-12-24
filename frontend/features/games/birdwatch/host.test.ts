/** @jest-environment node */
import { holdGamePause } from "../contract/gamePause";
import { readBirdSnapshot, type Sighting } from "./birds";
import { watchBirds } from "./host";

jest.mock("./birds", () => ({ readBirdSnapshot: jest.fn() }));
const read = readBirdSnapshot as jest.MockedFunction<typeof readBirdSnapshot>;
type Inline = Parameters<typeof watchBirds>[4];
const origin = "https://oncyber-git-dev-commerce-oncyber.vercel.app";
const pair = { bird: 5, sanctuary: 1, name: "Momo", place: "Meadow" };
const sighting = { ...pair, block: 93, fee: 441_540_000_000_000n };
const snapshot = { block: 93, time: 1_900_000_000, rows: [sighting] };
const pollAt = (1_606_824_023 + 12 * 10_000_000 + 4) * 1000;
const request = { type: "oncyber:game:request-birds" };
const observe = { type: "oncyber:game:observe-bird", bird: 5, sanctuary: 1 };
const focus = { ...observe, type: "oncyber:game:bird-focus" };
const list = { type: "oncyber:game:bird-list", pairs: [pair], paid: true };
const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
const flush = async () => {
    await Promise.resolve();
    await Promise.resolve();
};
let dispose: () => void;
beforeEach(() => {
    jest.useFakeTimers();
    read.mockReset().mockResolvedValue(snapshot);
});
afterEach(() => {
    dispose?.();
    jest.useRealTimers();
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "document");
    if (oldNavigator)
        Object.defineProperty(globalThis, "navigator", oldNavigator);
    else Reflect.deleteProperty(globalThis, "navigator");
});

function events() {
    const map = new Map<string, Function>();
    return {
        addEventListener: (name: string, callback: Function) =>
            map.set(name, callback),
        removeEventListener: (name: string, callback: Function) => {
            if (map.get(name) === callback) map.delete(name);
        },
        emit: (name: string, value?: unknown) => map.get(name)?.(value),
    };
}
const channel = () => ({
    postMessage: jest.fn(),
    close: jest.fn(),
    onmessage: null as ((event: { data: unknown }) => void) | null,
});

function visit(
    paid = true,
    host = origin,
    nested = false,
    park = false,
    inline?: Inline
) {
    const win = {
        ...events(),
        location: { origin: host },
        top: null,
        parent: null,
    };
    win.top = nested ? {} : win;
    win.parent = win;
    const source = { postMessage: jest.fn() };
    const frame = {
        ...events(),
        src: "/hosted/release",
        contentWindow: source,
        isConnected: true,
        inert: false,
    };
    const doc = {
        ...events(),
        activeElement: frame,
        hidden: false,
        visibilityState: "visible",
        hasFocus: () => true,
    };
    const activation = { isActive: true };
    Object.assign(globalThis, { window: win, document: doc });
    Object.defineProperty(globalThis, "navigator", {
        configurable: true,
        value: { userActivation: activation },
    });
    const cleanup = jest.fn();
    const present = jest.fn(
        (_s: Sighting, _close: (ok: boolean) => void) => cleanup
    );
    dispose = watchBirds(
        frame as unknown as HTMLIFrameElement,
        paid,
        present,
        park,
        inline
    );
    function send(data: unknown, options: object = {}) {
        win.emit("message", {
            isTrusted: true,
            source,
            origin: "null",
            ports: [],
            data,
            ...options,
        });
    }
    function offer(data: unknown = observe, options: object = {}) {
        const port = channel();
        send(data, { ports: [port], ...options });
        return port;
    }
    return {
        frame,
        doc,
        win,
        activation,
        source,
        present,
        cleanup,
        offer,
        send,
    };
}
function closed(port: ReturnType<typeof channel>) {
    expect(port.postMessage.mock.calls).toEqual([["closed"]]);
    expect(port.close).toHaveBeenCalledTimes(1);
}

function focusedPark() {
    jest.setSystemTime(pollAt);
    const dismiss = jest.fn();
    const inline = jest.fn<ReturnType<Inline>, Parameters<Inline>>(
        () => dismiss
    );
    const park = visit(true, origin, false, true, inline);
    park.activation.isActive = false;
    return { ...park, inline, dismiss };
}

test("focus only displays a host invitation, never accepts approval from the private port", async () => {
    const { activation, offer, present, inline, dismiss, source } =
        focusedPark();
    await flush();
    closed(offer()); // A regular observation still needs a gesture.
    const port = offer(focus);
    expect(inline).toHaveBeenCalledWith(
        sighting,
        expect.any(Function),
        expect.any(Function)
    );
    activation.isActive = true;
    closed(offer(focus));
    closed(offer());
    for (const data of [
        "submitted",
        "confirmed",
        "leave",
        true,
        { cancel: true },
        observe,
    ])
        port.onmessage({ data });
    expect(port.postMessage.mock.calls).toEqual([["inline"]]);
    expect(inline).toHaveBeenCalledTimes(1);
    expect(present).not.toHaveBeenCalled();
    expect(dismiss).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(1);
    expect(source.postMessage).toHaveBeenCalledTimes(1);
    port.onmessage({ data: "cancel" });
    inline.mock.calls[0][1]("confirmed");
    expect(port.postMessage.mock.calls).toEqual([["inline"], ["closed"]]);
    expect(port.close).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledTimes(1);
    const regular = offer();
    closed(offer(focus));
    present.mock.calls[0][1](false);
    closed(regular);
});

test("a submitted observation can settle after its own mint moves the bird and cancels the game port", async () => {
    const { offer, inline, dismiss, source } = focusedPark();
    await flush();
    const port = offer(focus);
    const [, finish, submitted] = inline.mock.calls[0];
    submitted();
    read.mockResolvedValue({
        ...snapshot,
        block: 94,
        rows: [{ ...sighting, block: 94, bird: 6 }],
    });
    jest.advanceTimersByTime(12_000);
    await flush();
    expect(source.postMessage).toHaveBeenLastCalledWith(
        expect.objectContaining({ pairs: [{ ...pair, bird: 6 }] }),
        "*"
    );
    port.onmessage({ data: "cancel" });
    port.onmessage({ data: "confirmed" });
    // The old price would expire before the next block confirms the mint.
    jest.advanceTimersByTime(12_000);
    await flush();
    expect(dismiss).not.toHaveBeenCalled();
    expect(port.postMessage.mock.calls).toEqual([["inline"]]);
    closed(offer({ ...focus, bird: 6 }));
    expect(inline).toHaveBeenCalledTimes(1);
    finish("confirmed");
    finish("confirmed");
    expect(port.postMessage.mock.calls).toEqual([["inline"], ["confirmed"]]);
    expect(port.close).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledTimes(4);
});

test("a late submission signal cannot protect a different offer from cancellation", async () => {
    const { offer, inline, dismiss } = focusedPark();
    await flush();
    const first = offer(focus);
    first.onmessage({ data: "cancel" });
    const next = offer(focus);
    inline.mock.calls[0][2]();
    next.onmessage({ data: "cancel" });
    expect(next.postMessage.mock.calls).toEqual([["inline"], ["closed"]]);
    expect(dismiss).toHaveBeenCalledTimes(2);
});

test.each(["leave", "hidden", "blur", "pause", "timeout", "navigation"])(
    "receipt-only focus still respects %s",
    async (reason) => {
        const { offer, inline, dismiss, doc, win, frame } = focusedPark();
        await flush();
        const port = offer(focus);
        const [, finish, submitted] = inline.mock.calls[0];
        submitted();
        if (reason === "leave") finish("leave");
        if (reason === "hidden") {
            doc.hidden = true;
            doc.emit("visibilitychange");
        }
        if (reason === "blur") win.emit("blur");
        if (reason === "pause") {
            const resume = holdGamePause();
            resume();
        }
        if (reason === "timeout") jest.advanceTimersByTime(300_000);
        if (reason === "navigation") frame.emit("load");
        finish("confirmed");
        expect(port.postMessage.mock.calls).toEqual([
            ["inline"],
            [reason === "leave" ? "leave" : "closed"],
        ]);
        expect(port.close).toHaveBeenCalledTimes(1);
        expect(dismiss).toHaveBeenCalledTimes(1);
    }
);

test("only paid pinned visits with a host invitation handler can display a focus offer", async () => {
    const inline = jest.fn();
    for (const [paid, park, handler] of [
        [false, true, inline],
        [true, false, inline],
        [true, true, undefined],
    ] as const) {
        const { offer } = visit(paid, origin, false, park, handler);
        await flush();
        closed(offer(focus));
        dispose();
    }
    expect(inline).not.toHaveBeenCalled();
});

test("no grant, unavailable host or immediate cancellation leaves normal checkout usable", async () => {
    const { activation, inline, offer, present, dismiss } = focusedPark();
    await flush();
    inline.mockReturnValueOnce(undefined);
    closed(offer(focus));
    inline.mockImplementationOnce(() => {
        throw Error("busy");
    });
    closed(offer(focus));
    inline.mockImplementationOnce((_, finish) => {
        finish("closed");
        return dismiss;
    });
    closed(offer(focus));
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(present).not.toHaveBeenCalled();
    activation.isActive = true;
    const regular = offer();
    expect(present).toHaveBeenCalledWith(sighting, expect.any(Function));
    present.mock.calls[0][1](true);
    expect(regular.postMessage.mock.calls).toEqual([["confirmed"]]);
});

test("focus requires the original active game, exact pair and a fresh snapshot", async () => {
    const { doc, frame, inline, offer, send } = focusedPark();
    await flush();
    for (const options of [{ source: {} }, { origin }, { isTrusted: false }])
        expect(offer(focus, options).postMessage).not.toHaveBeenCalled();
    const ports = [channel(), channel()];
    send(focus, { ports });
    send(focus);
    ports.forEach((p) => expect(p.close).toHaveBeenCalledTimes(1));
    closed(offer(Object.assign([], focus)));
    closed(offer({ ...focus, fee: sighting.fee }));
    closed(offer({ ...focus, bird: "5" }));
    closed(offer({ ...focus, bird: 6 }));
    closed(offer({ ...focus, sanctuary: 2 }));
    closed(offer({ type: focus.type, bird: 5 }));
    doc.activeElement = null;
    closed(offer(focus));
    doc.activeElement = frame;
    doc.hasFocus = () => false;
    closed(offer(focus));
    doc.hasFocus = () => true;
    frame.inert = true;
    closed(offer(focus));
    frame.inert = false;
    const resume = holdGamePause();
    try {
        closed(offer(focus));
    } finally {
        resume();
    }
    jest.setSystemTime(pollAt + 22_000);
    closed(offer(focus));
    expect(inline).not.toHaveBeenCalled();
});

test("a suspended timer cannot keep an expired invitation valid", async () => {
    const { offer, inline, dismiss } = focusedPark();
    await flush();
    const port = offer(focus);
    jest.setSystemTime(pollAt + 22_000);
    inline.mock.calls[0][1]("confirmed");
    expect(port.postMessage.mock.calls).toEqual([["inline"], ["closed"]]);
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledTimes(1);
});

test.each(["confirmed", "closed", "leave"] as const)(
    "a trusted host can finish once with %s after taking focus",
    async (outcome) => {
        const { offer, doc, frame, inline, dismiss } = focusedPark();
        await flush();
        const port = offer(focus);
        doc.activeElement = null;
        frame.inert = true;
        jest.advanceTimersByTime(12_000);
        await flush();
        expect(dismiss).not.toHaveBeenCalled();
        const finish = inline.mock.calls[0][1];
        finish(outcome);
        finish("confirmed");
        expect(port.postMessage.mock.calls).toEqual([["inline"], [outcome]]);
        expect(port.close).toHaveBeenCalledTimes(1);
        expect(dismiss).toHaveBeenCalledTimes(1);
        expect(read).toHaveBeenCalledTimes(outcome === "confirmed" ? 3 : 2);
    }
);

test.each([
    "load",
    "pagehide",
    "hidden",
    "blur",
    "pause",
    "teardown",
    "stalled",
    "failed",
    "moved",
    "fee",
])(
    "a displayed invitation cannot survive %s or report a late confirmation",
    async (reason) => {
        const { offer, doc, frame, win, inline, dismiss } = focusedPark();
        await flush();
        const port = offer(focus);
        if (reason === "load") frame.emit("load");
        if (reason === "pagehide") win.emit("pagehide");
        if (reason === "teardown") dispose();
        if (reason === "hidden") {
            doc.hidden = true;
            doc.emit("visibilitychange");
        }
        if (reason === "blur") win.emit("blur");
        if (reason === "pause") {
            const resume = holdGamePause();
            resume();
        }
        if (reason === "stalled") {
            read.mockImplementationOnce(() => new Promise(() => {}));
            jest.advanceTimersByTime(22_000);
        }
        if (["failed", "moved", "fee"].includes(reason)) {
            if (reason === "failed") read.mockRejectedValueOnce(Error("rpc"));
            else
                read.mockResolvedValueOnce({
                    ...snapshot,
                    rows: [
                        {
                            ...sighting,
                            ...(reason === "moved"
                                ? { bird: 6 }
                                : { fee: sighting.fee + 1n }),
                        },
                    ],
                });
            jest.advanceTimersByTime(12_000);
            await flush();
        }
        expect(dismiss).toHaveBeenCalledTimes(1);
        inline.mock.calls[0][1]("confirmed");
        expect(port.postMessage.mock.calls).toEqual([["inline"], ["closed"]]);
        expect(port.close).toHaveBeenCalledTimes(1);
    }
);

test("opaque game sees only public fields, and requests cannot drive RPC", async () => {
    const { send, source } = visit();
    await flush();
    expect(source.postMessage.mock.calls).toEqual([[list, "*"]]);
    for (let i = 0; i < 4; i++) send(request);
    expect(source.postMessage).toHaveBeenCalledTimes(5);
    expect(read).toHaveBeenCalledTimes(1);
    send({ ...request, refresh: true });
    send(request, { source: {} });
    send(request, { origin });
    send(request, { isTrusted: false });
    expect(source.postMessage).toHaveBeenCalledTimes(5);
    jest.advanceTimersByTime(25_000);
    await flush();
    expect(read).toHaveBeenCalledTimes(2);
    expect(source.postMessage).toHaveBeenLastCalledWith(list, "*");
});
test("unpaid visitors see real birds without an observation capability", async () => {
    const { source, offer, present } = visit(false);
    await flush();
    expect(source.postMessage).toHaveBeenCalledWith(
        { ...list, paid: false },
        "*"
    );
    closed(offer());
    expect(present).not.toHaveBeenCalled();
});
test("park guests get all ten sanctuary IDs and a shared block clock without wallet or fee data", async () => {
    jest.setSystemTime(pollAt);
    const rows = Array.from({ length: 10 }, (_, i) => ({
        ...sighting,
        bird: 100 - i,
        sanctuary: i + 1,
    }));
    read.mockResolvedValueOnce({ ...snapshot, rows });
    const { source, offer } = visit(false, origin, false, true);
    await flush();
    expect(source.postMessage).toHaveBeenLastCalledWith(
        {
            type: list.type,
            paid: false,
            block: 93,
            time: snapshot.time,
            pairs: rows.map(({ bird, sanctuary }) => ({
                ...pair,
                bird,
                sanctuary,
            })),
        },
        "*"
    );
    closed(offer({ ...observe, bird: 91, sanctuary: 10 }));
    read.mockResolvedValueOnce({
        ...snapshot,
        rows: [],
        block: 94,
        time: snapshot.time + 12,
    });
    jest.advanceTimersByTime(12_000);
    await flush();
    expect(source.postMessage).toHaveBeenLastCalledWith(
        {
            type: list.type,
            paid: false,
            block: 94,
            time: snapshot.time + 12,
            pairs: [],
        },
        "*"
    );
    jest.advanceTimersByTime(12_000);
    await flush();
    expect(source.postMessage).toHaveBeenLastCalledWith(
        { type: list.type, paid: false },
        "*"
    );
});
test.each([0, 3500, 10_000])(
    "park joins at +%ims converge four seconds after the next Ethereum slot",
    async (elapsed) => {
        jest.setSystemTime(pollAt + elapsed);
        visit(true, origin, false, true);
        await flush();
        jest.advanceTimersByTime(11_999 - elapsed);
        expect(read).toHaveBeenCalledTimes(1);
        jest.advanceTimersByTime(1);
        expect(read).toHaveBeenCalledTimes(2);
        await flush();
        jest.advanceTimersByTime(12_000);
        expect(read).toHaveBeenCalledTimes(3);
    }
);
test("a verified park observation refreshes immediately and discards an older in-flight read", async () => {
    jest.setSystemTime(pollAt);
    const { frame, source, present, offer } = visit(true, origin, false, true);
    await flush();
    frame.inert = true;
    closed(offer());
    frame.inert = false;
    offer();
    let resolve: (rows: typeof snapshot) => void;
    read.mockImplementationOnce(
        () =>
            new Promise((done) => {
                resolve = done;
            })
    );
    jest.advanceTimersByTime(12_000);
    expect(read).toHaveBeenCalledTimes(2);
    read.mockResolvedValueOnce({
        ...snapshot,
        block: 95,
        time: snapshot.time + 24,
        rows: [],
    });
    present.mock.calls[0][1](true);
    expect(read.mock.calls[1][0].aborted).toBe(true);
    expect(read).toHaveBeenCalledTimes(3);
    closed(offer());
    await flush();
    resolve(snapshot);
    await flush();
    expect(source.postMessage).toHaveBeenLastCalledWith(
        {
            type: list.type,
            paid: false,
            block: 95,
            time: snapshot.time + 24,
            pairs: [],
        },
        "*"
    );
    closed(offer());
});
test("failed refresh removes all stale offers, successful refresh replaces them", async () => {
    const { source, offer, present } = visit();
    await flush();
    read.mockRejectedValueOnce(Error("unavailable"));
    jest.advanceTimersByTime(25_000);
    await flush();
    expect(source.postMessage).toHaveBeenLastCalledWith(
        { type: list.type, paid: false },
        "*"
    );
    closed(offer());
    const replacement = { ...sighting, bird: 6, block: 99 };
    read.mockResolvedValueOnce({ ...snapshot, block: 99, rows: [replacement] });
    jest.advanceTimersByTime(25_000);
    await flush();
    closed(offer());
    offer({ ...observe, bird: 6 });
    expect(present.mock.calls[0][0]).toBe(replacement);
});
test("no overlapping reads, no late delivery after expiry or navigation", async () => {
    let resolve: (value: typeof snapshot) => void;
    read.mockImplementationOnce(
        () =>
            new Promise((done) => {
                resolve = done;
            })
    );
    const { frame, source, offer } = visit();
    jest.advanceTimersByTime(26_000);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0][0].aborted).toBe(true);
    closed(offer());
    frame.emit("load");
    resolve(snapshot);
    await flush();
    jest.advanceTimersByTime(60_000);
    expect(source.postMessage).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(1);
});
test("refuses a stale snapshot even if timers have been suspended", async () => {
    const { offer, present } = visit();
    await flush();
    jest.setSystemTime(Date.now() + 40_000);
    closed(offer());
    expect(present).not.toHaveBeenCalled();
});
test("suspends in background and rechecks on return to the foreground", async () => {
    const { doc, offer, present } = visit();
    await flush();
    doc.hidden = true;
    doc.emit("visibilitychange");
    jest.advanceTimersByTime(50_000);
    closed(offer());
    expect(read).toHaveBeenCalledTimes(1);
    doc.hidden = false;
    doc.emit("visibilitychange");
    closed(offer());
    await flush();
    expect(read).toHaveBeenCalledTimes(2);
    offer();
    expect(present).toHaveBeenCalledTimes(1);
});
test.each([
    ["https://www.oncyber.com", false],
    [origin + ".example", false],
    [origin, true],
] as const)("no reads or offers on %s with nested=%s", async (host, nested) => {
    const { offer, present } = visit(true, host, nested);
    await flush();
    offer();
    expect(read).not.toHaveBeenCalled();
    expect(present).not.toHaveBeenCalled();
});
test("requires the original trusted frame, an exact pair and one private port", async () => {
    const { offer, send, present } = visit();
    await flush();
    for (const options of [
        { isTrusted: false },
        { source: {} },
        { origin: "https://games.example" },
    ]) {
        expect(offer(observe, options).postMessage).not.toHaveBeenCalled();
    }
    const ports = [channel(), channel()];
    send(observe, { ports });
    send(observe);
    ports.forEach((p) => expect(p.close).toHaveBeenCalled());
    closed(offer({ ...observe, fee: sighting.fee }));
    closed(offer({ ...observe, bird: "5" }));
    closed(offer({ ...observe, bird: 6 }));
    closed(offer({ ...observe, sanctuary: 2 }));
    closed(offer({ type: observe.type, bird: 5 }));
    expect(present).not.toHaveBeenCalled();
});
test("no foreground offer without trust, focus, activation and the active game", async () => {
    const { doc, frame, win, activation, offer, present } = visit();
    await flush();
    activation.isActive = false;
    closed(offer());
    activation.isActive = true;
    doc.activeElement = null;
    closed(offer());
    doc.activeElement = frame;
    doc.hasFocus = () => false;
    closed(offer());
    doc.hasFocus = () => true;
    doc.visibilityState = "hidden";
    closed(offer());
    doc.visibilityState = "visible";
    const resume = holdGamePause();
    try {
        closed(offer());
    } finally {
        resume();
    }
    win.location.origin = "https://example.org";
    closed(offer());
    win.location.origin = origin;
    frame.isConnected = false;
    closed(offer());
    frame.isConnected = true;
    frame.src = "/replaced";
    closed(offer());
    expect(present).not.toHaveBeenCalled();
});

test("only the trusted dialog can confirm once, with no wallet data on either channel", async () => {
    const { offer, source, present, cleanup } = visit();
    await flush();
    const port = offer();
    expect(present.mock.calls[0][0]).toBe(sighting);
    const finish = present.mock.calls[0][1];
    closed(offer());
    expect(present).toHaveBeenCalledTimes(1);
    expect(port.postMessage).not.toHaveBeenCalled();
    finish(true);
    finish(false);
    expect(port.postMessage.mock.calls).toEqual([["confirmed"]]);
    expect(port.close).toHaveBeenCalledTimes(1);
    expect(cleanup).toHaveBeenCalledTimes(1);
    for (const message of source.postMessage.mock.calls)
        expect(message).toEqual([list, "*"]);
});

test("returning from the page cache requires a new snapshot and a new host action", async () => {
    const { offer, win, inline, dismiss } = focusedPark();
    await flush();
    const first = offer(focus);
    win.emit("pagehide", { persisted: true });
    expect(dismiss).toHaveBeenCalledTimes(1);
    inline.mock.calls[0][1]("confirmed");
    expect(first.postMessage.mock.calls).toEqual([["inline"], ["closed"]]);
    jest.advanceTimersByTime(24_000);
    expect(read).toHaveBeenCalledTimes(1);
    closed(offer(focus));
    win.emit("pageshow", { persisted: true });
    closed(offer(focus));
    await flush();
    expect(read).toHaveBeenCalledTimes(2);
    expect(inline).toHaveBeenCalledTimes(1);
    expect(offer(focus).postMessage.mock.calls).toEqual([["inline"]]);
    expect(inline).toHaveBeenCalledTimes(2);
});

test("a replaced game frame cannot resume bird checkout through the page cache", async () => {
    const { offer, win, frame, inline } = focusedPark();
    await flush();
    win.emit("pagehide", { persisted: true });
    frame.emit("load");
    win.emit("pageshow", { persisted: true });
    jest.advanceTimersByTime(24_000);
    await flush();
    offer(focus);
    expect(read).toHaveBeenCalledTimes(1);
    expect(inline).not.toHaveBeenCalled();
});

test.each(["load", "pagehide", "teardown", "timeout"])(
    "cancels once before late confirmation on %s",
    async (reason) => {
        const { frame, win, offer, present, cleanup } = visit();
        await flush();
        const port = offer();
        if (reason === "load") frame.emit("load");
        if (reason === "pagehide") win.emit("pagehide");
        if (reason === "teardown") dispose();
        if (reason === "timeout") jest.advanceTimersByTime(300_000);
        present.mock.calls[0][1](true);
        dispose();
        expect(cleanup).toHaveBeenCalledTimes(1);
        closed(port);
    }
);
test("handles immediate cancellation and a dialog that cannot open", async () => {
    const { offer, present, cleanup } = visit();
    await flush();
    present.mockImplementationOnce((_, close) => {
        close(false);
        return cleanup;
    });
    closed(offer());
    expect(cleanup).toHaveBeenCalledTimes(1);
    present.mockImplementationOnce(() => {
        throw Error("unavailable");
    });
    closed(offer());
});
