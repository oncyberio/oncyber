import type { MovementState } from "../../../multiplayer/protocol/movement";
import type { LobbyPose } from "./LobbyConnection";
import type { WorldLobbyTransport } from "./WorldLobbyTransport";
import { LobbyPeerTrack, MOTION_BYTES, writeMotion } from "./lobbyMeshMotion";

type Transport = Pick<WorldLobbyTransport, "onMessage" | "sessionId" | "send">;
type Options = {
    ice: () => Promise<RTCConfiguration | null>;
    limit: () => number;
    visible: (id: string) => boolean;
    serverRtt: () => number;
};
type Link = {
    id: string;
    start: number;
    initiator: boolean;
    pc?: RTCPeerConnection;
    channel?: RTCDataChannel;
    track: LobbyPeerTrack;
    preparing?: Promise<void>;
    cancel?: () => void;
    answered?: boolean;
    ping?: number;
    rtt?: number;
    measured?: number;
    received?: number;
    budget: number;
    since: number;
};
const now = () => performance.now();
const positiveId = (id: unknown): id is string =>
    typeof id === "string" && /^[1-9]\d{0,9}$/.test(id);
const appOnly = (sdp: unknown): sdp is string =>
    typeof sdp === "string" &&
    sdp.length <= 7168 &&
    sdp.split(/^m=/m).length === 2 &&
    /^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel\s*$/m.test(sdp);

// Only the gateway grants links. No peer-supplied actor IDs, routing,
// arbitrary events or remote clocks enter the world simulation.
export class LobbyMesh {
    private links = new Map<string, Link>();
    private avoid = new Map<string, number>();
    private frame = new DataView(new ArrayBuffer(MOTION_BYTES));
    private lastFrame = -Infinity;
    private idle = false;
    private timer: ReturnType<typeof setInterval>;
    private off: Array<() => void>;
    private limit = 0;
    private closed = false;
    private stats = {
        sent: 0,
        received: 0,
        rejected: 0,
        skipped: 0,
        failed: 0,
        sentBytes: 0,
        receivedBytes: 0,
    };

    constructor(private room: Transport, private options: Options) {
        this.off = [
            room.onMessage("lobby-mesh", (data) => this.select(data?.peers)),
            room.onMessage("lobby-mesh-signal", (data) => this.signal(data)),
        ];
        this.timer = setInterval(this.renew, 1000);
        this.renew();
    }

    private live(link: Link) {
        return this.links.get(link.id) === link;
    }
    remove(id: string) {
        const link = this.links.get(id);
        if (!link) return;
        this.links.delete(id);
        link.cancel?.();
        link.channel?.close();
        link.pc?.close();
    }
    private fail(link: Link) {
        if (!this.live(link)) return;
        this.stats.failed++;
        this.remove(link.id);
        if (this.avoid.size >= 7)
            this.avoid.delete(this.avoid.keys().next().value);
        this.avoid.set(link.id, now() + 12000);
    }
    private send(link: Link, data: ArrayBuffer) {
        const dc = link.channel;
        if (dc?.readyState !== "open") return;
        if (dc.bufferedAmount > 512) {
            this.stats.skipped++;
            return;
        }
        try {
            dc.send(data);
            this.stats.sentBytes += data.byteLength;
            this.stats.sent++;
        } catch {
            this.fail(link);
        }
    }
    private message(link: Link, data: unknown) {
        if (!this.live(link)) return;
        const t = now();
        if (t - link.since >= 1000) {
            link.budget = 55;
            link.since = t;
        }
        if (
            --link.budget < 0 ||
            !(data instanceof ArrayBuffer) ||
            (data.byteLength !== MOTION_BYTES && data.byteLength !== 5)
        ) {
            this.stats.rejected++;
            this.fail(link);
            return;
        }
        this.stats.receivedBytes += data.byteLength;
        if (data.byteLength === 5) {
            const v = new DataView(data);
            if (v.getUint8(0) === 1) {
                v.setUint8(0, 2);
                this.send(link, data);
            } else if (
                v.getUint8(0) === 2 &&
                link.ping !== undefined &&
                v.getUint32(1, true) === link.ping >>> 0
            ) {
                const rtt = t - link.ping;
                link.rtt =
                    link.rtt === undefined ? rtt : 0.7 * link.rtt + 0.3 * rtt;
                link.measured = t;
                link.ping = undefined;
            }
            return;
        }
        if (!link.track.push(data, t)) {
            this.stats.rejected++;
            return;
        }
        link.received = t;
        this.stats.received++;
    }
    private async prepare(link: Link) {
        const config = await this.options.ice();
        if (!this.live(link)) return;
        if (!config || !this.options.limit()) return this.fail(link);
        const pc = (link.pc = new RTCPeerConnection(config));
        pc.onconnectionstatechange = () => {
            if (
                pc.connectionState === "failed" ||
                pc.connectionState === "closed"
            )
                this.fail(link);
        };
        pc.ondatachannel = () => this.fail(link);
        const dc = (link.channel = pc.createDataChannel("motion-v1", {
            negotiated: true,
            id: 0,
            ordered: false,
            maxRetransmits: 0,
        }));
        dc.binaryType = "arraybuffer";
        dc.onmessage = (event) => this.message(link, event.data);
        dc.onclose = dc.onerror = () => this.fail(link);
        if (link.initiator) await this.describe(link, await pc.createOffer());
    }
    private async describe(link: Link, description: RTCSessionDescriptionInit) {
        if (!this.live(link)) return;
        const pc = link.pc;
        await pc.setLocalDescription(description);
        if (!this.live(link)) return;
        // One bounded description each way, including gathered candidates.
        if (pc.iceGatheringState !== "complete")
            await new Promise<void>((resolve) => {
                const done = () => {
                    clearTimeout(timeout);
                    pc.onicegatheringstatechange = null;
                    link.cancel = undefined;
                    resolve();
                };
                const timeout = setTimeout(done, 2600);
                link.cancel = done;
                pc.onicegatheringstatechange = () => {
                    if (pc.iceGatheringState === "complete") done();
                };
            });
        if (!this.live(link)) return;
        const local = pc.localDescription;
        if (!local || !appOnly(local.sdp) || !this.options.limit())
            return this.fail(link);
        this.room.send("lobby-mesh-signal", {
            to: link.id,
            description: { type: local.type, sdp: local.sdp },
        });
    }
    private async signal(data: any) {
        const link = this.links.get(data?.from);
        const d = data?.description;
        if (
            !link ||
            link.answered ||
            !appOnly(d?.sdp) ||
            d.type !== (link.initiator ? "answer" : "offer")
        )
            return;
        link.answered = true;
        try {
            await link.preparing;
            if (!this.live(link)) return;
            await link.pc.setRemoteDescription({ type: d.type, sdp: d.sdp });
            if (!link.initiator && this.live(link))
                await this.describe(link, await link.pc.createAnswer());
        } catch {
            this.fail(link);
        }
    }
    private select(peers: unknown) {
        if (
            !Array.isArray(peers) ||
            peers.length > 7 ||
            !peers.every(positiveId)
        )
            return;
        for (const id of this.links.keys())
            if (!peers.includes(id)) this.remove(id);
        for (const id of peers) {
            if (this.links.size >= this.limit) break;
            if (
                id === this.room.sessionId ||
                this.links.has(id) ||
                this.avoid.has(id) ||
                !this.options.visible(id)
            )
                continue;
            const start = now();
            const link: Link = {
                id,
                start,
                initiator: Number(this.room.sessionId) < Number(id),
                track: new LobbyPeerTrack(),
                budget: 55,
                since: start,
            };
            this.links.set(id, link);
            link.preparing = this.prepare(link).catch(() => this.fail(link));
        }
    }
    private healthy(link: Link, t: number) {
        return (
            link.channel?.readyState === "open" &&
            link.measured !== undefined &&
            t - link.measured < 3100 &&
            link.rtt <=
                Math.min(200, Math.max(85, this.options.serverRtt() * 1.4))
        );
    }
    read = (id: string, t: number) => {
        const link = this.links.get(id);
        return link && this.healthy(link, t) ? link.track.read(t) : undefined;
    };
    confirm(id: string, pose: LobbyPose) {
        this.links.get(id)?.track.confirm(pose, now());
    }
    publish(state: MovementState, yaw: number) {
        if (!this.links.size) return;
        const at = now();
        const idle =
            state.vx === 0 &&
            state.vy === 0 &&
            state.vz === 0 &&
            state.animation === -1;
        if (at - this.lastFrame < (idle && this.idle ? 190 : 45)) return;
        this.lastFrame = at;
        this.idle = idle;
        writeMotion(this.frame, at, state, yaw);
        for (const link of this.links.values())
            this.send(link, this.frame.buffer as ArrayBuffer);
    }
    renew = () => {
        if (this.closed) return;
        const prior = this.limit;
        this.limit = Math.min(7, Math.max(0, Math.floor(this.options.limit())));
        if (!this.limit && !prior) return;
        const time = now();
        const healthy: string[] = [];
        for (const [id, until] of this.avoid)
            if (time >= until) this.avoid.delete(id);
        let remaining = this.limit;
        for (const link of this.links.values()) {
            if (!this.options.visible(link.id) || remaining-- <= 0) {
                this.remove(link.id);
                continue;
            }
            if (this.read(link.id, time)) healthy.push(link.id);
            else if (
                time - link.start > 12000 &&
                (!this.healthy(link, time) ||
                    !link.received ||
                    time - link.received > 2500)
            ) {
                this.fail(link);
                continue;
            }
            if (link.channel?.readyState === "open") {
                const packet = new DataView(new ArrayBuffer(5));
                packet.setUint8(0, 1);
                packet.setUint32(1, time, true);
                link.ping = time;
                this.send(link, packet.buffer);
            }
        }
        this.room.send("lobby-mesh", {
            limit: this.limit,
            healthy,
            avoid: this.limit ? [...this.avoid.keys()] : [],
        });
    };
    diagnostics() {
        const time = now();
        return {
            ...this.stats,
            limit: this.limit,
            links: this.links.size,
            healthy: [...this.links.keys()].filter((id) => this.read(id, time))
                .length,
        };
    }
    close() {
        if (this.closed) return;
        this.closed = true;
        clearInterval(this.timer);
        this.off.forEach((fn) => fn());
        for (const id of this.links.keys()) this.remove(id);
        if (this.limit)
            this.room.send("lobby-mesh", { limit: 0, healthy: [], avoid: [] });
    }
}
