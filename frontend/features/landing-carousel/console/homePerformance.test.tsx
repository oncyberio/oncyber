/** @jest-environment jsdom */
import React, { act, useRef } from "react";
import { createRoot } from "react-dom/client";

const mockLog = jest.fn(async (_name: string, _event: unknown) => {});
jest.mock("@utils/analytics", () => ({
    amplitude_logAnalyticsEvent: (name: string, event: unknown) =>
        mockLog(name, event),
}));

import {
    deviceTier,
    forgetHomeVisit,
    readCanvases,
    useHomePerformance,
    viewportBucket,
    watchPaint,
} from "./homePerformance";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const env = process.env as Record<string, string | undefined>;
const key = env.NEXT_PUBLIC_POSTHOG_KEY;

/** Frames 10 ms apart, on the test's clock. */
beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(window, "requestAnimationFrame").mockImplementation(
        (f) => setTimeout(() => f(performance.now()), 10) as unknown as number
    );
    jest.spyOn(window, "cancelAnimationFrame").mockImplementation((id) =>
        clearTimeout(id)
    );
    env.NEXT_PUBLIC_POSTHOG_KEY = "phc_test";
    forgetHomeVisit();
    mockLog.mockClear();
});
afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
    Reflect.deleteProperty(globalThis, "PerformanceObserver");
    env.NEXT_PUBLIC_POSTHOG_KEY = key;
    document.body.replaceChildren();
});

const sized = (canvas: HTMLCanvasElement, box: number[], drawn: number[]) => {
    [canvas.width, canvas.height] = drawn;
    canvas.getBoundingClientRect = () =>
        ({ width: box[0], height: box[1] } as DOMRect);
};
function Home({ enabled }: { enabled: boolean }) {
    const root = useRef<HTMLDivElement>(null);
    useHomePerformance(root, enabled);
    return (
        <div ref={root}>
            <div data-console-wall="">
                <canvas className="wall" />
            </div>
            <canvas className="avatar" />
            <canvas className="hidden" />
        </div>
    );
}
async function mount(enabled = true) {
    const container = document.body.appendChild(document.createElement("div"));
    const root = createRoot(container);
    const render = (on: boolean) =>
        act(async () => root.render(<Home enabled={on} />));
    await render(enabled);
    const canvas = (name: string) =>
        container.querySelector<HTMLCanvasElement>(`canvas.${name}`)!;
    sized(canvas("wall"), [1440, 900], [2160, 1350]);
    sized(canvas("avatar"), [400, 600], [800, 1200]);
    sized(canvas("hidden"), [0, 0], [300, 150]);
    return {
        render,
        wall: container.querySelector("[data-console-wall]")!,
        unmount: () => act(async () => root.unmount()),
    };
}
const wait = (ms: number) =>
    act(async () => {
        jest.advanceTimersByTime(ms);
    });

test("one sampled visit reports once, in rounded numbers and buckets", async () => {
    jest.spyOn(Math, "random").mockReturnValue(0.05);
    const home = await mount(false);
    await wait(10000);
    await home.render(true);
    await wait(3000 + 5100);
    // The first cover to change is watched while it fades.
    await act(async () => {
        home.wall.append(document.createElement("canvas"));
    });
    await wait(1200);
    expect(mockLog).not.toHaveBeenCalled();
    await home.unmount();
    expect(mockLog).toHaveBeenCalledTimes(1);
    const [name, event] = mockLog.mock.calls[0] as [string, any];
    expect(name).toBe("home_performance");
    expect(event).toEqual({
        build: "unknown",
        device: "desktop",
        tier: expect.stringMatching(/^(low|mid|high|unknown)$/),
        graphics: "none",
        reducedMotion: false,
        pixelRatio: 1,
        viewport: "768+",
        shape: "landscape",
        wallWidth: 2160,
        wallHeight: 1344,
        wallScale: 1.5,
        avatarWidth: 800,
        avatarHeight: 1200,
        avatarScale: 2,
        canvases: 2,
        canvasMegapixels: 3.9,
        idleMedianMs: 10,
        idleP95Ms: 10,
        coverMedianMs: 10,
        coverP95Ms: 10,
        fcpMs: null,
        lcpMs: null,
        cls: null,
        inpMs: null,
    });
    // Coming back to the home page is the same visit.
    const again = await mount();
    await wait(200000);
    await again.unmount();
    expect(mockLog).toHaveBeenCalledTimes(1);
});

test("nine visits in ten measure nothing at all", async () => {
    jest.spyOn(Math, "random").mockReturnValue(0.1);
    const home = await mount();
    expect(jest.getTimerCount()).toBe(0);
    await wait(200000);
    await home.unmount();
    expect(mockLog).not.toHaveBeenCalled();
    // Decided once: showing the home page again does not draw again.
    jest.spyOn(Math, "random").mockReturnValue(0);
    await (await mount()).unmount();
    expect(jest.getTimerCount()).toBe(0);
});

test("a visit that left early says nothing, one that stays is told of in time", async () => {
    jest.spyOn(Math, "random").mockReturnValue(0);
    const early = await mount();
    await wait(1000);
    await early.unmount();
    expect(mockLog).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);

    forgetHomeVisit();
    const long = await mount();
    await wait(121000);
    expect(mockLog).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
    await long.unmount();
    expect(mockLog).toHaveBeenCalledTimes(1);
});

test("nothing leaves the browser without an analytics key", async () => {
    env.NEXT_PUBLIC_POSTHOG_KEY = "";
    jest.spyOn(Math, "random").mockReturnValue(0);
    const home = await mount();
    await wait(121000);
    await home.unmount();
    expect(mockLog).not.toHaveBeenCalled();
});

test("windows and machines fall in a few buckets", () => {
    expect(viewportBucket(390, 844)).toEqual({
        viewport: "under 480",
        shape: "portrait",
    });
    expect(viewportBucket(1440, 900)).toEqual({
        viewport: "1280+",
        shape: "landscape",
    });
    expect(viewportBucket(3440, 1440)).toEqual({
        viewport: "2560+",
        shape: "ultrawide",
    });
    expect(deviceTier(undefined, undefined)).toBe("unknown");
    expect(deviceTier(4, 8)).toBe("low");
    expect(deviceTier(8, 2)).toBe("low");
    expect(deviceTier(8, undefined)).toBe("mid");
    expect(deviceTier(12, 4)).toBe("mid");
    expect(deviceTier(12, 8)).toBe("high");
});

test("a page with no canvas on show says so", () => {
    const root = document.createElement("div");
    expect(readCanvases(root)).toEqual({
        wall: null,
        avatar: null,
        count: 0,
        megapixels: 0,
    });
});

test("paint timings follow their definitions", () => {
    const observers = new Map<string, (entries: object[]) => void>();
    (globalThis as any).PerformanceObserver = class {
        static supportedEntryTypes = [
            "paint",
            "largest-contentful-paint",
            "layout-shift",
            "event",
        ];
        constructor(private callback: (list: object) => void) {}
        observe({ type }: { type: string }) {
            observers.set(type, (entries) =>
                this.callback({ getEntries: () => entries })
            );
        }
        disconnect() {}
    };
    const paint = watchPaint();
    expect(paint.read()).toEqual({ fcp: null, lcp: null, cls: 0, inp: null });
    observers.get("paint")!([
        { name: "first-paint", startTime: 1 },
        { name: "first-contentful-paint", startTime: 420 },
    ]);
    observers.get("largest-contentful-paint")!([
        { startTime: 500 },
        { startTime: 900 },
    ]);
    const shift = (
        startTime: number,
        value: number,
        hadRecentInput = false
    ) => ({
        startTime,
        value,
        hadRecentInput,
    });
    observers.get("layout-shift")!([
        shift(100, 0.1),
        shift(600, 0.1),
        shift(700, 0.5, true),
        shift(5000, 0.15),
    ]);
    observers.get("event")!([
        { interactionId: 0, duration: 900 },
        { interactionId: 1, duration: 80 },
        { interactionId: 1, duration: 120 },
        { interactionId: 2, duration: 56 },
    ]);
    const { cls, ...rest } = paint.read();
    expect(rest).toEqual({ fcp: 420, lcp: 900, inp: 120 });
    expect(cls).toBeCloseTo(0.2);
    // One interaction in fifty may be slower than what is reported.
    observers.get("event")!(
        Array.from({ length: 48 }, (_, i) => ({
            interactionId: i + 3,
            duration: 48,
        }))
    );
    expect(paint.read().inp).toBe(56);
    paint.stop();
});
