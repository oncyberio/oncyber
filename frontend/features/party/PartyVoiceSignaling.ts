import type { Room } from "colyseus.js";
import type {
    SignalingHandlers,
    SignalingTransport,
    SignalPayload,
} from "@utils/voiceChat/ColyseusSignaling";

/** The group server authorizes both ends. Never offer a track on the
 * public lobby's proximity channel, even while changing worlds. */
export class PartyVoiceSignaling implements SignalingTransport {
    private peers = new Set<string>();
    private handlers?: SignalingHandlers;
    private unbind?: () => void;
    private closed = false;
    constructor(private room: Room, readonly groupId: string) {}
    get selfId() {
        return this.room.sessionId;
    }
    initialPeers() {
        return Array.from(this.peers);
    }
    replace(ids: string[]) {
        if (this.closed) return;
        const previous = this.peers;
        this.peers = new Set(
            ids.filter((id) => id !== this.selfId).slice(0, 7)
        );
        for (const id of previous)
            if (!this.peers.has(id)) this.handlers?.onPeerLeave(id);
        for (const id of this.peers)
            if (!previous.has(id) && this.handlers) {
                this.handlers.onPeerJoin(id);
                this.send(id, { kind: "ready" });
            }
    }
    start(handlers: SignalingHandlers) {
        if (this.closed || this.handlers) return;
        this.handlers = handlers;
        this.unbind = this.room.onMessage("party-rtc", (event: any) => {
            if (
                this.closed ||
                event?.groupId !== this.groupId ||
                !this.peers.has(event?.from)
            )
                return;
            const { from, payload } = event;
            if (payload?.kind === "ready") handlers.onPeerJoin(from);
            else if (["offer", "answer", "candidate"].includes(payload?.kind))
                handlers.onSignal(from, payload);
        });
        for (const id of this.peers) this.send(id, { kind: "ready" });
    }
    send(to: string, payload: SignalPayload | { kind: "ready" }) {
        if (this.closed || !this.peers.has(to)) return;
        try {
            this.room.send("party-rtc", { groupId: this.groupId, to, payload });
        } catch {
            /* Socket teardown also releases the call. */
        }
    }
    dispose() {
        if (this.closed) return;
        this.closed = true;
        this.peers.clear();
        this.handlers = undefined;
        this.unbind?.();
    }
}
