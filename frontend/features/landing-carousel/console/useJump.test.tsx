/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { orbitMs, revealMs, useJump } from "./useJump";

let root: ReturnType<typeof createRoot>;
let jump: ReturnType<typeof useJump>;
const media = window.matchMedia;
const wasAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
function Harness({ inside, ready, closing }) {
    jump = useJump(inside, ready, closing);
    return null;
}
function route(inside: boolean, ready = false, closing = false) {
    act(() =>
        root.render(<Harness inside={inside} ready={ready} closing={closing} />)
    );
}
function wait(ms: number) {
    act(() => {
        jest.advanceTimersByTime(ms);
    });
}

beforeEach(() => {
    jest.useFakeTimers();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    root = createRoot(document.createElement("div"));
    route(false);
});
afterEach(() => {
    act(() => root.unmount());
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = wasAct;
    window.matchMedia = media;
    jest.useRealTimers();
});

it("waits for the real scene, then orbits once and releases the lobby camera", () => {
    act(jump.start);
    wait(1500);
    route(true);
    wait(5000);
    expect(jump.phase).toBe("loading");
    route(true, true);
    expect(jump.phase).toBe("turning");
    wait(orbitMs - 1);
    expect(jump.phase).toBe("turning");
    wait(1);
    expect(jump.phase).toBe("arriving");
    wait(revealMs);
    expect(jump.phase).toBeUndefined();
    route(true, true);
    expect(jump.phase).toBeUndefined();
});
it("doesn't play on direct links or with reduced motion", () => {
    route(true, true);
    expect(jump.phase).toBeUndefined();
    route(false);
    window.matchMedia = jest.fn().mockReturnValue({ matches: true });
    act(jump.start);
    route(true, true);
    expect(jump.phase).toBeUndefined();
});
it("unblocks the controls on route cancellation, scene error, or a stalled renderer", () => {
    act(jump.start);
    wait(3500);
    expect(jump.phase).toBeUndefined();
    act(jump.start);
    route(true);
    act(jump.finish);
    expect(jump.phase).toBeUndefined();
    route(false);
    act(jump.start);
    route(true);
    wait(12500);
    expect(jump.phase).toBeUndefined();
});
it("drops pending timers on exit and Back", () => {
    act(jump.start);
    route(true, true);
    route(true, true, true);
    expect(jump.phase).toBeUndefined();
    route(false);
    act(jump.start);
    route(true, true);
    wait(orbitMs);
    route(false);
    expect(jump.phase).toBeUndefined();
    wait(5000);
    expect(jump.phase).toBeUndefined();
});
