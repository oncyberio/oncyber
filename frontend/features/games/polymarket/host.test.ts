/** @jest-environment jsdom */
import { holdGamePause } from "../contract/gamePause";
import { readTradeRequest, watchTrades, type TradeReply } from "./host";

const ask = (more = {}) => ({
    type: "oncyber:game:market-trade",
    request: 1,
    market: "123",
    outcome: 1,
    ...more,
});

let frame: HTMLIFrameElement;
let answers: any[];
let stop: () => void;
let present: jest.Mock;
const say = (
    data: unknown,
    origin = "null",
    source: any = frame.contentWindow
) =>
    window.dispatchEvent(new MessageEvent("message", { data, origin, source }));

beforeEach(() => {
    jest.useFakeTimers();
    frame = document.createElement("iframe");
    document.body.append(frame);
    frame.focus();
    answers = [];
    frame.contentWindow.postMessage = ((m: any) => answers.push(m)) as any;
    present = jest.fn();
    stop = watchTrades(frame, present);
});
afterEach(() => {
    stop();
    frame.remove();
    jest.useRealTimers();
});

test("only the exact request is read", () => {
    expect(readTradeRequest(ask())).toEqual({
        request: 1,
        market: "123",
        outcome: 1,
    });
    for (const bad of [
        ask({ price: 0.01 }),
        ask({ market: "123/../" }),
        ask({ market: 123 }),
        ask({ outcome: 2 }),
        ask({ request: "1" }),
        ask({ type: "oncyber:game:purchase" }),
        null,
    ])
        expect(readTradeRequest(bad)).toBeNull();
});

test("the world hears open, placed and closed, and one panel at a time", () => {
    say(ask());
    expect(present).toHaveBeenCalledTimes(1);
    expect(present.mock.calls[0][0]).toEqual({ market: "123", outcome: 1 });
    say(ask({ request: 2 }));
    expect(present).toHaveBeenCalledTimes(1);
    const reply: TradeReply = present.mock.calls[0][1];
    reply.placed(9.6);
    reply.closed();
    reply.closed();
    expect(answers.map((a) => [a.request, a.status, a.dollars])).toEqual([
        [1, "open", undefined],
        [2, "closed", undefined],
        [1, "placed", 10],
        [1, "closed", undefined],
    ]);
    // It can't put the panel straight back up.
    say(ask({ request: 3 }));
    expect(present).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(800);
    say(ask({ request: 4 }));
    expect(present).toHaveBeenCalledTimes(2);
});

test("another window, an unfocused frame or a held pause opens nothing", () => {
    say(ask(), "https://example.com");
    say(ask(), "null", window);
    expect(answers).toEqual([]);
    const release = holdGamePause();
    say(ask());
    release();
    frame.blur();
    say(ask());
    expect(present).not.toHaveBeenCalled();
    expect(answers.map((a) => a.status)).toEqual(["closed", "closed"]);
});
