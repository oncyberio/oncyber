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
