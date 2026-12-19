/**
 * What Pip, the park's guide, says at each stop of his tour: who made the
 * piece in 1987, then plainly what this park changed or added.
 *
 * The lines live here, not in the game. The game only says where Pip is
 * standing (`character-near` with an `activity` of one of these cues), as
 * it does for the rest of the staff, and the page shows the lines in the
 * speech bubble every character and visitor speaks through
 * (features/lobby/speechBubbles.ts). Each entry of a stop is one bubble.
 */
export const TOUR_GUIDE = "luna-pip";

const stops: Record<string, readonly string[]> = {
    "tour-arch": [
        "This park was put together by André Heller in Hamburg in 1987.",
        "More than thirty artists made its rides, pavilions and signs.",
        "This arch, for example, is by Sonia Delaunay. Look up at her circles.",
        "We have added things of our own: mini games, and rides that do more.",
        "I will point out what is new as we go.",
    ],
    "tour-stage": [
        "This stage is new: we built it for this park.",
        "Step up to the podium and conduct the orchestra. That is one of our mini games.",
    ],
    "tour-dreams": [
        "This carousel is inspired by Arik Brauer's dream creatures.",
        "The birds are our own, and we modified them to make you fly.",
    ],
    "tour-boats": [
        "Christian Ludwig Attersee, a keen sailor, designed this swinging ship.",
        "We turned it into a game: swing high to reach the river, then race to the finish line.",
        "Eight boats race. Whoever isn't a visitor is one of our computer rowers.",
    ],
    "tour-tree": [
        "David Hockney's Enchanted Tree played Strauss waltzes in 1987.",
        "New here: step inside and dance one.",
    ],
    "tour-haring": [
        "Keith Haring painted this carousel. His figures are the seats.",
    ],
    "tour-wheel": [
        "Jean-Michel Basquiat painted this Ferris wheel.",
        "Also new: the chess and checkers tables, the shooting duel, and the glove and ball game.",
        "The rest of the park is yours.",
    ],
};

/** The bubbles for a stop, or null when this is not Pip at a tour stop. */
export function tourLines(cast: unknown, cue: unknown) {
    if (cast !== TOUR_GUIDE || typeof cue !== "string") return null;
    return Object.hasOwn(stops, cue) ? stops[cue] : null;
}

/** Every cue, in the order of the walk. */
export const TOUR_STOPS = Object.keys(stops);
