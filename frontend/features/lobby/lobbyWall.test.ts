import { nearLobbyWall, partyCover } from "./lobbyWall";
import type { LandingCard } from "../landing-carousel/types";

test("party previews use only locally known public catalog covers", () => {
    const game = { id: "game-fixture" } as LandingCard;
    const gallery = { id: "gallery" } as LandingCard;
    expect(partyCover("game-fixture", [game], [gallery])).toBe(game);
    expect(partyCover("gallery", [game], [gallery])).toBe(gallery);
    expect(partyCover(undefined, [game], [gallery])).toBeUndefined();
    expect(partyCover("missing", [game], [gallery])).toBeUndefined();
    expect(
        partyCover("gallery", [], [{ ...gallery, spaceId: "private" }])
    ).toBeUndefined();
    expect(
        partyCover("gallery", [], [{ ...gallery, templateStatus: "free" }])
    ).toBeUndefined();
});
test("Back to Home only appears near the curved screen, with hysteresis", () => {
    expect(nearLobbyWall(0, 3, false)).toBe(false);
    expect(nearLobbyWall(0, -1, false)).toBe(true);
    expect(nearLobbyWall(0, 0, true)).toBe(true);
    expect(nearLobbyWall(0, 0, false)).toBe(false);
    expect(nearLobbyWall(9, 1, false)).toBe(true);
    expect(nearLobbyWall(12, 1, true)).toBe(false);
    expect(nearLobbyWall(0, -6, true)).toBe(false);
});
