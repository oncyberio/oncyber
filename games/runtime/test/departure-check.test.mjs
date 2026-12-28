import assert from "node:assert/strict";
import test from "node:test";
import { avatarOnScreen, readTravelView } from "../src/departure.ts";
import {
    compareAvatar,
    judgeCalledOff,
    judgeDeparture,
    judgeSceneExit,
    judgeSeam,
    lobbyAvatarBox,
    readView,
    DEPARTURE_WAIT_MS,
    RESUME_WAIT_MS,
    SCENE_EXIT_WAIT_MS,
} from "../../../scripts/games/departure-check.mjs";

const view = {
    cameraOffset: { x: 0.4, y: 2.3, z: 4.8 },
    cameraTargetOffset: { x: 0, y: 1.25, z: 0 },
    avatarRotation: 0,
    avatarHeight: 1.75,
    fov: 50,
};
const aspect = 16 / 9;
const box = lobbyAvatarBox(view, aspect);
const frames = [
    { ms: 0, phase: "playing", lit: 1 },
    { ms: 300, phase: "leaving", lit: 0.4 },
    { ms: 600, phase: "last", lit: 0.02 },
];
const seen = (b = box, outside = 0) => ({
    lit: 0.02,
    outside,
    box: { ...b, width: 0.1 },
});
const judge = (over = {}) =>
    judgeDeparture({
        answerMs: 480,
        answer: { view },
        frames,
        last: seen(),
        held: seen(),
        aspect,
        ...over,
    });

test("the check projects the lobby's frame exactly as the runtime does", () => {
    for (const v of [
        view,
        { ...view, cameraOffset: { x: -3, y: 4, z: -2 }, fov: 72 },
        { ...view, cameraTargetOffset: { x: 1, y: 0.4, z: -1 } },
    ])
        for (const a of [16 / 9, 9 / 19.5])
            assert.deepEqual(lobbyAvatarBox(v, a), avatarOnScreen(v, a));
    assert.equal(readView({ ...view, fov: 0 }), null);
    assert.equal(readTravelView({ ...view, fov: 0 }), null);
});

test("a matched departure passes and reports both avatars", () => {
    const result = judge();
    assert.equal(result.status, "passed");
    assert.equal(result.lobbyFrame, "projected");
    assert.deepEqual(result.lobbyAvatar, box);
});

test("no answer, a late answer and a missing view fail", () => {
    assert.equal(judge({ answerMs: null }).code, "DEPARTURE_NO_ANSWER");
    assert.equal(
        judge({ answerMs: DEPARTURE_WAIT_MS + 1 }).code,
        "DEPARTURE_SLOW"
    );
    // A slow check browser gets a few frames of slack, a slow game does not.
    assert.equal(
        judge({ answerMs: DEPARTURE_WAIT_MS + 900, frameMs: 400 }).status,
        "passed"
    );
    assert.equal(
        judge({ answerMs: DEPARTURE_WAIT_MS + 4000, frameMs: 400 }).code,
        "DEPARTURE_SLOW"
    );
    assert.equal(
        judge({
            answer: { view: null, problem: "DEPARTURE_AVATAR_BEHIND_CAMERA" },
        }).code,
        "DEPARTURE_NO_VIEW"
    );
});

test("any black frame fails, at any point of leaving", () => {
    const result = judge({
        frames: [
            frames[0],
            { ms: 300, phase: "leaving", lit: 0.0002 },
            frames[2],
        ],
    });
    assert.equal(result.code, "DEPARTURE_BLACK_FRAME");
    assert.match(result.error, /300 ms/);
});

test("an avatar-less last frame fails", () => {
    assert.equal(
        judge({ last: { lit: 0.3, outside: 0.3, box: null } }).code,
        "DEPARTURE_NO_AVATAR"
    );
});

test("a world or interface left on screen fails", () => {
    assert.equal(
        judge({ last: seen(box, 0.35) }).code,
        "DEPARTURE_WORLD_VISIBLE"
    );
});

test("an avatar in the wrong place or at the wrong size fails", () => {
    const moved = judge({ last: seen({ ...box, x: box.x + 0.1 }) });
    assert.equal(moved.code, "DEPARTURE_MISMATCH");
    assert.match(moved.error, /right of where the lobby draws it/);
    const big = judge({
        last: seen({ ...box, top: box.top - 0.2, height: box.height + 0.2 }),
    });
    assert.equal(big.code, "DEPARTURE_MISMATCH");
    assert.match(big.error, /x the size/);
    assert.deepEqual(compareAvatar(box, box), []);
});

test("the frame must hold after the game answers", () => {
    assert.equal(
        judge({ held: { lit: 0, outside: 0, box: null } }).code,
        "DEPARTURE_NOT_HELD"
    );
    assert.equal(
        judge({ held: seen({ ...box, x: box.x + 0.03 }) }).code,
        "DEPARTURE_NOT_HELD"
    );
});

test("a recorded seam compares the game's last frame with the lobby's first", () => {
    const frame = (side, b = box, lit = 0.02) => ({
        side,
        lit,
        outside: 0,
        box: b && { ...b, width: 0.1 },
    });
    const seam = [frame("game"), frame("game"), frame("lobby"), frame("lobby")];
    const result = judgeSeam(seam);
    assert.equal(result.status, "passed");
    assert.equal(result.lobbyFrame, "recorded");
    assert.equal(judgeSeam([frame("game")]).code, "DEPARTURE_NO_SEAM");
    // One black frame between the two is a failure, on either side.
    assert.equal(
        judgeSeam([frame("game"), frame("lobby", null, 0), frame("lobby")])
            .code,
        "DEPARTURE_BLACK_FRAME"
    );
    assert.equal(
        judgeSeam([frame("game", null, 0), frame("lobby")]).code,
        "DEPARTURE_BLACK_FRAME"
    );
    const jump = judgeSeam([
        frame("game"),
        frame("lobby", { ...box, bottom: box.bottom + 0.1 }),
    ]);
    assert.equal(jump.code, "DEPARTURE_MISMATCH");
    assert.match(jump.error, /feet/);
});

// A visitor left a film with the page's back arrow and stood alone in a
// black world: the game had staged its last frame and nothing undid it.
const calledOff = (over = {}) =>
    judgeCalledOff({
        resumedMs: 12,
        playing: { lit: 0.6, outside: 0.5 },
        staged: { lit: 0.02, outside: 0.001 },
        resumed: { lit: 0.5, outside: 0.42 },
        secondMs: 640,
        ...over,
    });

test("a trip called off gives the game back", () => {
    assert.equal(calledOff().status, "passed");
    // The game never said it took its last frame back.
    const stuck = calledOff({ resumedMs: null, resumed: null });
    assert.equal(stuck.code, "DEPARTURE_DEAD_END");
    assert.match(stuck.error, /resume/);
    // It said so, and the screen is still the avatar alone on black.
    const dark = calledOff({ resumed: { lit: 0.02, outside: 0.001 } });
    assert.equal(dark.code, "DEPARTURE_DEAD_END");
    assert.match(dark.error, /still shows its last frame/);
    // Seconds of black are a dead end to the visitor looking at them.
    assert.equal(
        calledOff({ resumedMs: RESUME_WAIT_MS + 1 }).code,
        "DEPARTURE_DEAD_END"
    );
    // A check browser that draws a frame a second is not the game's fault.
    assert.equal(
        calledOff({ resumedMs: RESUME_WAIT_MS + 900, frameMs: 1000 }).status,
        "passed"
    );
});

test("a game too dark to tell apart from its last frame is judged by its word", () => {
    const night = {
        playing: { lit: 0.004, outside: 0.003 },
        staged: { lit: 0.002, outside: 0 },
        resumed: { lit: 0.004, outside: 0.003 },
    };
    assert.equal(calledOff(night).status, "passed");
    assert.equal(
        calledOff({ ...night, resumedMs: null }).code,
        "DEPARTURE_DEAD_END"
    );
});

test("a game sent back from its last frame can still leave", () => {
    const once = calledOff({ secondMs: null });
    assert.equal(once.code, "DEPARTURE_ONCE");
    assert.match(once.error, /could never leave/);
});

test("the back arrow ends the scene the scenario stopped in", () => {
    // Most scenarios end in no scene: nothing to judge.
    assert.equal(judgeSceneExit({ inside: false }).status, "skipped");
    assert.equal(
        judgeSceneExit({ inside: true, label: "Flower Dial", endedMs: 80 })
            .status,
        "passed"
    );
    const deaf = judgeSceneExit({
        inside: true,
        label: "Flower Dial",
        endedMs: null,
    });
    assert.equal(deaf.code, "DEPARTURE_SCENE_NO_EXIT");
    assert.match(deaf.error, /"Flower Dial"/);
    // Slower than the page waits: the next press would leave the game.
    const slow = judgeSceneExit({
        inside: true,
        endedMs: SCENE_EXIT_WAIT_MS + 1,
    });
    assert.equal(slow.code, "DEPARTURE_SCENE_NO_EXIT");
    assert.match(slow.error, /a scene took/);
});
