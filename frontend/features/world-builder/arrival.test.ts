/** @jest-environment node */
import { checkArrival } from "./arrival";
import { starter } from "./plan";

function harness() {
    const source = { postMessage: jest.fn() };
    const frame = {
        style: {},
        sandbox: { add: jest.fn() },
        setAttribute: jest.fn(),
        contentWindow: source,
        remove: jest.fn(),
    };
    const receive = jest.fn();
    const remove = jest.fn();
    const append = jest.fn();
    Object.defineProperty(global, "window", {
        configurable: true,
        value: { addEventListener: receive, removeEventListener: remove },
    });
    Object.defineProperty(global, "document", {
        configurable: true,
        value: { body: { append }, createElement: () => frame },
    });
    const emit = (type: string, from: unknown = source, origin = "null") =>
        receive.mock.calls[0][1]({ source: from, origin, data: { type } });
    return { emit, frame, send: source.postMessage, append, remove };
}

beforeEach(() => {
    jest.useFakeTimers();
});
afterEach(() => {
    jest.useRealTimers();
    Reflect.deleteProperty(global, "window");
    Reflect.deleteProperty(global, "document");
});

test("only the opaque SDK frame receives a single private plan and must finish entry", async () => {
    const { emit, frame, send, append, remove } = harness();
    const plan = starter();
    const done = checkArrival(plan);
    expect(append).toHaveBeenCalledWith(frame);
    expect(frame.sandbox.add.mock.calls).toEqual([["allow-scripts"]]);
    expect(frame).toMatchObject({
        src: "/world-builder/release/index.html",
        referrerPolicy: "no-referrer",
    });
    emit("oncyber:builder:plan-request", {});
    emit("oncyber:builder:plan-request", undefined, "https://other.example");
    emit("oncyber:game:ready");
    emit("oncyber:game:arrival-ready");
    expect(send).not.toHaveBeenCalled();
    expect(frame.remove).not.toHaveBeenCalled();
    emit("oncyber:game:hello");
    emit("oncyber:builder:plan-request");
    emit("oncyber:builder:plan-request");
    emit("oncyber:game:ready");
    expect(send.mock.calls).toEqual([
        [{ type: "oncyber:game:identity", name: "Visitor" }, "*"],
        [{ type: "oncyber:builder:plan", plan }, "*"],
        [
            {
                type: "oncyber:game:enter",
                arrival: { from: "lobby", view: null },
            },
            "*",
        ],
    ]);
    emit("oncyber:game:arrival-ready");
    await done;
    expect(frame.remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith("message", expect.any(Function));
    expect(jest.getTimerCount()).toBe(0);
});

test.each(["timeout", "error"])(
    "failure on %s cleans up and blocks publication",
    async (failure) => {
        const { emit, frame, remove } = harness();
        const done = checkArrival(starter());
        if (failure === "timeout") jest.advanceTimersByTime(30000);
        else emit("oncyber:game:error");
        await expect(done).rejects.toThrow(/world/);
        expect(frame.remove).toHaveBeenCalledTimes(1);
        expect(remove).toHaveBeenCalledTimes(1);
        expect(jest.getTimerCount()).toBe(0);
    }
);
