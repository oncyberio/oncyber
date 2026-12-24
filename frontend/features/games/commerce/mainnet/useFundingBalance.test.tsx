/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import type { MainnetVisit, State } from "./visit";
import { useFundingBalance } from "./useFundingBalance";

const host = document.createElement("div");
const previousAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
const owner = "0x" + "ab".repeat(20);
let root: ReturnType<typeof createRoot>;
let hidden: boolean;
let peekBalance: jest.Mock;
let visit: MainnetVisit;

function Funding({ active, view }: { active: boolean; view: State }) {
    const delta = useFundingBalance(active, view, visit);
    return <span>{delta?.toString()}</span>;
}
function render(update: Partial<State> = {}, active = true) {
    const view = { open: true, funding: true, owner, ...update };
    act(() => root.render(<Funding active={active} view={view} />));
    return host.textContent;
}
function focus() {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
}

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.useFakeTimers();
    hidden = false;
    jest.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
    root = createRoot(host);
    peekBalance = jest.fn();
    visit = { peekBalance } as unknown as MainnetVisit;
});
afterEach(() => {
    act(() => root.unmount());
    jest.restoreAllMocks();
    jest.useRealTimers();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previousAct;
});

test("only reports an increase from the first known balance and stops reading", () => {
    expect(render()).toBe("");
    expect(render({ balance: 500n })).toBe("");
    expect(render({ balance: 440n })).toBe("");
    jest.advanceTimersByTime(5000);
    expect(peekBalance).toHaveBeenCalledTimes(1);
    expect(render({ balance: undefined })).toBe("");
    expect(render({ balance: 501n })).toBe("1");
    jest.advanceTimersByTime(60000);
    focus();
    expect(peekBalance).toHaveBeenCalledTimes(1);
});

test("reads on return once, pauses while hidden or busy, and cancels on dismissal", () => {
    render({ balance: 0n });
    hidden = true;
    focus();
    jest.advanceTimersByTime(25000);
    expect(peekBalance).not.toHaveBeenCalled();
    hidden = false;
    focus();
    focus();
    expect(peekBalance).toHaveBeenCalledTimes(1);
    render({ balance: 0n, busy: "Continue in Tempo…" });
    jest.advanceTimersByTime(10000);
    focus();
    expect(peekBalance).toHaveBeenCalledTimes(1);
    render({ balance: 0n });
    jest.advanceTimersByTime(5000);
    expect(peekBalance).toHaveBeenCalledTimes(2);
    render({ open: false });
    focus();
    jest.advanceTimersByTime(20000);
    expect(peekBalance).toHaveBeenCalledTimes(2);
});

test("balance updates never restart the 90 second limit", () => {
    for (let i = 0; i < 24; i++) {
        render({ balance: BigInt(24 - i) });
        jest.advanceTimersByTime(5000);
    }
    focus();
    expect(peekBalance).toHaveBeenCalledTimes(18);
    expect(jest.getTimerCount()).toBe(0);
});

test("refocus events do not postpone the next scheduled read", () => {
    render({ balance: 0n });
    focus();
    jest.advanceTimersByTime(4000);
    focus();
    expect(peekBalance).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1000);
    expect(peekBalance).toHaveBeenCalledTimes(2);
});

test("leaving a hidden tab for longer than the deadline does not restart polling", () => {
    hidden = true;
    render({ balance: 0n });
    jest.advanceTimersByTime(100000);
    hidden = false;
    focus();
    expect(peekBalance).not.toHaveBeenCalled();
});

test("no reads or stale gains for an unknown owner, inactive screen or changed wallet", () => {
    render({ owner: undefined });
    focus();
    render({ balance: 0n }, false);
    jest.advanceTimersByTime(10000);
    expect(peekBalance).not.toHaveBeenCalled();
    render({ balance: 0n });
    expect(render({ balance: 30n })).toBe("30");
    const other = "0x" + "cd".repeat(20);
    expect(render({ owner: other, balance: 200n })).toBe("");
    expect(render({ owner: other, balance: 250n })).toBe("50");
    render({}, false);
    expect(render({ owner: other, balance: 300n })).toBe("");
    const next = jest.fn();
    visit = { peekBalance: next } as unknown as MainnetVisit;
    expect(render({ owner: other, balance: 400n })).toBe("");
    focus();
    expect(next).toHaveBeenCalledTimes(1);
    expect(peekBalance).not.toHaveBeenCalled();
});
