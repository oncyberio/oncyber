// How the kit's own avatars move, by the watch the check uses (bodies.ts):
// the lobby's clips and the changes between them are quiet, and what games
// do by mistake is not. And a pose of a game's own, carried into the next.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as THREE from "three";
import {
    createArrival,
    createAvatar,
    createCarry,
    loadVRM,
} from "../src/index.ts";
import { bodyFindings, createBodyWatch } from "../src/bodies.ts";

const file = (path) => new URL(path, import.meta.url);
const clips = ["locomotion", "emotes"].map((name) =>
    JSON.parse(readFileSync(file(`../motion/${name}.json`), "utf8"))
);
const vrm = () => {
    const b = readFileSync(file("./fixtures/square.vrm"));
    return loadVRM(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
const JOINTS = ["hips", "chest", "head"].concat(
    ...["left", "right"].map((side) =>
        ["Hand", "LowerLeg", "Foot", "Toes"].map((name) => side + name)
    )
);

/** One avatar for some seconds: `each(avatar, t, dt)` moves it before every picture. */
async function play(seconds, each, { hz = 60, after } = {}) {
    const avatar = createAvatar({ height: 1.75 });
    avatar.attach(await vrm());
    for (const data of clips) avatar.addClips(data);
    const watch = createBodyWatch();
    for (let n = 0; n < seconds * hz; n++) {
        const t = n / hz;
        each(avatar, t, 1 / hz);
        avatar.drive(1 / hz);
        after?.(avatar, t, 1 / hz);
        avatar.root.updateMatrixWorld(true);
        const joints = {};
        for (const name of JOINTS)
            joints[name] = avatar.vrm.humanoid
                .getRawBoneNode(name)
                ?.getWorldPosition(new THREE.Vector3());
        watch.see("a", joints, 1 / hz, {
            doing: avatar.manual ? "pose" : avatar.playing,
            carried: !!(avatar.motion.air || avatar.motion.emote),
        });
    }
    return watch.report();
}
const go = ({ root }, v, way, dt) => {
    root.rotation.y = way;
    root.position.x += Math.sin(way) * v * dt;
    root.position.z += Math.cos(way) * v * dt;
};
const toward = (from, to, most) =>
    from + Math.max(-most, Math.min(most, to - from));

/** Another speed every second, reached at `rate` (m/s each second). */
const paces = (rate) => {
    let v = 0;
    return (avatar, t, dt) => {
        const speeds = [0, 1.6, 4, 6.4, 0, 6.4, 0, 1.6, 0, 3, 0, 5, 1.6, 6, 0];
        v = toward(v, speeds[Math.floor(t)] ?? 0, rate * dt);
        avatar.motion = { speed: v };
        go(avatar, v, 0, dt);
    };
};
const turns = (rate) => {
    let way = 0;
    return (avatar, t, dt) => {
        const ways = [0, 1.5, 3.1, 0, -1.5, -3, 0.5, 2.5];
        way = toward(way, ways[Math.floor(t)] ?? 0, rate * dt);
        avatar.motion = { speed: 4 };
        go(avatar, 4, way, dt);
    };
};
const jumps = (avatar, t, dt) => {
    const speed = [0, 1.6, 4, 7][Math.floor(t / 3)] ?? 4;
    const s = (t % 1.5) - 0.3;
    const y = s > 0 ? 5 * s - 6 * s * s : 0;
    const twice = Math.floor(t / 1.5) % 2 && s > 0.3;
    avatar.motion = {
        speed,
        air: y > 0,
        vy: 5 - 12 * s,
        jumps: y > 0 ? (twice ? 2 : 1) : 0,
    };
    avatar.root.position.y = Math.max(0, y);
    go(avatar, speed, 0, dt);
};
const emotes = (avatar, t) => {
    const names = ["", "HIPHOP", "", "MOONWALK", "PRAYING", "SITTING", ""];
    avatar.motion = { speed: 0, emote: names[Math.floor(t)] };
};

test("the lobby's walk, run, stop, jumps, turns and emotes leap nowhere and stand on their feet", async () => {
    for (const hz of [60, 144])
        for (const [name, seconds, each] of [
            ["other paces", 15, paces(20)],
            ["another pace at once", 15, paces(Infinity)],
            ["turns", 8, turns(12)],
            ["jumps", 12, jumps],
            ["emotes", 7, emotes],
        ]) {
            const report = await play(seconds, each, { hz });
            assert.ok(report.seconds > seconds * 0.95);
            assert.deepEqual(report.leaps, [], `${name} at ${hz}`);
            assert.deepEqual(report.glides, [], `${name} at ${hz}`);
        }
});

test("a body turned round in one picture, or sent along without its speed, is found", async () => {
    const round = bodyFindings(await play(8, turns(Infinity)));
    assert.deepEqual(
        round.map(({ code }) => code),
        ["BODY_LEAPS"]
    );
    const still = await play(5, (avatar, _, dt) => go(avatar, 4, 0, dt));
    const [glides] = bodyFindings(still);
    assert.equal(glides.code, "BODY_GLIDES");
    assert.match(glides.message, /at 4 m\/s/);
});

test("while the check plays, an avatar is looked at as it is drawn, whoever poses it", async () => {
    const before = globalThis.location;
    globalThis.location = { search: "?check=process" };
    try {
        const scene = new THREE.Scene();
        const avatar = createAvatar({ height: 1.75 });
        scene.add(avatar.root);
        avatar.attach(await vrm());
        for (const data of clips) avatar.addClips(data);
        const meshes = [];
        avatar.vrm.scene.traverse((o) => o.isMesh && meshes.push(o));
        // What the renderer does: every matrix, then each mesh, more than once.
        const draw = () => {
            scene.updateMatrixWorld();
            for (const mesh of [...meshes, ...meshes]) mesh.onBeforeRender();
        };
        const report = () => globalThis.__oncyberBodies.report();
        const run = (seconds, each) => {
            for (let n = 0; n < seconds * 60; n++) {
                each?.(n);
                avatar.drive(1 / 60);
                draw();
            }
        };
        const goes = () => go(avatar, 4, 0, 1 / 60);

        avatar.motion = { speed: 4 };
        run(3, goes);
        assert.equal(report().bodies, 1);
        assert.ok(report().seconds > 2.8 && report().seconds <= 3);
        assert.deepEqual([report().leaps, report().glides], [[], []]);
        const { moving } = report();
        assert.ok(moving > 2.8);

        // Moved by a group the game has put it in: its feet walk all the same.
        const group = new THREE.Group();
        scene.add(group);
        group.add(avatar.root);
        const along = () => (group.position.z += 4 / 60);
        run(3, along);
        assert.deepEqual(report().glides, []);
        assert.ok(report().moving > moving + 2.8);

        // On a boat, on a lift: nobody asks for steps, once that is said.
        const { moving: walked } = report();
        avatar.motion = { speed: 0, carried: true };
        run(3, along);
        assert.deepEqual(report().glides, []);
        assert.ok(report().moving < walked + 0.2);
        avatar.motion = { speed: 0 };
        run(3, along);
        assert.equal(bodyFindings(report())[0].code, "BODY_GLIDES");

        // Another avatar put on is no leap, and one that isn't drawn isn't seen.
        avatar.attach(await vrm());
        avatar.vrm.scene.traverse((o) => o.isMesh && meshes.push(o));
        run(1);
        const { seconds } = report();
        for (let n = 0; n < 60; n++) avatar.drive(1 / 60);
        assert.equal(report().seconds, seconds);

        // The game's own pose, with an arm that twitches.
        avatar.manual = true;
        const arm = avatar.vrm.humanoid.getNormalizedBoneNode("leftUpperArm");
        run(3, (n) => {
            arm.rotation.z = n % 30 === 7 ? 1.4 : 0;
            avatar.vrm.update(1 / 60);
        });
        const [leap] = report().leaps;
        assert.equal(leap.joint, "leftHand");
        assert.equal(leap.doing, "a pose of the game's own");
        assert.equal(leap.times, 6);
        avatar.dispose();
    } finally {
        if (before) globalThis.location = before;
        else delete globalThis.location;
        delete globalThis.__oncyberBodies;
    }
});

test("nothing is left of a crouch or of a game's own pose once the clips go on", async () => {
    const view = {
        cameraOffset: { x: 0, y: 2, z: 4.6 },
        cameraTargetOffset: { x: 0, y: 1.05, z: 0 },
        avatarRotation: 0,
        avatarHeight: 1.75,
        fov: 58,
    };
    const swing = ({ vrm }, t) => {
        for (const name of ["spine", "head", "leftLittleProximal", "hips"])
            vrm.humanoid.getNormalizedBoneNode(name)?.rotation.set(t, 0.4, 0);
        vrm.humanoid.getNormalizedBoneNode("hips").position.y -= 0.3;
        vrm.update(1 / 60);
    };
    // A second of standing about with each of these in it. Clips stand still
    // while a game poses, so without it as many pictures are left out.
    const stood = async (does, { from = 10, to = 40, without } = {}) => {
        const avatar = createAvatar({ height: 1.75, phase: 0.3 });
        if (does === "posed as it is put on") avatar.manual = !without;
        avatar.attach(await vrm());
        for (const data of clips) avatar.addClips(data);
        const arrival = createArrival();
        if (does === "crouches" && !without) {
            arrival.stage(view);
            arrival.enter();
        }
        for (let n = 0; n < 60; n++) {
            const posed = does !== "crouches" && n >= from && n < to;
            if (posed && without) continue;
            if (posed && does === "rest, then manual") {
                avatar.rest();
                avatar.manual = true;
            } else {
                avatar.manual = posed;
                if (posed) avatar.rest();
            }
            if (posed) swing(avatar, n / 40);
            arrival.update(1 / 60);
            avatar.drive(1 / 60, arrival.crouch);
        }
        const { humanoid } = avatar.vrm;
        return {
            hips: humanoid.getNormalizedBoneNode("hips").position.y,
            feet: avatar.holder.position.y,
            turned: Object.keys(humanoid.humanBones).map((name) =>
                humanoid
                    .getNormalizedBoneNode(name)
                    .quaternion.clone()
                    .normalize()
            ),
        };
    };
    for (const [does, options] of [
        ["crouches"],
        ["manual, then rest"],
        ["rest, then manual"],
        ["posed as it is put on", { from: 0 }],
    ]) {
        const now = await stood(does, options);
        const never = await stood(does, { ...options, without: true });
        assert.ok(Math.abs(now.hips - never.hips) < 1e-6, `hips, ${does}`);
        assert.ok(Math.abs(now.feet - never.feet) < 1e-6, `feet, ${does}`);
        now.turned.forEach((q, i) => {
            const off = q.angleTo(never.turned[i]);
            assert.ok(off < 1e-5, `bone ${i}, ${does}: ${off}`);
        });
    }
});

/** Two poses of a game's own, `t` seconds into them. */
const POSES = [
    (bone, t) => {
        const s = Math.sin(t * 9);
        bone("leftUpperArm").rotation.set(s * 0.8, 0, -1.2);
        bone("rightUpperArm").rotation.set(-s * 0.8, 0, 1.2);
        bone("leftUpperLeg").rotation.set(-s * 0.7, 0, 0);
        bone("rightUpperLeg").rotation.set(s * 0.7, 0, 0);
    },
    (bone, t) => {
        bone("rightUpperArm").rotation.set(0, Math.sin(t * 5), -1.2);
        bone("spine").rotation.set(0.5, 0.3, 0);
        for (const side of ["left", "right"]) {
            bone(`${side}UpperLeg`).rotation.set(-0.9, 0, 0);
            bone(`${side}LowerLeg`).rotation.set(1.2, 0, 0);
        }
        bone("hips").position.y -= 0.12;
    },
];

test("createCarry: from one pose into another nothing leaps, also while they turn round", async () => {
    const cut = async (carries, spins, hz) => {
        let carry = null,
            was = 0;
        return play(
            5,
            (avatar, t, dt) => {
                avatar.manual = true;
                const { vrm } = avatar;
                const bone = (n) => vrm.humanoid.getNormalizedBoneNode(n);
                const which = Math.floor(t / 0.7) % 2;
                avatar.rest();
                POSES[which](bone, t);
                if (spins)
                    avatar.root.rotation.y = 1.5 * Math.sin(Math.sin(t) * 4);
                if (carries) {
                    carry ??= createCarry(avatar);
                    if (which !== was) carry.next(0.15);
                    carry.update(dt);
                }
                was = which;
                vrm.update(dt);
            },
            { hz }
        );
    };
    for (const hz of [60, 144])
        for (const spins of [false, true]) {
            const rough = await cut(false, spins, hz);
            assert.deepEqual(
                bodyFindings(rough).map(({ code }) => code),
                ["BODY_LEAPS"]
            );
            assert.deepEqual((await cut(true, spins, hz)).leaps, []);
        }
});

test("a swing out of the walk and back into it: a line for the way in, none for the way out", async () => {
    // As docs/games/bodies.md has it, after `kit.update`.
    const swings = async (carries, hz) => {
        let carry = null;
        return play(
            6,
            (avatar, t, dt) => {
                avatar.motion = { speed: 1.6 };
                go(avatar, 1.6, 0, dt);
            },
            {
                hz,
                after(avatar, t, dt) {
                    carry ??= createCarry(avatar);
                    const { vrm } = avatar;
                    const bone = (n) => vrm.humanoid.getNormalizedBoneNode(n);
                    if (t % 1.5 > 0.9) {
                        if (!avatar.manual && carries) carry.next(0.12);
                        avatar.manual = true;
                        avatar.rest();
                        POSES[1](bone, t);
                        carry.update(dt);
                        vrm.update(dt);
                    } else {
                        avatar.manual = false;
                        carry.update(dt);
                    }
                },
            }
        );
    };
    for (const hz of [60, 144]) {
        assert.deepEqual((await swings(true, hz)).leaps, [], `at ${hz}`);
        // Without that line only the way in leaps.
        const { leaps } = await swings(false, hz);
        assert.ok(leaps.length > 0);
        for (const { doing } of leaps) assert.match(doing, / to pose$/);
    }
});

test("createCarry leaves the pose as it is once it is over, goes on as fast as it went, and starts anew after a cut", async () => {
    const avatar = createAvatar({ height: 1.75 });
    avatar.attach(await vrm());
    avatar.manual = true;
    const arm = avatar.vrm.humanoid.getNormalizedBoneNode("leftUpperArm");
    const hips = avatar.vrm.humanoid.getNormalizedBoneNode("hips");
    const rest = hips.position.y;
    const carry = createCarry(avatar);
    const dt = 1 / 60;
    let shown = 0;
    // (Set only when it changes, as an animation mixer does.)
    let set = NaN;
    const show = (angle) => {
        if (angle !== set) arm.rotation.set(0, 0, (set = angle));
        carry.update(dt);
        const now = 2 * Math.asin(arm.quaternion.z);
        const went = now - shown;
        shown = now;
        return went;
    };
    // Going up at 3 rad/s, then a pose that stands still.
    for (let n = 0; n < 20; n++) show((n * 3) / 60);
    carry.next(0.2);
    const first = show(0.4);
    assert.ok(Math.abs(first - 3 / 60) < 0.02, `${first * 60} rad/s`);
    let most = 0;
    for (let n = 0; n < 15; n++) most = Math.max(most, Math.abs(show(0.4)));
    assert.ok(most < 0.12, `${most * 60} rad/s`);
    assert.ok(Math.abs(shown - 0.4) < 1e-6, `${shown}`);
    assert.ok(Math.abs(hips.position.y - rest) < 1e-9);

    // At once, when that is asked for; and after a cut.
    carry.next(0);
    show(1.2);
    assert.ok(Math.abs(shown - 1.2) < 1e-6);
    carry.cut();
    carry.next(0.2);
    show(-0.5);
    assert.ok(Math.abs(shown + 0.5) < 1e-6);
    // Another avatar put on in the middle of it.
    carry.next(0.2);
    show(0.8);
    avatar.attach(await vrm());
    carry.update(dt);
    const other = avatar.vrm.humanoid.getNormalizedBoneNode("leftUpperArm");
    assert.ok(Math.abs(other.quaternion.z) < 1e-9);
});
