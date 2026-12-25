// Run from multiplayer with node node_modules/ts-node/dist/bin.js scripts/tumble-bench.ts
import assert from "assert";
import { performance } from "perf_hooks";
import { loadEngine } from "../src/physics/serverPhysics";
import { buildScene, checkScene, createPhysicsWorld, type PhysicsWorld, type SceneSpec, type Tumble } from "../src/physics/world";

const scene: SceneSpec = {
    bodies: [
        {
            id: "ball",
            shape: "sphere",
            radius: 0.35,
            position: [0, 0.35, 0],
            mass: 0.45,
            fast: true,
            bounce: 0.6,
        },
        {
            shape: "box",
            motion: "static",
            position: [0, -0.5, 0],
            size: [16, 1, 10],
        },
    ],
};
for (const side of [-1, 1]) {
    scene.bodies.push(
        {
            shape: "box",
            motion: "static",
            position: [8 * side, 2, 0],
            size: [0.2, 4, 10],
        },
        {
            shape: "box",
            motion: "static",
            position: [0, 2, 5 * side],
            size: [16, 4, 0.2],
        }
    );
    for (const lane of [0, -2, 2]) {
        scene.bodies.push({
            shape: "capsule",
            motion: "kinematic",
            radius: 0.35,
            height: 1.8,
            position: [side * 2.68, 0.9, lane],
        });
    }
}
assert.deepStrictEqual(checkScene(scene), []);

function drill(engine: Tumble, hz: number) {
    const world = createPhysicsWorld(engine, { step: 1 / hz });
    buildScene(world, scene);
    const players = world.moving().filter((h) => h !== 0);
    const hits = new Set<number>();
    world.onContact(({ a, b }) => {
        const other = a === 0 ? b : b === 0 ? a : -1;
        if (players.includes(other)) hits.add(other);
    });

    function tick() {
        // One face-off every two seconds. Approach at 4 m/s then retreat.
        const time = (world.tick % (2 * hz)) / hz;
        if (time === 0 && world.tick) {
            world.teleport(0, [0, 0.35, 0], [0, 0, 0, 1]);
            world.setVelocity(0, [0, 0, 0]);
            world.setSpin(0, [0, 0, 0]);
        }
        const distance = 0.68 + 4 * Math.min(0.5, Math.abs(time + 1 / hz - 0.5));
        for (const h of players) {
            const [x, y, z] = scene.bodies[h].position;
            world.moveTo(h, [Math.sign(x) * distance, y, z]);
        }
        if (time === 0.75) world.push(0, [2, 1.5, 6]);
        hits.clear();
        world.step();
        return hits.size;
    }
    return { world, tick };
}

function bytes(world: PhysicsWorld) {
    const state = world.snapshot(world.moving()).state;
    assert(state.every(Number.isFinite));
    return Buffer.from(state.buffer, state.byteOffset, state.byteLength);
}

// Check full replay separately from measurement. Also try resuming in a new
// world from the first contested tick with only the wire state available.
function verify(engine: Tumble, hz: number) {
    const a = drill(engine, hz);
    const b = drill(engine, hz);
    const resumed = drill(engine, hz);
    let clashTick = 0;
    let peakBallErrorM = 0;
    let firstMismatch: number | null = null;
    try {
        while (a.world.tick < hz * 4) {
            const hits = a.tick();
            assert.strictEqual(b.tick(), hits);
            const state = bytes(a.world);
            assert(state.equals(bytes(b.world)), "fresh replay diverged");
            if (!clashTick && hits >= 2) {
                clashTick = a.world.tick;
                resumed.world.restore(a.world.snapshot(a.world.moving()));
            } else if (clashTick) {
                resumed.tick();
                if (firstMismatch === null && !state.equals(bytes(resumed.world))) firstMismatch = a.world.tick;
                const p = a.world.position(0);
                const q = resumed.world.position(0);
                peakBallErrorM = Math.max(peakBallErrorM, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
            }
        }
        assert(clashTick, "expected two simultaneous player-ball contacts");
        return {
            clashTick,
            firstMismatch,
            peakBallErrorM,
            replayTicks: a.world.tick,
            hash: a.world.hash(),
        };
    } finally {
        for (const d of [a, b, resumed]) d.world.dispose();
    }
}

function measure(engine: Tumble, hz: number) {
    const { world, tick } = drill(engine, hz);
    const count = hz * 120;
    const elapsed = new Float64Array(count);
    try {
        const start = process.cpuUsage();
        for (let i = 0; i < count; i++) {
            const before = performance.now();
            tick();
            if (world.tick % (hz / 20) === 0) world.snapshot(world.moving());
            elapsed[i] = (performance.now() - before) * 1000;
        }
        const { user, system } = process.cpuUsage(start);
        elapsed.sort();
        return {
            cpu: (user + system) / count,
            p95: elapsed[Math.ceil(count * 0.95) - 1],
            hash: world.hash(),
        };
    } finally {
        world.dispose();
    }
}

async function main() {
    const engine = await loadEngine();
    const rates = [60, 120];
    const runs = new Map<number, ReturnType<typeof measure>[]>();
    for (const hz of rates) {
        console.log({ hz, ...verify(engine, hz) });
        measure(engine, hz);
        runs.set(hz, []);
    }
    const trials = 9;
    const mid = Math.floor(trials / 2);
    for (let i = 0; i < trials; i++) {
        for (const hz of rates.reverse()) runs.get(hz).push(measure(engine, hz));
    }
    for (const [hz, samples] of runs) {
        assert(samples.every((s) => s.hash === samples[0].hash));
        const cpu = samples.map((s) => s.cpu).sort((a, b) => a - b);
        const wall = samples.map((s) => s.p95).sort((a, b) => a - b);
        console.log({
            hz,
            cpuUsPerTick: cpu,
            medianCpuMsPerSecond: (cpu[mid] * hz) / 1000,
            medianP95WallUs: wall[mid],
            hash: samples[0].hash,
        });
    }
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
