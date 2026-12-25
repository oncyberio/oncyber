import type { LandingCard } from "../landing-carousel/types";

export const lobbyBackdrop = "/console-home/lobby.svg";

// A party sends only a shelf ID. Resolve art and text locally, and discard
// stale, unknown or non-public items without following a link.
export function partyCover(
    id: string | undefined,
    games: LandingCard[],
    cards: LandingCard[]
) {
    if (!id) return;
    const card =
        games.find((item) => item.id === id) ??
        cards.find((item) => item.id === id);
    if (
        card &&
        !card.spaceId &&
        !card.templateStatus &&
        card.section !== "spaces" &&
        card.section !== "templates"
    )
        return card;
}

// Mirror the centre and curvature of webgpu/consoleWall. The exit prompt
// appears a few strides after spawn. Hysteresis avoids flicker at its edge.
export function nearLobbyWall(x: number, z: number, visible: boolean) {
    if (Math.abs(x) > 10 || z >= 17) return false;
    const distance = Math.hypot(x, z - 17);
    return distance < 22 && distance > (visible ? 16.5 : 17.2);
}
