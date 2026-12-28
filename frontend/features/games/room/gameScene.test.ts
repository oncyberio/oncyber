import {
    createGameScenes,
    readGameScene,
    sceneExitLabel,
    SCENE_EXIT_WAIT_MS,
    SCENE_LABEL_MAX,
} from "./gameScene";

function page() {
    const sent: string[] = [];
    let time = 1000;
    const scenes = createGameScenes({
        post: (kind) => sent.push(kind),
        now: () => time,
    });
    return {
        scenes,
        sent,
        pass(ms: number) {
            time += ms;
        },
    };
}

test("a scene message says whether the visitor is in a scene, and its name", () => {
    expect(readGameScene({ inside: true, label: "Flower Dial" })).toEqual({
        label: "Flower Dial",
    });
    expect(readGameScene({ inside: false, label: "Flower Dial" })).toBeNull();
    expect(readGameScene({ label: "Flower Dial" })).toBeNull();
    expect(readGameScene({ inside: "yes" })).toBeNull();
    expect(readGameScene(null)).toBeNull();
    expect(readGameScene("scene")).toBeNull();
    // A name is tidied and bounded; a scene without one is still a scene.
    expect(readGameScene({ inside: true, label: "  The\n  river " })).toEqual({
        label: "The river",
    });
    expect(
        readGameScene({ inside: true, label: "x".repeat(200) }).label
    ).toHaveLength(SCENE_LABEL_MAX);
    expect(readGameScene({ inside: true, label: 7 })).toEqual({ label: "" });
});

test("the back arrow says what it leaves", () => {
    expect(sceneExitLabel(null)).toBeUndefined();
    expect(sceneExitLabel({ label: "Flower Dial" })).toBe("Leave Flower Dial");
    expect(sceneExitLabel({ label: "" })).toBe("Leave this scene");
});

test("outside a scene the back arrow leaves the game", () => {
    const { scenes, sent } = page();
    expect(scenes.scene).toBeNull();
    expect(scenes.back()).toBe(false);
    expect(sent).toEqual([]);
});

test("inside a scene the back arrow leaves the scene, not the game", () => {
    const { scenes, sent } = page();
    expect(scenes.receive("pose", {})).toBe(false);
    expect(
        scenes.receive("scene", { inside: true, label: "Flower Dial" })
    ).toBe(true);
    expect(scenes.scene).toEqual({ label: "Flower Dial" });
    // The press goes to the scene: the game is asked to end it.
    expect(scenes.back()).toBe(true);
    expect(sent).toEqual(["scene-exit"]);
    // The game ends it and says so; the next press leaves the game.
    scenes.receive("scene", { inside: false });
    expect(scenes.scene).toBeNull();
    expect(scenes.back()).toBe(false);
    expect(sent).toEqual(["scene-exit"]);
});

test("a second press while the scene is ending is the same press", () => {
    const { scenes, sent, pass } = page();
    scenes.receive("scene", { inside: true, label: "Flower Dial" });
    expect(scenes.back()).toBe(true);
    pass(300);
    expect(scenes.back()).toBe(true);
    pass(SCENE_EXIT_WAIT_MS - 301);
    expect(scenes.back()).toBe(true);
    // Asked once, however often it was pressed.
    expect(sent).toEqual(["scene-exit"]);
});

test("a scene that does not end when asked never traps the visitor", () => {
    const { scenes, sent, pass } = page();
    scenes.receive("scene", { inside: true, label: "Flower Dial" });
    expect(scenes.back()).toBe(true);
    pass(SCENE_EXIT_WAIT_MS);
    // Still inside: this press leaves the game.
    expect(scenes.back()).toBe(false);
    expect(sent).toEqual(["scene-exit"]);
});

test("each scene is asked afresh", () => {
    const { scenes, sent, pass } = page();
    scenes.receive("scene", { inside: true, label: "Flower Dial" });
    scenes.back();
    scenes.receive("scene", { inside: false });
    pass(60_000);
    scenes.receive("scene", { inside: true, label: "River run" });
    expect(scenes.back()).toBe(true);
    expect(sent).toEqual(["scene-exit", "scene-exit"]);
    // The game saying it again (after a reveal) starts the wait again too.
    pass(SCENE_EXIT_WAIT_MS);
    scenes.receive("scene", { inside: true, label: "River run" });
    expect(scenes.back()).toBe(true);
    expect(sent).toHaveLength(3);
});

test("a game that starts over has the visitor in no scene", () => {
    const { scenes, sent } = page();
    scenes.receive("scene", { inside: true, label: "Flower Dial" });
    scenes.back();
    scenes.reset();
    expect(scenes.scene).toBeNull();
    expect(scenes.back()).toBe(false);
    expect(sent).toEqual(["scene-exit"]);
});
