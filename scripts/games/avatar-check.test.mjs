import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { browserForTests } from "./test/browser.mjs";
import {
    avatarStage,
    castWarnings,
    idleProblems,
    pickerProblems,
    sentDoubleJump,
    walkingKeys,
} from "./avatar-check.mjs";
import { poseCode } from "../../games/kits/avatar/src/motion.ts";

const world = {
    format: "world",
    arrival: { walkable: true },
    locomotion: "lobby",
    runtime: {
        input: {
            jump: { keyboard: ["Space"] },
            camera: { keyboard: ["KeyQ"] },
        },
    },
};

test("walkable worlds are tested with their own bindings", () => {
    assert.deepEqual(walkingKeys(world), { camera: "KeyQ", jump: "Space" });
    assert.deepEqual(walkingKeys({ ...world, format: "match" }), {});
    assert.deepEqual(walkingKeys({ ...world, arrival: {} }), {});
    assert.deepEqual(walkingKeys({ ...world, runtime: {} }), {});
    const custom = { ...world, locomotion: "own" };
    assert.deepEqual(walkingKeys(custom), { camera: "KeyQ" });
    assert.deepEqual(walkingKeys({ ...world, avatars: { motion: "own" } }), {
        camera: "KeyQ",
    });
    assert.deepEqual(
        walkingKeys({ ...custom, avatars: { doubleJump: true } }),
        {
            camera: "KeyQ",
            jump: "Space",
        }
    );
});

test("a game with a cast of its own is told how to say so", (t) => {
    const out = mkdtempSync(join(tmpdir(), "cast-"));
    t.after(() => rmSync(out, { recursive: true, force: true }));
    const cars = { avatars: { others: "other", why: "Racers are cars." } };
    writeFileSync(join(out, "index.js"), "race()");
    assert.deepEqual(castWarnings(world, out), []);
    const [warning] = castWarnings(cars, out);
    assert.equal(warning.code, "AVATAR_CAST");
    assert.match(warning.message, /playAs\("cast"\)/);
    writeFileSync(
        join(out, "index.js"),
        'post({type:"oncyber:game:play-as",who:"cast"})'
    );
    assert.deepEqual(castWarnings(cars, out), []);
});

test("the first jump and its flip must be visible to peers on separate presses before landing", () => {
    const launch = poseCode({ air: true, jumps: 1, vy: 4 });
    const fall = poseCode({ air: true, jumps: 1, vy: -5 });
    const flip = poseCode({ air: true, jumps: 2, vy: -5 });
    assert.deepEqual([launch, fall, flip], [3, 6, 5]);
    assert.equal(sentDoubleJump([launch, flip], 1), true);
    assert.equal(sentDoubleJump([0, launch, fall, flip, 0], 3), true);
    assert.equal(sentDoubleJump([launch, fall, 0], 1), false);
    assert.equal(sentDoubleJump([launch, 0, flip], 1), false);
    assert.equal(sentDoubleJump([launch, flip], 2), false);
    assert.equal(sentDoubleJump([launch, flip], 0), false);
    assert.equal(sentDoubleJump([0, flip], 1), false);
    assert.equal(sentDoubleJump([], 0), false);
});

const standing = {
    avatarSelf: "vrm",
    avatarMotion: "page",
    avatarArrival: "standing",
    avatarPlaying: "IDLE_CC0",
    avatarClips: [
        "IDLE",
        "IDLE_CC0",
        "IDLE_ONCYBER",
        "DOUBLE_JUMP",
        "DROP_IDLE",
    ],
};
test("the ready idle comes first, then either relaxed idle with the supplied lobby variants", () => {
    const check = (entered, motion) =>
        idleProblems(world, { entered, motion }, standing.avatarClips);
    for (const avatarPlaying of ["IDLE_CC0", "IDLE", "IDLE_ONCYBER"])
        assert.deepEqual(check(standing, { ...standing, avatarPlaying }), []);
    assert.match(
        check({ ...standing, avatarPlaying: "IDLE" }, standing)[0],
        /first standing idle/
    );
    assert.match(
        check(standing, { ...standing, avatarPlaying: "WALK" })[0],
        /standing idle/
    );
    assert.match(
        check(standing, { ...standing, avatarClips: ["IDLE", "IDLE_CC0"] })[0],
        /IDLE_ONCYBER.*DOUBLE_JUMP.*DROP_IDLE/
    );
    const old = { ...standing, avatarPlaying: "IDLE", avatarClips: ["IDLE"] };
    assert.deepEqual(
        idleProblems(world, { entered: old }, old.avatarClips),
        []
    );
});

test("the idle check only applies to a standing lobby walker reporting clip facts", () => {
    const inactive = { ...standing, avatarPlaying: "SITTING", avatarClips: [] };
    for (const partial of [
        { avatarPlaying: undefined, avatarClips: undefined },
        { avatarArrival: "rising" },
        { avatarArrival: "crouched" },
        { avatarEmote: "SITTING" },
        { seated: true },
        { poseCode: 1 },
        { avatarSelf: "stand-in" },
    ]) {
        const entered = { ...inactive, ...partial };
        assert.deepEqual(
            idleProblems(world, { entered }, standing.avatarClips),
            []
        );
    }
    for (const partial of [
        { format: "match" },
        { locomotion: "own" },
        { arrival: { walkable: false } },
    ])
        assert.deepEqual(
            idleProblems(
                { ...world, ...partial },
                { entered: inactive },
                standing.avatarClips
            ),
            []
        );
});

const { chromium, skip } = browserForTests();

test(
    "browser: the avatar stage presses both keys in the game frame and observes its room poses",
    { skip },
    async (t) => {
        const dir = mkdtempSync(join(tmpdir(), "avatar-check-"));
        t.after(() => rmSync(dir, { recursive: true, force: true }));
        writeFileSync(
            join(dir, "index.html"),
            `<!doctype html><script>
        const send = (kind, fields) => parent.postMessage({ type: "oncyber:game:" + kind, ...fields }, "*");
        let walkingCamera = "first-person", jumps = 0;
        addEventListener("message", ({ data }) => {
            if (data.type === "oncyber:game:identity") send("ready");
            if (data.type === "oncyber:inspect") parent.postMessage({
                type: "oncyber:inspect-result", nonce: data.nonce, inspect: { walkingCamera }
            }, "*");
        });
        addEventListener("keydown", event => {
            if (event.repeat) return;
            if (event.code === "KeyQ")
                walkingCamera = walkingCamera === "first-person" ? "follow" : "first-person";
            if (event.code === "Space")
                send("pose", { x: 0, y: ++jumps, z: 0, h: 0, a: jumps === 1 ? 3 : 5 });
        });
        send("hello");
    </script>`
        );
        const why = "This fixture only sends movement and camera state.";
        const report = await avatarStage({
            id: "walk",
            source: dir,
            out: dir,
            chromium,
            manifest: {
                ...world,
                avatars: {
                    others: "other",
                    why,
                    arrival: "none",
                    arrivalWhy: why,
                    motion: "own",
                    motionWhy: why,
                    doubleJump: true,
                },
            },
        });
        assert.deepEqual(report.findings, []);
        assert.deepEqual(report.facts.camera.views, [
            "first-person",
            "follow",
            "first-person",
        ]);
        assert.deepEqual(report.facts.jump.poses, [3, 5]);
    }
);

// A game that draws the other player and answers the page's `speech` the
// way `answer` (the body of its listener) says.
function speechGame(t, answer, selfInFrame = true, speech = "lines") {
    const dir = mkdtempSync(join(tmpdir(), "avatar-speech-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    writeFileSync(
        join(dir, "index.html"),
        `<!doctype html><script>
        const send = (kind, fields) => parent.postMessage({ type: "oncyber:game:" + kind, ...fields }, "*");
        addEventListener("message", ({ data }) => {
            if (data.type === "oncyber:game:identity") send("ready");
            if (data.type === "oncyber:inspect") parent.postMessage({
                type: "oncyber:inspect-result", nonce: data.nonce,
                inspect: { avatarOthersDrawn: 1, avatarOthersVrm: 1, avatarSelfInFrame: ${selfInFrame} }
            }, "*");
            if (data.type === "oncyber:game:speech") { const ids = data.ids; ${answer} }
        });
        send("hello");
    </script>`
    );
    const why = "This fixture only answers the chat line question.";
    return avatarStage({
        id: "speech",
        source: dir,
        out: dir,
        chromium,
        manifest: {
            avatars: {
                ...(speech && { speech }),
                arrival: "none",
                arrivalWhy: why,
                motion: "own",
                motionWhy: why,
            },
        },
    });
}
const PLACES = `ids.map((id, i) => ({ id, x: 0.4 + 0.2 * i, y: 0.3, scale: 100 }))`;

test(
    "browser: a game that says where both name tags are, and stops when the lines go, passes",
    { skip },
    async (t) => {
        const report = await speechGame(
            t,
            `send("speech-at", { at: ${PLACES} });`
        );
        assert.deepEqual(report.findings, []);
        assert.deepEqual(report.facts.speech.asked, ["check-1", "check-2"]);
        assert.deepEqual(report.facts.speech.wanted, ["check-2", "check-1"]);
        assert.deepEqual(
            report.facts.speech.at.map((point) => point.id),
            ["check-1", "check-2"]
        );
        assert.equal(report.facts.speech.cleared, true);
    }
);

test(
    "browser: a game that never answers whose chat line is on screen fails",
    { skip },
    async (t) => {
        const report = await speechGame(t, "");
        assert.equal(report.status, "failed");
        assert.deepEqual(
            report.findings.map((finding) => finding.code),
            ["AVATAR_SPEECH"]
        );
        assert.match(report.findings[0].message, /never said where/);
        assert.equal(report.facts.speech.at, null);
    }
);

test(
    "browser: the visitor's own line needs a place while their body is in the frame, and only then",
    { skip },
    async (t) => {
        const others = `send("speech-at", { at: ${PLACES}.filter((p) => p.id !== "check-1") });`;
        const third = await speechGame(t, others);
        assert.deepEqual(
            third.findings.map((finding) => finding.code),
            ["AVATAR_SPEECH"]
        );
        assert.match(third.findings[0].message, /visitor's own chat line/);
        // In first person there is no body to stand over.
        const first = await speechGame(t, others, false);
        assert.deepEqual(first.findings, []);
        assert.deepEqual(first.facts.speech.wanted, ["check-2"]);
    }
);

test(
    "browser: a game that keeps its places after the lines went fails",
    { skip },
    async (t) => {
        const report = await speechGame(
            t,
            `if (ids.length) send("speech-at", { at: ${PLACES} });`
        );
        assert.deepEqual(
            report.findings.map((finding) => finding.code),
            ["AVATAR_SPEECH"]
        );
        assert.match(report.findings[0].message, /never said so/);
        assert.equal(report.facts.speech.cleared, false);
    }
);

test(
    "browser: a game that says why no line stands over its avatars is not asked",
    { skip },
    async (t) => {
        const dir = mkdtempSync(join(tmpdir(), "avatar-speech-"));
        t.after(() => rmSync(dir, { recursive: true, force: true }));
        writeFileSync(
            join(dir, "index.html"),
            `<!doctype html><script>
            const send = (kind, fields) => parent.postMessage({ type: "oncyber:game:" + kind, ...fields }, "*");
            addEventListener("message", ({ data }) => {
                if (data.type === "oncyber:game:identity") send("ready");
                if (data.type === "oncyber:inspect") parent.postMessage({
                    type: "oncyber:inspect-result", nonce: data.nonce,
                    inspect: { avatarOthersDrawn: 1, avatarOthersVrm: 1, avatarSelfInFrame: true }
                }, "*");
            });
            send("hello");
        </script>`
        );
        const why = "This fixture only answers the chat line question.";
        const speechWhy =
            "Everyone here is a lantern in the dark; a line of text would give them away.";
        const report = await avatarStage({
            id: "speech",
            source: dir,
            out: dir,
            chromium,
            manifest: {
                avatars: {
                    arrival: "none",
                    arrivalWhy: why,
                    motion: "own",
                    motionWhy: why,
                    speech: "none",
                    speechWhy,
                },
            },
        });
        assert.deepEqual(report.findings, []);
        assert.equal(report.facts.speech, undefined);
        assert.deepEqual(
            report.skipped.find((entry) => entry.check === "speech"),
            { check: "speech", why: speechWhy }
        );
    }
);

test("the picker leaves the soundtrack, clock and walking view alone", () => {
    const before = {
        audioSuspended: false,
        hostPhase: "entered",
        walkingCamera: "follow",
    };
    assert.deepEqual(
        pickerProblems(before, { ...before, hostInputPaused: true }),
        []
    );
    for (const patch of [
        { audioSuspended: true },
        { hostPhase: "suspended" },
        { walkingCamera: "first-person" },
    ])
        assert.equal(pickerProblems(before, { ...before, ...patch }).length, 1);
});

test(
    "browser: an older manifest gets a warning for missing chat positions",
    { skip },
    async (t) => {
        const report = await speechGame(t, "", true, null);
        assert.equal(report.status, "passed");
        assert.deepEqual(report.findings, []);
        assert.equal(report.warnings[0].code, "AVATAR_SPEECH");
    }
);
