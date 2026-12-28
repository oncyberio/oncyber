// From multiplayer: node -r ts-node/register/transpile-only scripts/mesh-crowd.ts
// No sockets. Real gateway scheduling, authority, interest, codec and leases.
// Peers report success synthetically. See mesh-browser.cjs for real RTC.
import assert from "assert";
import { performance } from "perf_hooks";
import { WorldGateway } from "../src/world/gateway";
import { createSharedWorld, blankPose } from "../src/world/shared";
import { MeshRows, MeshParticipant } from "../src/world/mesh";
import { InterestIndex } from "../src/world/interest";
import { encodeInputs } from "../protocol/movement";

const clock = Date.now;
let time = 1700000000000;
const ready = { movement: "input-v1", motion: "velocity-v1" };
const round = (n: number) => Math.round(n * 1000) / 1000;
const distribution = (values: number[]) => {
    const ordered = [...values].sort((a, b) => a - b);
    const pick = (p: number) => round(ordered[Math.ceil(p * ordered.length) - 1]);
    return { mean: round(ordered.reduce((a, b) => a + b, 0) / values.length), p50: pick(0.5), p95: pick(0.95), p99: pick(0.99), max: pick(1) };
};
function grid(i: number, n: number) {
    const width = Math.ceil(Math.sqrt(n)),
        space = Math.min(2.5, 300 / width);
    return { x: ((i % width) - width / 2) * space, z: (Math.floor(i / width) - width / 2) * space };
}
async function trial(n: number, limit: number, drift = false) {
    process.env.LOBBY_MESH = limit ? "1" : "0";
    const shared = createSharedWorld(n);
    const gateways = [0, 1].map((owner) => new WorldGateway({ owner, shared, roomId: "bench", region: "local", epoch: 1, post: () => {} }));
    const ids = Array.from({ length: n }, (_, i) => String(i + 1));
    let payload = 0,
        controls = 0,
        renewals = 0,
        changed = 0;
    const peers = ids.map(() => [] as string[]);
    const owner = (i: number) => gateways[i % 2];
    for (const [i, id] of ids.entries()) {
        const g = owner(i);
        g.reserve({ id: i + 1, slot: i, owner: i % 2, token: id, expires: time + 5000, profile: { sessionId: id, userId: "", username: id, avatar: "", VRM: "", scale: 1 } });
        assert.equal(
            await g.accept(id, {
                sendControl(type, data) {
                    controls += Buffer.byteLength(JSON.stringify({ type, data }));
                    if (type === "lobby-mesh") {
                        const next: string[] = data.peers;
                        assert(next.length <= limit && !next.includes(id));
                        changed += next.filter((other) => !peers[i].includes(other)).length;
                        peers[i] = next;
                    }
                    return true;
                },
                sendDatagram(bytes) {
                    payload += bytes.byteLength;
                    return true;
                },
                bufferedAmount: () => 0,
                close: () => assert.fail("unexpected close"),
            }),
            id
        );
        for (const other of gateways) other.member(g.members.get(i + 1)!);
        g.receiveControl(id, "lobby-ready", ready);
        const c = g.sessions.get(id)!;
        const place = grid(i, n);
        Object.assign(c.pose, place);
        Object.assign(c.input!.state, place);
        g.shared.write(c.pose);
    }
    const cpu: number[] = [],
        degrees: number[] = [];
    const seconds = 5;
    for (let tick = 0; tick < 60 + seconds * 20; tick++) {
        time += 50;
        if (tick === 60) payload = controls = renewals = changed = 0;
        const start = performance.now();
        for (const [i, id] of ids.entries()) {
            if (limit && tick % 20 === i % 20) {
                const data = { limit, healthy: peers[i], avoid: [] };
                renewals += Buffer.byteLength(JSON.stringify({ type: "lobby-mesh", data }));
                owner(i).receiveControl(id, "lobby-mesh", data);
            }
            const yaw = drift ? i * 2.4 + tick * 0.042 : 0;
            const commands = Array.from({ length: 3 }, (_, j) => ({ sequence: tick * 3 + j + 1, forward: -1, strafe: 0, yaw, running: true, jump: false, animation: -1 }));
            owner(i).receiveDatagram(id, encodeInputs(commands));
        }
        for (const g of gateways) g.step();
        if (tick >= 60) {
            cpu.push(performance.now() - start);
            for (const p of peers) degrees.push(p.length);
        }
    }
    const area = ids.map((id, i) => owner(i).sessions.get(id)!.visible.length);
    const poses = ids.map((id, i) => owner(i).sessions.get(id)!.pose);
    assert(poses.every((p) => p.sequence === 480));
    if (limit === 7 && n <= 8 && !drift) assert(degrees.every((d) => d === n - 1));
    const rate = (bytes: number) => round(bytes / seconds / n);
    const summary = { n, limit, drift, links: distribution(degrees), aoi: distribution(area), newPicksPerSecond: rate(changed), serverSnapshotBps: rate(payload), serverControlBps: rate(controls), leasesBps: rate(renewals), stepMs: distribution(cpu) };
    return { summary, poses };
}

// Topology-only pass at the service default capacity. No 10,000 sockets.
function capacity(n: number) {
    const index = new InterestIndex(),
        rows = new MeshRows(MeshRows.allocate(n));
    const poses = Array.from({ length: n }, (_, slot) => ({ ...blankPose(slot), slot, id: slot + 1, ...grid(slot, n) }));
    const actors = new Map(poses.map((p) => [p.id, p]));
    index.rebuild(poses);
    const start = performance.now();
    const participants = poses.map((p) => {
        const visible = index.select(p, [], actors, [], n > 4096 ? 64 : 128);
        const roster = new Map(visible.map((id) => [id, 1]));
        const participant = new MeshParticipant(rows, { id: p.id, slot: p.slot, pose: p, visible, roster, pins: [] }, actors);
        participant.renew({ limit: 7, healthy: [], avoid: [] }, time);
        return participant;
    });
    for (const p of participants) p.select(time);
    const links = participants.map((p) => p.changed(time)?.peers ?? []);
    for (const [i, ids] of links.entries()) {
        assert(ids.length <= 7);
        for (const id of ids) assert(links[Number(id) - 1].includes(String(i + 1)));
    }
    return { n, links: distribution(links.map((l) => l.length)), isolated: links.filter((l) => !l.length).length, initialPassMs: round(performance.now() - start) };
}
async function run() {
    Date.now = () => time;
    for (const n of [2, 4, 8, 16, 32, 64, 100, 128, 256]) {
        for (const drift of [false, true]) {
            const base = await trial(n, 0, drift);
            for (const limit of [3, 7]) {
                const result = await trial(n, limit, drift);
                assert.deepStrictEqual(result.poses, base.poses);
                console.log(JSON.stringify({ base: base.summary, mesh: result.summary }));
            }
        }
    }
    console.log(JSON.stringify({ topology: capacity(10000) }));
}
run()
    .finally(() => {
        Date.now = clock;
    })
    .catch((err) => {
        console.error(err);
        process.exitCode = 1;
    });
