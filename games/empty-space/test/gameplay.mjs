// The check runs this on its own, with no browser (docs/games/contract.md):
// one rule of the game, driven by an action from game.json. Here: walking
// off the floor is not possible. Test your own game's rule instead once it
// has one.
import { EDGE, keepOnFloor } from "../src/rules.js";

export const action = "up";

export default function step(state = { x: 0, z: 2 - EDGE }, input, seconds) {
    state.z -= input.up * seconds;
    return keepOnFloor(state);
}
