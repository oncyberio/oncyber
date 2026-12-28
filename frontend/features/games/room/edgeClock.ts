/**
 * The time from the edge clock nearest this player
 * (multiplayer/edge-clock). The party room is one clock in one place. The
 * way to it and on to the other player is about as long as the direct way,
 * so it can seldom prove a route uneven. Clocks near every player can,
 * as far as they agree with each other. `WITHIN` is that trust: it is an
 * assumption about the network they run on, not something measured here.
 *
 * Only a number goes there and only a time comes back.
 */
export const WITHIN = 5;
/** Date.now() there is cut to a whole ms: the middle is half of one on. */
const HALF = 0.5;

type Answer = { id: number; at: number; clock: string; within: number };

export class EdgeClock {
    private socket: WebSocket | null = null;
    private retryAt = 0;
    private closed = false;
    private tell: (answer: Answer) => void = () => {};

    constructor(private url: string, private now = () => Date.now()) {}

    /** False while it cannot answer: ask the room instead. */
    ask(id: number, tell: (answer: Answer) => void): boolean {
        if (this.closed) return false;
        this.tell = tell;
        if (!this.socket) this.open();
        if (this.socket?.readyState !== 1) return false;
        this.socket.send(String(id));
        return true;
    }

    close() {
        this.closed = true;
        this.socket?.close();
        this.socket = null;
    }

    private open() {
        if (this.now() < this.retryAt) return;
        this.retryAt = this.now() + 30_000;
        let socket: WebSocket;
        try {
            socket = new WebSocket(this.url);
        } catch {
            return;
        }
        this.socket = socket;
        socket.onmessage = ({ data }) => {
            if (this.socket !== socket || typeof data !== "string") return;
            const [id, at] = data.split(" ").map(Number);
            if (Number.isSafeInteger(id) && Number.isSafeInteger(at))
                this.tell({
                    id,
                    at: at + HALF,
                    clock: "edge",
                    within: WITHIN + HALF,
                });
        };
        socket.onclose = socket.onerror = () => {
            if (this.socket === socket) this.socket = null;
        };
    }
}

export function edgeClock(url: string | undefined): EdgeClock | undefined {
    if (typeof WebSocket === "undefined" || !url) return;
    return /^wss:\/\/|^ws:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)
        ? new EdgeClock(url)
        : undefined;
}
