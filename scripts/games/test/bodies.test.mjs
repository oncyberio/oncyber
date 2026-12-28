// The watch on how bodies move (games/kits/avatar/src/bodies.ts), on a body
// made of a few points: what it says of a run, a jump and a kick, and of the
// mistakes people see at once. The kit's own avatars are in
// games/kits/avatar/test/bodies.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
    bodyFindings,
    bodyWatch,
    createBodyWatch,
} from "../../../games/kits/avatar/src/bodies.ts";

/** Where the joints of somebody at `x` are, `u` into their stride: each foot
 * stands for half of it, then swings forward. */
function stride(x, u, reach, { up = 0 } = {}) {
    const foot = (at) => {
        const w = ((at % 1) + 1) % 1;
        // Still on the ground, or on its way over it.
        const swing = w < 0.5 ? 0 : (1 - Math.cos((w - 0.5) * 2 * Math.PI)) / 2;
        const ahead = w < 0.5 ? reach * (0.5 - w * 2) : reach * (swing - 0.5);
        return { x: x + ahead, y: up + 0.1 + 0.2 * Math.sin(Math.PI * swing) };
    };
    const joints = {
        hips: { x, y: up + 0.95, z: 0 },
        head: { x: x + 0.1, y: up + 1.6, z: 0 },
        leftHand: { x: x + 0.3 * Math.sin(u * 6.28), y: up + 1, z: 0.3 },
        rightHand: { x: x - 0.3 * Math.sin(u * 6.28), y: up + 1, z: -0.3 },
    };
    for (const [side, at] of [
        ["left", u],
        ["right", u + 0.5],
    ]) {
        const { x: fx, y } = foot(at);
        const z = side === "left" ? 0.1 : -0.1;
        joints[`${side}Foot`] = { x: fx, y, z };
        joints[`${side}Toes`] = { x: fx + 0.15, y: y - 0.08, z };
        joints[`${side}LowerLeg`] = { x: (x + fx) / 2 + 0.1, y: up + 0.5, z };
    }
    return joints;
}

/** Somebody who goes at `v` for some seconds; `change` may alter a picture. */
function watched({ v = 4, legs = v, hz = 60, seconds = 6, change, doing }) {
    const watch = createBodyWatch();
    const reach = 1.1;
    let u = 0;
    for (let n = 0; n < seconds * hz; n++) {
        const t = n / hz;
        // A foot that stands goes back under the body as fast as that goes.
        u += legs / (2 * reach) / hz;
        const joints = stride(v * t, u, reach);
        change?.(joints, n, t);
        watch.see("a", joints, 1 / hz, { doing: doing?.(t) ?? "run" });
    }
    return watch.report();
}
const codes = (report) => bodyFindings(report).map(({ code }) => code);
const move = (joints, by) => {
    for (const p of Object.values(joints)) for (const k in by) p[k] += by[k];
};

test("somebody who runs, jumps and kicks is nothing to talk about, at any rate of pictures", () => {
    for (const hz of [50, 60, 72, 90, 120, 144, 240]) {
        const report = watched({
            hz,
            change(joints, _, t) {
                // Up and down again every two seconds: one push, one landing.
                const s = t % 2;
                move(joints, { y: Math.max(0, 4 * s - 6 * s * s) });
                // And a foot that hits something as fast as it gets.
                const k = Math.max(0, Math.min(1, (s - 1.2) / 0.08));
                joints.rightFoot.x += 0.5 * k * k * (s < 1.6 ? 1 : 0.999);
            },
        });
        assert.deepEqual(
            report.leaps.filter(({ joint }) => joint !== "rightFoot"),
            [],
            `${hz} pictures a second`
        );
        assert.ok(report.seconds > 5.5, `${report.seconds} s looked at`);
        assert.deepEqual(report.glides, []);
    }
});

test("a hand that is somewhere else for one picture is found, with what they did", () => {
    const report = watched({
        change(joints, n) {
            if (n % 60 === 30) joints.leftHand.y += 0.4;
        },
        doing: (t) => (t < 3 ? "run" : "wave"),
    });
    assert.deepEqual(
        report.leaps
            .map(({ doing, joint, times }) => `${doing} ${joint} ${times}`)
            .sort(),
        ["run leftHand 3", "wave leftHand 3"]
    );
    // Out by 40 cm and back again: the turn between is twice that.
    assert.ok(report.leaps[0].cm >= 40 && report.leaps[0].cm < 90);
    const [finding] = bodyFindings(report);
    assert.equal(finding.code, "BODY_LEAPS");
    assert.match(
        finding.message,
        /in run the leftHand by \d+ cm \(3 times, the furthest 0\.6 s/
    );
    assert.match(finding.message, /createCarry/);
});

test("a pose cut into another is named after both", () => {
    const report = watched({
        seconds: 4,
        change(joints, _, t) {
            if (Math.floor(t) % 2) {
                joints.head.y -= 0.5;
                joints.rightHand.y += 0.7;
            }
        },
        doing: (t) => (Math.floor(t) % 2 ? "duck" : "run"),
    });
    const said = report.leaps.map(({ doing }) => doing);
    assert.ok(said.includes("run to duck") && said.includes("duck to run"));
    assert.deepEqual(codes(report), ["BODY_LEAPS"]);
});

test("a body moved in steps that the pictures don't match leaps as a whole", () => {
    let at = 0;
    const report = watched({
        change(joints, n, t) {
            // Moved 20 times a second, drawn 60 times.
            if (n % 3 === 0) at = 4 * t;
            move(joints, { x: at - 4 * t });
        },
    });
    assert.equal(report.leaps[0].joint, "body");
    assert.ok(report.leaps[0].times > 20, "it goes on all the time");
    assert.match(bodyFindings(report)[0].message, /the whole body/);
    assert.match(bodyFindings(report)[0].message, /between two steps/);
});

test("standing or walking while they go much faster is gliding, and so are legs that spin", () => {
    for (const [v, legs] of [
        [4, 0],
        [5, 1.6],
        [1.6, 5],
    ]) {
        const report = watched({ v, legs });
        assert.deepEqual(codes(report), ["BODY_GLIDES"], `${v} on ${legs} m/s`);
        assert.ok(Math.abs(report.glides[0].speed - v) < 0.2);
        assert.ok(report.glides[0].seconds > 4);
    }
    for (const v of [1.5, 3, 6, 9])
        assert.deepEqual(watched({ v }).glides, [], `${v} m/s on their feet`);
});

test("in the air or taken along by something, feet need not stand", () => {
    const watch = createBodyWatch();
    for (let n = 0; n < 300; n++)
        watch.see("a", stride(n / 10, 0, 1), 1 / 60, { carried: true });
    assert.deepEqual(codes(watch.report()), []);
    assert.equal(watch.report().moving, 0);
});

test("half the size, half as far; put somewhere else is no leap; far apart nobody can tell", () => {
    const leap = (tall, by) => {
        const watch = createBodyWatch();
        for (let n = 0; n < 60; n++) {
            const joints = stride(0, 0, 0);
            if (n === 30) joints.head.y += by;
            watch.see("a", joints, 1 / 60, { tall });
        }
        return watch.report().leaps.length;
    };
    assert.equal(leap(1.75, 0.08), 1);
    assert.equal(leap(1.75, 0.04), 0);
    assert.equal(leap(0.875, 0.04), 1);
    assert.equal(leap(5, 0.08), 0);

    const put = createBodyWatch();
    for (let n = 0; n < 120; n++)
        put.see("a", stride(n < 60 ? 0 : 30, 0, 0), 1 / 60);
    assert.deepEqual(put.report().leaps, []);
    const slow = watched({
        hz: 25,
        change: (joints, n) => n % 9 === 5 && (joints.head.y += 0.5),
    });
    assert.equal(slow.seconds, 0);
    assert.deepEqual(codes(slow), []);
    // Paused, or a joint the model lacks: nothing goes wrong.
    const watch = createBodyWatch();
    watch.see("a", { hips: null, head: { x: NaN, y: 0, z: 0 } }, 1 / 60);
    watch.see("a", stride(0, 0, 0), 0);
    watch.cut("a");
    watch.cut("nobody");
    assert.deepEqual(codes(watch.report()), []);
    assert.deepEqual(bodyFindings(null), []);
});

test("a quick turn is no leap once it is known which way they face, half a turn in one picture is", () => {
    const turning = (steps, told = true) => {
        const watch = createBodyWatch();
        let facing = 0;
        for (let n = 0; n < 240; n++) {
            facing += steps[n % 60] ?? 0; // another turn every second
            const s = Math.sin(facing),
                c = Math.cos(facing);
            const at = (ahead, left, y) => ({
                x: ahead * s + left * c,
                y,
                z: ahead * c - left * s,
            });
            const joints = {
                hips: at(0, 0, 0.9),
                head: at(0.19, 0, 1.6),
                leftHand: at(0.05, 0.3, 0.9),
            };
            watch.see("a", joints, 1 / 60, told ? { facing } : {});
        }
        return codes(watch.report());
    };
    // The lobby's walk sets off the other way: most of it straight away.
    const eased = [1.04, 0.38, 0.31, 0.25, 0.2, 0.17, 0.14, 0.11, 0.09];
    assert.deepEqual(turning(eased), []);
    assert.deepEqual(turning(eased, false), ["BODY_LEAPS"]);
    assert.deepEqual(turning([Math.PI]), ["BODY_LEAPS"]);
});

test("one leap or two are let go", () => {
    const report = watched({
        change(joints, n) {
            if (n === 100 || n === 200) joints.head.y += 0.5;
        },
    });
    assert.equal(report.leaps[0].times, 2);
    assert.deepEqual(codes(report), []);
});

test("a page has one watch, and only while the check plays it", () => {
    const before = globalThis.location;
    try {
        globalThis.location = { search: "?lobby" };
        assert.equal(bodyWatch(), null);
        globalThis.location = { search: "?check=process&video" };
        const watch = bodyWatch();
        assert.ok(watch && watch === bodyWatch());
        assert.equal(globalThis.__oncyberBodies, watch);
    } finally {
        if (before) globalThis.location = before;
        else delete globalThis.location;
        delete globalThis.__oncyberBodies;
    }
});

function bend(joints, degrees) {
    const a = (degrees * Math.PI) / 180;
    joints.neck = {
        x: joints.hips.x + 0.5 * Math.sin(a),
        y: joints.hips.y + 0.5 * Math.cos(a),
        z: 0,
    };
}

test("a back folding only between simulation steps is visible on fast screens", () => {
    for (const hz of [60, 120, 144]) {
        const report = watched({
            hz,
            change(joints, n) {
                bend(joints, hz > 60 && n % hz === 9 ? 103 : 26);
            },
        });
        assert.equal(codes(report).includes("BODY_FOLDS"), hz > 60);
        if (hz > 60) {
            assert.equal(report.folds[0].times, 6);
            assert.equal(report.folds[0].degrees, 103);
            assert.equal(report.folds[0].doing, "run");
        }
    }
});

test("a rapid swing, a deep sustained lean and a gradual lean are different", () => {
    const lean = (degrees) =>
        watched({
            hz: 120,
            change(joints, n, t) {
                bend(joints, degrees(t));
            },
        });
    const sharp = lean((t) => (t % 1 < 0.2 ? 4 : 52));
    assert.ok(codes(sharp).includes("BODY_FOLDS"));
    assert.equal(sharp.folds[0].swing, 48);
    assert.ok(codes(lean(() => 65)).includes("BODY_FOLDS"));
    assert.deepEqual(lean((t) => Math.min(53, 3 + 60 * t)).folds, []);
    assert.deepEqual(lean(() => 35).folds, []);
});

test("rest, slides, carried bodies, missing joints and cuts have no running history", () => {
    for (const mode of [
        "still",
        "low",
        "air",
        "missing",
        "cut",
        "gap",
        "teleport",
    ]) {
        const w = createBodyWatch();
        for (let n = 0; n < 100; n++) {
            const first = n % 2 === 0;
            const j = stride(
                mode === "still"
                    ? 0
                    : n / 30 +
                          (mode === "teleport"
                              ? Math.floor((n + 1) / 2) * 4
                              : 0),
                n / 30,
                1
            );
            if (mode === "low") j.hips.y = 0.37;
            bend(j, first ? 2 : 53);
            if (mode === "missing") {
                delete j.neck;
                delete j.head;
            }
            if (mode === "cut" && !first) w.cut(1);
            w.see(1, j, mode === "gap" && !first ? 0.08 : 1 / 120, {
                carried: mode === "air" && !first,
            });
        }
        assert.deepEqual(w.report().folds, [], mode);
    }
    assert.deepEqual(
        bodyFindings({
            leaps: [],
            glides: [],
            bodies: 0,
            seconds: 0,
            moving: 0,
        }),
        []
    );
});
