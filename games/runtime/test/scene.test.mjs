import assert from "node:assert/strict";
import test from "node:test";
import { SCENE_LABEL_MAX, createScenes } from "../src/scene.ts";

function game() {
    const sent = [];
    let exits = 0;
    const scenes = createScenes({
        post: (kind, data) => sent.push({ kind, ...data }),
        exit: () => void exits++,
    });
    return { scenes, sent, exits: () => exits };
}

test("the game says when the visitor steps into a scene and out of it", () => {
    const { scenes, sent } = game();
    assert.equal(scenes.label, null);
    scenes.enter("Flower Dial");
    assert.equal(scenes.label, "Flower Dial");
    // Said once, however often the game's loop repeats it.
    scenes.enter("Flower Dial");
    scenes.leave();
    scenes.leave();
    assert.deepEqual(sent, [
        { kind: "scene", inside: true, label: "Flower Dial" },
        { kind: "scene", inside: false },
    ]);
});

test("one scene straight into another is said as the new one", () => {
    const { scenes, sent } = game();
    scenes.enter("Tower");
    scenes.enter("  River\n run ");
    assert.deepEqual(sent.at(-1), {
        kind: "scene",
        inside: true,
        label: "River run",
    });
    scenes.enter("x".repeat(200));
    assert.equal(sent.at(-1).label.length, SCENE_LABEL_MAX);
});

test("the page's back arrow does what the scene's own exit does, only in a scene", () => {
    const { scenes, exits } = game();
    assert.equal(scenes.receive("departure"), false);
    // Outside a scene the message is the scene's, and nothing happens.
    assert.equal(scenes.receive("scene-exit"), true);
    assert.equal(exits(), 0);
    scenes.enter("Flower Dial");
    assert.equal(scenes.receive("scene-exit"), true);
    assert.equal(exits(), 1);
    // The game ends the scene in its own time and says so itself.
    assert.equal(scenes.label, "Flower Dial");
});

test("the game can say it again for a page that has only just started listening", () => {
    const { scenes, sent } = game();
    scenes.announce();
    scenes.enter("Flower Dial");
    scenes.announce();
    assert.deepEqual(sent, [
        { kind: "scene", inside: false },
        { kind: "scene", inside: true, label: "Flower Dial" },
        { kind: "scene", inside: true, label: "Flower Dial" },
    ]);
});
