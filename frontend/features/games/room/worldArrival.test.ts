/** @jest-environment jsdom */
import {
    beginWorldTravel,
    finishWorldTravel,
    pendingWorldTravel,
} from "@utils/nativeWorldTravel";
import { WORLD_ARRIVAL_COVER_MS, claimWorldArrival } from "./worldArrival";

jest.mock("@utils/artworkPresentation", () => ({
    holdArtworkPresentation: () => () => {},
}));

const view: any = {
    cameraOffset: { x: 0, y: 2, z: -4.6 },
    cameraTargetOffset: { x: 0, y: 1.05, z: 0 },
    avatarRotation: 0,
    avatarLift: 0,
    fov: 50,
};
const cover = () => document.querySelector("[data-world-travel]");

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
    finishWorldTravel();
    jest.useRealTimers();
});

describe("a game as the destination of a trip from another world", () => {
    it("has nothing to claim on a direct visit", () => {
        expect(claimWorldArrival(false)).toBeNull();
    });

    it("keeps the trip's last frame over the page until the game is staged", async () => {
        beginWorldTravel(view);
        expect(cover()).not.toBeNull();
        const arrival = claimWorldArrival(false);
        expect(arrival.view).toBe(view);
        expect(pendingWorldTravel().claimed).toBe(true);
        // Nobody else takes it.
        expect(claimWorldArrival(false)).toBeNull();
        expect(cover()).not.toBeNull();
        // jsdom has no animations: the cover goes at once.
        arrival.lift();
        expect(cover()).toBeNull();
        expect(pendingWorldTravel()).toBeUndefined();
        arrival.lift();
    });

    it("fades the cover where the browser can, and lets clicks through meanwhile", async () => {
        beginWorldTravel(view);
        let finish = () => {};
        const animate = jest.fn(() => ({
            finished: new Promise<void>((resolve) => (finish = resolve)),
        }));
        (cover() as any).animate = animate;
        const arrival = claimWorldArrival(false);
        arrival.lift();
        expect(animate).toHaveBeenCalledTimes(1);
        expect(cover()).not.toBeNull();
        expect((cover() as HTMLElement).style.pointerEvents).toBe("none");
        finish();
        await Promise.resolve();
        await Promise.resolve();
        expect(cover()).toBeNull();
    });

    it("never leaves the cover over a game that fails or never loads", () => {
        beginWorldTravel(view);
        (cover() as any).animate = jest.fn();
        const failed = claimWorldArrival(false);
        failed.lift(true);
        expect(cover()).toBeNull();

        beginWorldTravel(view);
        claimWorldArrival(false);
        jest.advanceTimersByTime(WORLD_ARRIVAL_COVER_MS - 1);
        expect(cover()).not.toBeNull();
        jest.advanceTimersByTime(1);
        expect(cover()).toBeNull();
    });

    it("leaves a trip inside the lobby's journey, or one without a view, alone", () => {
        beginWorldTravel(view);
        expect(claimWorldArrival(true)).toBeNull();
        expect(cover()).toBeNull();
        beginWorldTravel(undefined);
        expect(claimWorldArrival(false)).toBeNull();
        expect(cover()).toBeNull();
    });
});

test("a live Home arrival switches rigs before lifting the cover and releases exactly once", async () => {
    const canvas = document.createElement("canvas");
    const arc = document.createElement("div");
    arc.dataset.holdHalo = "";
    const dispose = jest.fn();
    let end: () => void;
    const finished = new Promise<void>((resolve) => {
        end = resolve;
    });
    const travel = beginWorldTravel(view, undefined, {
        game: true,
        live: {
            view,
            mount(overlay) {
                overlay.append(canvas, arc);
                return { align: async () => {}, dispose };
            },
        },
    });
    (cover() as any).animate = jest.fn(() => ({ finished }));
    const trip = claimWorldArrival(false);
    await trip.align();
    expect(canvas.style.display).not.toBe("none");
    trip.lift();
    expect(canvas.style.display).toBe("none");
    expect(arc.style.display).toBe("none");
    expect(dispose).not.toHaveBeenCalled();
    end();
    await travel.done;
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(cover()).toBeNull();
});

test("a party shot is only reframed by the destination after staging", async () => {
    const align = jest.fn(async () => {}),
        reveal = jest.fn(async () => {});
    const trip = beginWorldTravel(view, undefined, {
        game: true,
        live: { view, mount: () => ({ align, reveal, dispose: jest.fn() }) },
    });
    await trip.align();
    const arrival = claimWorldArrival(false);
    expect(reveal).not.toHaveBeenCalled();
    await arrival.align();
    expect(align).toHaveBeenCalledTimes(1);
    expect(reveal).toHaveBeenCalledTimes(1);
    arrival.lift(true);
});

test("a late live arrival cannot hide the next trip's renderer", () => {
    const live = {
        view,
        mount: (overlay: HTMLElement) => {
            overlay.append(document.createElement("canvas"));
            return { align: async () => {}, dispose: jest.fn() };
        },
    };
    const first = beginWorldTravel(view, undefined, { live });
    const arrival = claimWorldArrival(false);
    const second = beginWorldTravel(view, undefined, { live });
    const next = cover();
    (next as any).animate = jest.fn();
    arrival.lift();
    finishWorldTravel(first);
    expect(pendingWorldTravel()).toBe(second);
    expect(next.querySelector("canvas").style.display).not.toBe("none");
    expect(next.animate).not.toHaveBeenCalled();
});

test("a failed browser animation still releases the game", async () => {
    beginWorldTravel(view);
    (cover() as any).animate = () => {
        throw new Error("animation unavailable");
    };
    claimWorldArrival(false).lift();
    expect(cover()).toBeNull();
    expect(pendingWorldTravel()).toBeUndefined();
});

test.each(["finished", "stalled", "replaced", "rejected"])(
    "the companion stays through the rise and releases once when %s",
    async (result) => {
        let settle: () => void;
        const rising = new Promise<void>((resolve) => (settle = resolve));
        const dispose = jest.fn();
        const rise = jest.fn(() =>
            result === "rejected"
                ? Promise.reject(new Error("lost context"))
                : rising
        );
        const travel = beginWorldTravel(view, undefined, {
            game: true,
            live: {
                view,
                mount: () => ({ align: async () => {}, rise, dispose }),
            },
        });
        const first = cover();
        const fade = jest.fn();
        (first as any).animate = fade;
        const arrival = claimWorldArrival(false);
        arrival.lift();
        arrival.lift();
        expect(rise).toHaveBeenCalledTimes(1);
        expect(fade).not.toHaveBeenCalled();
        expect(cover()).toBe(first);
        expect(dispose).not.toHaveBeenCalled();
        if (result === "stalled") jest.advanceTimersByTime(1200);
        if (result === "finished") settle();
        const next = result === "replaced" ? beginWorldTravel(view) : undefined;
        await travel.done;
        settle();
        await Promise.resolve();
        jest.advanceTimersByTime(1500);
        expect(dispose).toHaveBeenCalledTimes(1);
        expect(cover()).not.toBe(first);
        expect(pendingWorldTravel()).toBe(next);
    }
);
