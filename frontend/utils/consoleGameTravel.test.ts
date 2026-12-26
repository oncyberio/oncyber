/** @jest-environment jsdom */
import { registerConsoleTravel, launchConsoleGame } from "./consoleGameTravel";
import { pendingWorldTravel } from "./nativeWorldTravel";
import { claimWorldArrival } from "@features/games/room/worldArrival";
import { gameDataUrl } from "@features/landing-carousel/console/useGameEntrance";
const pose = {
    cameraOffset: { x: 0, y: 1, z: 4 },
    cameraTargetOffset: { x: 0, y: 1, z: 0 },
    fov: 50,
    avatarRotation: 0,
    avatarLift: 0,
};
const href = "/games/hotfoot?join=abc_test";
it("keeps the party query on the same-site game data request", () => {
    expect(gameDataUrl(href, location.origin, "build", "en")).toBe(
        location.origin +
            "/_next/data/build/en/games/hotfoot.json?join=abc_test"
    );
    expect(
        gameDataUrl("https://other.example/games/one", location.origin, "build")
    ).toBeNull();
    expect(gameDataUrl("/games/one/sub", location.origin, "build")).toBeNull();
});
it("deduplicates party launch and holds the last frame until the game claims and lifts it", async () => {
    const push = jest.fn(async () => true);
    const unregister = registerConsoleTravel({
        depart: async () => pose,
        restore: jest.fn(),
    });
    try {
        const launched = launchConsoleGame(href, push);
        expect(launchConsoleGame(href, push)).toBe(launched);
        await launched;
        expect(push).toHaveBeenCalledTimes(1);
        expect(push).toHaveBeenCalledWith(href);
        const arrival = claimWorldArrival(false);
        expect(arrival.view).toBe(pose);
        expect(document.querySelector("[data-world-travel]")).toBeTruthy();
        arrival.lift(true);
        expect(pendingWorldTravel()).toBeUndefined();
    } finally {
        unregister();
    }
});
it.each(["Escape", "popstate", "rejected"])(
    "restores the Home stage on %s",
    async (action) => {
        const restore = jest.fn();
        const unregister = registerConsoleTravel({
            depart: async () => pose,
            restore,
        });
        const push = jest.fn(async () => false);
        try {
            const result = launchConsoleGame(href, push);
            if (action === "popstate")
                window.dispatchEvent(new PopStateEvent("popstate"));
            if (action === "Escape")
                window.dispatchEvent(
                    new KeyboardEvent("keydown", { key: "Escape" })
                );
            expect(await result).toBe(false);
            expect(push).toHaveBeenCalledTimes(action === "rejected" ? 1 : 0);
            expect(restore).toHaveBeenCalledTimes(1);
            expect(pendingWorldTravel()).toBeUndefined();
        } finally {
            unregister();
        }
    }
);

it("carries a guest's stage model through a reduced-motion trip without mounting a cover", async () => {
    const character = {
        id: "regulars-orange",
        name: "Orange",
        url: "/models/regulars/orange.vrm",
    };
    const unregister = registerConsoleTravel({
        character,
        depart: async () => undefined,
        restore: jest.fn(),
    });
    try {
        await launchConsoleGame(href, async () => {
            expect(pendingWorldTravel()?.fromHome).toEqual({
                game: "hotfoot",
                character,
            });
            expect(document.querySelector("[data-world-travel]")).toBeNull();
            expect(claimWorldArrival(false)).toBeNull();
            return true;
        });
        expect(pendingWorldTravel()).toBeUndefined();
    } finally {
        unregister();
    }
});

it("releases a live renderer on Escape without routing or leaking the next visitor's outfit", async () => {
    const dispose = jest.fn(),
        restore = jest.fn(),
        navigate = jest.fn();
    const unregister = registerConsoleTravel({
        restore,
        depart: async () => ({
            view: pose,
            mount: () => ({ align: async () => {}, dispose }),
        }),
    });
    try {
        const launched = launchConsoleGame(href, navigate);
        await Promise.resolve();
        expect(document.querySelector("[data-world-travel=live]")).toBeTruthy();
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        expect(await launched).toBe(false);
        expect(dispose).toHaveBeenCalledTimes(1);
        expect(restore).toHaveBeenCalledTimes(1);
        expect(navigate).not.toHaveBeenCalled();
        expect(pendingWorldTravel()).toBeUndefined();
    } finally {
        unregister();
    }
});

it("does not mount the game's scripts until the crouched frame is presented", async () => {
    let painted: () => void;
    const held = new Promise<void>((resolve) => {
        painted = resolve;
    });
    const align = jest.fn(() => held);
    const dispose = jest.fn();
    const unregister = registerConsoleTravel({
        restore: jest.fn(),
        depart: async () => ({ view: pose, mount: () => ({ align, dispose }) }),
    });
    const push = jest.fn(async () => true);
    jest.useFakeTimers();
    try {
        const result = launchConsoleGame(href, push);
        await Promise.resolve();
        jest.advanceTimersByTime(1200);
        await Promise.resolve();
        expect(align).toHaveBeenCalledTimes(1);
        expect(push).not.toHaveBeenCalled();
        painted();
        expect(await result).toBe(true);
        expect(push).toHaveBeenCalledWith(href);
        const trip = claimWorldArrival(false);
        expect(trip.align()).toBe(held);
        trip.lift(true);
        expect(dispose).toHaveBeenCalledTimes(1);
    } finally {
        unregister();
        jest.useRealTimers();
    }
});

it("routes a replacement party call even while its previous stage is unwinding", async () => {
    const first = new AbortController();
    const second = new AbortController();
    const push = jest.fn(async (_href: string) => false);
    const other = "/games/hoop3000?join=room-987654321098";
    let release: () => void;
    const blocked = new Promise<void>((resolve) => {
        release = resolve;
    });
    const depart = jest.fn(async (href: string) => {
        if (href !== other) await blocked;
        return pose;
    });
    const unregister = registerConsoleTravel({ depart, restore: jest.fn() });
    const cue = (signal: AbortSignal) => ({ startAt: 0, stayUntil: 0, signal });
    try {
        const old = launchConsoleGame(href, push, cue(first.signal));
        first.abort();
        const current = launchConsoleGame(other, push, cue(second.signal));
        release();
        await Promise.all([old, current]);
        expect(depart).toHaveBeenCalledTimes(2);
        expect(push.mock.calls).toEqual([[other]]);
        expect(pendingWorldTravel()).toBeUndefined();
    } finally {
        unregister();
    }
});

it("restores input if the Home avatar changes before the trip starts", async () => {
    const restore = jest.fn();
    const start = { depart: async () => pose, restore };
    const unregister = registerConsoleTravel(start);
    const navigate = jest.fn();
    const launch = launchConsoleGame(href, navigate);
    unregister();
    const retire = registerConsoleTravel({ ...start });
    try {
        expect(await launch).toBe(false);
        expect(restore).toHaveBeenCalledTimes(1);
        expect(navigate).not.toHaveBeenCalled();
        expect(pendingWorldTravel()).toBeUndefined();
    } finally {
        retire();
    }
});
