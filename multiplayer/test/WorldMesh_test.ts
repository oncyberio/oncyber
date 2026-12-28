import assert from "assert";
import { decodeSnapshot } from "../protocol/lobby-v2";
import { encodeInputs } from "../protocol/movement";
import { WorldGateway } from "../src/world/gateway";
import { createSharedWorld } from "../src/world/shared";

const ready = { movement: "input-v1", motion: "velocity-v1" };
const clock = Date.now;
let now: number;

async function create(count: number, legacy = 0) {
    const shared = createSharedWorld(count);
    const events = new Map<number, { type: string; data: any }[]>();
    const received = new Map<number, number[]>();
    const owners = new Map<number, WorldGateway>();
    const post = (message: any) => {
        if (message.type === "relay") for (const to of message.to) owners.get(to)!.deliver(message.from, to, message.event, message.data);
        if (message.type === "left") for (const gateway of gateways) gateway.remove(message.id);
    };
    const gateways = [0, 1].map((owner) => new WorldGateway({ owner, shared, epoch: 1, roomId: "mesh", region: "local", post }));
    const send = (id: number, type: string, data: any) => owners.get(id)!.receiveControl(String(id), type, data);
    const session = (id: number) => owners.get(id)!.sessions.get(String(id))!;
    const place = (id: number, x: number, z = 0) => {
        const c = session(id);
        Object.assign(c.pose, { x, y: 0, z, revision: c.pose.revision + 1 });
        Object.assign(c.input?.state ?? {}, { x, y: 0, z });
        owners.get(id)!.shared.write(c.pose);
    };
    const join = async (id: number, slot = id - 1) => {
        const owner = slot % 2,
            gateway = gateways[owner],
            token = String(id);
        owners.set(id, gateway);
        events.set(id, []);
        received.set(id, []);
        gateway.reserve({ id, slot, owner, token, expires: Date.now() + 1000, profile: { sessionId: token, userId: "", username: "test", avatar: "", VRM: "", scale: 1 } });
        assert.equal(
            await gateway.accept(token, {
                sendControl(type, data) {
                    events.get(id)!.push({ type, data });
                    return true;
                },
                sendDatagram(bytes) {
                    for (const pose of decodeSnapshot(bytes)!.poses) received.get(id)!.push(pose[0]);
                    return true;
                },
                bufferedAmount: () => 0,
                close: () => assert.fail("unexpected close"),
            }),
            token
        );
        for (const other of gateways) other.member(gateway.members.get(id)!);
        send(id, "lobby-ready", id === legacy ? {} : ready);
        place(id, 0, id / 10);
    };
    for (let id = 1; id <= count; id++) await join(id);
    let sequence = 0;
    const step = (ticks = 1, move = false, jump = false) => {
        for (let n = 0; n < ticks; n++) {
            now += 50;
            if (move) {
                const commands = Array.from({ length: 3 }, () => ({ sequence: ++sequence, strafe: 1, forward: 0, yaw: 0, running: false, jump, animation: -1 }));
                owners.get(2)!.receiveDatagram("2", encodeInputs(commands));
            }
            for (const g of gateways) g.step();
        }
    };
    const mesh = (id: number, limit = 7, healthy: string[] = [], avoid: string[] = []) => send(id, "lobby-mesh", { limit, healthy, avoid });
    const messages = (id: number, type: string) =>
        events
            .get(id)!
            .filter((e) => e.type === type)
            .map((e) => e.data);
    const peers = (id: number): string[] => messages(id, "lobby-mesh").pop()?.peers ?? [];
    const countMoves = (ticks: number, jump = false) => {
        const packets = received.get(1)!;
        packets.length = 0;
        step(ticks, true, jump);
        return packets.filter((id) => id === 2).length;
    };
    return { gateways, owners, session, send, step, mesh, peers, messages, countMoves, place, join };
}

describe("lobby social mesh", () => {
    const previous = process.env.LOBBY_MESH;
    beforeEach(() => {
        now = 0x7fffffff - 1000;
        Date.now = () => now;
        process.env.LOBBY_MESH = "1";
    });
    afterEach(() => {
        Date.now = clock;
        if (previous === undefined) delete process.env.LOBBY_MESH;
        else process.env.LOBBY_MESH = previous;
    });

    it("retains 20 Hz authoritative motion when disabled, regardless of client claims", async () => {
        delete process.env.LOBBY_MESH;
        const f = await create(2);
        f.mesh(1, 7, ["2"]);
        f.mesh(2, 7, ["1"]);
        f.step(12);
        f.step(1, true);
        assert.equal(f.countMoves(20), 20);
        assert.equal(f.session(2).pose.sequence, 63);
        assert.deepStrictEqual(f.messages(1, "lobby-mesh"), []);
    });
    it("requires capability, mutual consent and a visible roster", async () => {
        const f = await create(4, 4);
        assert.equal(f.messages(1, "lobby-welcome")[0].mesh, "motion-v1");
        assert.equal(f.messages(4, "lobby-welcome")[0].mesh, undefined);
        for (const id of [1, 4]) f.mesh(id);
        for (const limit of [-1, 1.1, 8, Infinity]) f.mesh(2, limit);
        for (const ids of [["01"], ["2", "2"], ["1", "2", "3", "4", "5", "6", "7", "8"]]) f.mesh(2, 7, ids);
        f.send(2, "lobby-mesh", { limit: 2, healthy: [1], avoid: [] });
        f.place(3, 35);
        f.mesh(3);
        f.step(12);
        for (const id of [1, 2, 3, 4]) assert.deepStrictEqual(f.peers(id), []);
        f.mesh(2);
        f.step(12);
        assert.deepStrictEqual(f.peers(1), ["2"]);
        assert.deepStrictEqual(f.peers(2), ["1"]);
        assert.deepStrictEqual(f.peers(4), []);
        assert.deepStrictEqual(f.session(1).voice, []);
    });

    it("forms the complete eight-person mesh across two workers and bounds a crowd", async () => {
        for (const count of [8, 100]) {
            const f = await create(count);
            for (let id = 1; id <= count; id++) {
                f.place(id, 0);
                f.mesh(id);
            }
            f.step(16);
            for (let id = 1; id <= count; id++) {
                const peers = f.peers(id);
                assert(!peers.includes(String(id)));
                assert.strictEqual(new Set(peers).size, peers.length);
                assert(peers.length <= 7);
                assert(peers.length >= 3);
                if (count === 8) assert.equal(peers.length, 7);
                for (const peer of peers) assert(f.peers(Number(peer)).includes(String(id)));
            }
            f.mesh(1, 1);
            f.step(8);
            assert.equal(f.peers(1).length, 1);
            assert.equal(f.session(1).visible.length, count - 1);
        }
    });

    it("retains a near peer through small crossings, switches for priority pins and avoids failed links", async () => {
        const f = await create(3);
        f.place(1, 0);
        f.place(2, 3);
        f.place(3, 4);
        f.mesh(1, 1);
        f.mesh(2);
        f.mesh(3);
        f.step(12);
        assert.deepStrictEqual(f.peers(1), ["2"]);
        f.place(3, 2);
        f.step(8);
        assert.deepStrictEqual(f.peers(1), ["2"]);
        assert.equal(f.messages(1, "lobby-mesh").length, 1);
        f.send(1, "lobby-interest", { peers: ["3"] });
        f.step(8);
        assert.deepStrictEqual(f.peers(1), ["3"]);
        f.mesh(1, 1, [], ["3"]);
        f.step(8);
        assert.deepStrictEqual(f.peers(1), ["2"]);
        f.place(2, 26);
        f.step(8);
        assert.deepStrictEqual(f.peers(1), ["2"]);
        f.place(2, 29);
        f.step(8);
        assert.deepStrictEqual(f.peers(1), []);
        f.place(2, 26);
        f.step(8);
        assert.deepStrictEqual(f.peers(1), []);
    });

    it("favors a co-moving neighbor over a transient runner without overriding an explicit pin", async () => {
        const f = await create(10);
        for (let id = 1; id <= 10; id++) {
            f.place(id, id - 1);
            const c = f.session(id);
            c.pose.vx = id === 2 ? -4 : 4;
            f.owners.get(id)!.shared.write(c.pose);
            f.mesh(id, id === 1 ? 1 : 7);
        }
        f.step(12);
        assert.deepStrictEqual(f.peers(1), ["3"]);
        f.send(1, "lobby-interest", { peers: ["2"] });
        f.send(2, "lobby-interest", { peers: ["1"] });
        f.step(8);
        assert.deepStrictEqual(f.peers(1), ["2"]);
    });

    it("keeps server simulation at 60 Hz, sends 5 Hz anchors only with mutual health and restores 20 Hz", async () => {
        const f = await create(2);
        f.mesh(1);
        f.mesh(2);
        f.step(12);
        f.mesh(1, 7, ["2"]);
        f.step(1, true);
        assert.equal(f.countMoves(20), 20, "one-sided claim");
        f.mesh(1, 7, ["2"]);
        f.mesh(2, 7, ["1"]);
        assert.equal(f.countMoves(20), 5, "steady confirmed motion");
        assert.equal(f.session(2).pose.sequence, 123);
        f.mesh(2);
        assert.equal(f.countMoves(20), 20, "bad link");
        f.mesh(1, 7, ["2"]);
        f.mesh(2, 7, ["1"]);
        assert.equal(f.countMoves(20), 5);
        f.mesh(1, 0);
        assert.equal(f.countMoves(20), 20, "opted out");
        assert.deepStrictEqual(f.peers(2), []);
    });

    it("sends urgent motion immediately, then falls back on stale leases across clock wrap", async () => {
        const f = await create(2);
        f.mesh(1);
        f.mesh(2);
        f.step(12, true);
        f.mesh(1, 7, ["2"]);
        f.mesh(2, 7, ["1"]);
        assert.equal(f.countMoves(4), 1);
        // Owner 0 advances before owner 1. The jump arrives on tick 18,
        // between the normal anchor ticks 16 and 20.
        assert.equal(f.countMoves(2, true), 1);
        f.step(79, true);
        assert.deepStrictEqual(f.peers(1), []);
        assert.deepStrictEqual(f.peers(2), []);
        assert.equal(f.countMoves(20), 20);
    });

    it("expires links on group transitions, opt-out and slot reuse", async () => {
        const f = await create(2);
        f.mesh(1);
        f.mesh(2);
        f.step(12);
        assert.deepStrictEqual(f.peers(1), ["2"]);
        const g = f.owners.get(2)!;
        const pose = { x: 0, y: 0, z: 0, rotation: 0 };
        g.placeGroup("2", "trip", pose, ["1"], true);
        f.mesh(2);
        f.step(12);
        assert.deepStrictEqual(f.peers(1), []);
        g.placeGroup("2", "trip", pose, [], false);
        f.mesh(2);
        f.step(12);
        assert.deepStrictEqual(f.peers(1), ["2"]);
        g.groupPresence("2", true);
        f.mesh(2);
        f.step(12);
        assert.deepStrictEqual(f.peers(1), []);
        g.groupPresence("2", false);
        f.mesh(2);
        f.step(12);
        assert.deepStrictEqual(f.peers(1), ["2"]);
        g.disconnect("2");
        await f.join(5, 1);
        f.step(12);
        assert.deepStrictEqual(f.peers(1), []);
        assert.deepStrictEqual(f.peers(5), []);
        f.mesh(1);
        f.mesh(5);
        f.step(12);
        assert.deepStrictEqual(f.peers(1), ["5"]);
        g.shared.reclaimAfterWriterExit(1);
        f.gateways[0].step();
        f.gateways[0].step();
        f.gateways[0].step();
        f.gateways[0].step();
        assert.deepStrictEqual(f.peers(1), []);
    });

    it("scopes bounded data-only signaling to the authenticated pair and handles an early offer", async () => {
        const f = await create(3);
        const event = "lobby-mesh-signal";
        const sdp = "v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n";
        const offer = { type: "offer", sdp };
        const answer = { type: "answer", sdp };
        const send = (from: number, to: string, description: unknown) => f.send(from, event, { to, from: "3", description });
        f.step(8);
        // 2 picks 1 before 1 can see it. The offer can arrive before the
        // next periodic roster update on worker 1.
        f.mesh(1);
        f.mesh(2);
        f.mesh(1);
        assert.deepStrictEqual(f.peers(1), ["2"]);
        assert.deepStrictEqual(f.peers(2), []);
        send(1, "3", offer);
        send(3, "2", offer);
        send(1, "1", offer);
        send(1, "02", offer);
        send(1, "2", answer);
        send(2, "1", offer);
        for (const bad of ["", sdp + "m=audio 9 RTP/SAVP 0\r\n", sdp.repeat(2), sdp + "a=" + "x".repeat(7200)]) send(1, "2", { type: "offer", sdp: bad });
        assert.equal(f.messages(1, event).length + f.messages(2, event).length + f.messages(3, event).length, 0);
        send(1, "2", { ...offer, extra: true });
        assert.deepStrictEqual(f.peers(2), ["1"]);
        send(1, "2", offer);
        send(2, "1", answer);
        assert.deepStrictEqual(f.messages(2, event), [{ from: "1", description: offer }]);
        assert.deepStrictEqual(f.messages(1, event), [{ from: "2", description: answer }]);
        f.mesh(1, 0);
        f.owners.get(2)!.deliver(1, 2, event, { from: "1", description: offer });
        assert.equal(f.messages(2, event).length, 1);
    });
});
