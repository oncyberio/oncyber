import { loadSceneInfo, sceneSlug, withSceneRoom } from "./sceneRoom";

describe("built scenes (?scene)", () => {
    it("reads a safe slug from the address", () => {
        expect(sceneSlug("?scene=highland")).toBe("highland");
        expect(sceneSlug("?scene=../secret")).toBeNull();
        expect(sceneSlug("?other=1")).toBeNull();
    });

    it("fetches the scene's description from its folder", async () => {
        const fetcher = jest.fn(async () => ({
            ok: true,
            json: async () => ({ version: 3, spawn: { x: 1, z: 2, yaw: 0.5 } }),
        }));
        const info = await loadSceneInfo("highland", fetcher);
        expect(fetcher.mock.calls[0][0]).toBe("/scenes/highland/scene.json");
        expect(info.base).toBe("/scenes/highland");
        await expect(
            loadSceneInfo("gone", async () => ({ ok: false, status: 404 }))
        ).rejects.toThrow("404");
    });

    it("swaps the space's room for the scene, keeping the rest", () => {
        const destination = withSceneRoom(
            { slug: "classic", title: "Mine", path: "/room.glb", avatarSize: 0.4 },
            {
                base: "/scenes/highland",
                version: 3,
                spawn: { x: 10, z: -4, yaw: 1 },
                background: "#c4c9ca",
                fog: { near: 30, far: 280 },
            }
        );
        expect(destination.title).toBe("Mine");
        expect(destination.path).toBe("/scenes/highland/scene.glb?v=3");
        expect(destination.paths).toEqual({ high: destination.path });
        expect(destination.avatarSize).toBeUndefined();
        expect(destination.initialPlayerPosition).toEqual({ x: 10, y: 0, z: -4 });
        expect(destination.initialPlayerRotation.y).toBe(1);
        expect(destination.fog).toEqual({ enabled: true, near: 30, far: 280 });
        expect(destination.enableSky).toBe(false);
        expect(destination.sceneRoom.base).toBe("/scenes/highland");
    });
});
