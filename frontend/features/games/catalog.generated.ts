// TEMP, never merge: written by polymarket-plaza/dev/preview.mjs.
import type { GameEntry } from "./catalog";

export const GAMES: Record<string, GameEntry> = {
    "polymarket-plaza": {
        id: "polymarket-plaza",
        title: "Polymarket Plaza",
        tagline: "an oasis that runs on Polymarket's odds",
        description:
            "A white amphitheatre in a blue lagoon. The floor is the busiest question on Polymarket, split by its odds. Turn a console's knob through live markets, watch a balloon go up for every trade, and buy a side through Oncyber.",
        players: {
            min: 1,
            max: 8,
        },
        tags: ["hangout", "social", "markets"],
        thumbnail: "/game-builds/polymarket-plaza/thumbnail.jpg",
        partySizes: [2, 3, 4, 5, 6, 7, 8],
        devices: ["desktop", "phone", "gamepad"],
        room: null,
        socialRoom: "polymarket-plaza-preview-v1",
        together: true,
        relay: false,
        crowdLabel: "in the plaza",
    },
};
