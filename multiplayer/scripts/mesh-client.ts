import { WorldLobbyTransport } from "../../frontend/features/lobby/WorldLobbyTransport";
import { LobbyMesh } from "../../frontend/features/lobby/LobbyMesh";
import { LobbyMotionStore } from "../../frontend/features/lobby/LobbyMotionStore";
import { LobbyInputPrediction } from "../../frontend/features/lobby/LobbyInputPrediction";
const api = window as any;
api.begin = async ({ id, token, turn }) => {
    const room = await WorldLobbyTransport.connect(
        {
            sessionId: id,
            token,
            region: "loopback",
            roomId: "test",
            lobbyProtocol: 2,
            wsUrl: "ws://" + location.host + "/lab",
        },
        {
            signal: new AbortController().signal,
            renewTicket: async () => {
                throw Error("unexpected admission");
            },
        }
    );
    const prediction = new LobbyInputPrediction(),
        motion = new LobbyMotionStore();
    const visible = new Set<string>();
    let mesh: LobbyMesh,
        poses = 0,
        used = 0,
        limit = 7;
    room.onMessage("lobby-roster", (m) => {
        for (const id of m.leave) {
            visible.delete(id);
            motion.remove(id);
            mesh?.remove(id);
        }
        for (const p of m.enter) {
            visible.add(p.sessionId);
            motion.upsert({ id: p.sessionId, name: p.username, isLocal: false, x: 0, y: 0, z: 0, rotation: 0 } as any);
        }
    });
    room.onMessage("lobby-ack", (m) => prediction.acknowledge(m));
    room.onMessage("lobby-snapshot-v2", (m) => {
        const accepted = motion.pushChunk(
            m.tick,
            m.serverTime,
            m.poses.map(([id, seq, x, y, z, rotation, animation, floor, vx, vy, vz]) => [String(id), seq, { x, y, z, rotation, animation, floor: !!floor, vx, vy, vz }])
        );
        for (const [id, pose] of accepted) mesh?.confirm(id, pose);
        poses += accepted.length;
    });
    room.onMessage("lobby-welcome", (m) => {
        if (m.mesh !== "motion-v1") throw Error("no mesh");
        prediction.reset({ x: m.position[0], z: m.position[2] });
        mesh = new LobbyMesh(room, { ice: async () => (turn ? { iceServers: [turn], iceTransportPolicy: "relay" } : { iceServers: [] }), visible: (id) => visible.has(id), limit: () => limit, serverRtt: () => 0 });
        motion.preview = (id, at) => {
            const preview = mesh.read(id, at);
            if (preview) used++;
            return preview;
        };
        let last = performance.now(),
            sent = last;
        setInterval(() => {
            const at = performance.now();
            const yaw = at / 2000;
            prediction.advance((at - last) / 1000, { forward: -1, strafe: 0, yaw, running: false, jump: false, animation: -1 });
            last = at;
            mesh.publish(prediction.state, yaw);
            if (at - sent >= 33 && prediction.packet().length) {
                room.send("lobby-input", prediction.packet());
                sent = at;
            }
            motion.sample(at);
        }, 1000 / 60);
    });
    api.suspend = () => {
        limit = 0;
        mesh.renew();
    };
    api.statusReport = () => ({ ...mesh?.diagnostics(), poses, used });
    room.send("lobby-ready", { motion: "velocity-v1", movement: "input-v1" });
};
