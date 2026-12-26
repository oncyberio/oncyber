// Where people arrive and where they may walk, as plain data and pure
// functions: no renderer and no page here, so a test can run them
// (test/rules.test.js). Your game's own rules go in this file too.

/** Half the floor's side, in metres. The floor ends here, and so do people. */
export const EDGE = 50;

/** Where visitors arrive, and which way they face: 0 looks down -z. */
export const SPAWN = { x: 0, z: 9, facing: 0 };

/**
 * A place to stand near SPAWN. Everyone gets their own, so two people who
 * open the link together don't arrive inside each other.
 */
export function arrivalSpot(random = Math.random) {
    return {
        x: SPAWN.x + (random() - 0.5) * 4,
        z: SPAWN.z + (random() - 0.5) * 2,
    };
}

/** Keep a walker on the floor: the walking kit's `constrain`. */
export function keepOnFloor(state) {
    const edge = EDGE - 0.4;
    state.x = Math.max(-edge, Math.min(edge, state.x));
    state.z = Math.max(-edge, Math.min(edge, state.z));
    return state;
}
