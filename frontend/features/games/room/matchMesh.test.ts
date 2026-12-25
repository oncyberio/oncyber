/** @jest-environment node */
import { MatchBridge } from "./gameMatch";
import { TablesBridge } from "./gameTables";
import { MatchMesh } from "./matchMesh";
import { decodePacket, encodePacket } from "./matchWire";

// Signature checks have their own suite. Exercise the real peer, both
// negotiated channels and their control messages with a synchronous echo.
jest.mock("./matchSignal", () => ({
    verifySignal: async ({ claim }) => JSON.parse(claim),
}));

if (!globalThis.crypto)
    Object.defineProperty(globalThis, "crypto", {
        value: require("crypto").webcrypto,
    });

class Channel {
    readyState = "open";
    bufferedAmount = 0;
    onmessage: (message: { data: unknown }) => void;
    onopen?: () => void;
    receive(data: unknown) {
        this.onmessage({ data });
    }
    send = jest.fn((data: string | ArrayBuffer) => {
        if (typeof data === "string" && data.startsWith("p"))
            this.receive("r" + data.slice(1));
    });
}

class Connection {
    state = new Channel();
    events = new Channel();
    connectionState = "connected";
    iceGatheringState = "complete";
    localDescription = { sdp: "offer" };
    close = jest.fn();
    createOffer = async () => this.localDescription;
    setLocalDescription = async () => {};
    createDataChannel(name: "state" | "events") {
        return this[name];
    }
}

const createConnection = jest.fn(() => new Connection());
const player = (id: string) => ({
    id,
    session: id,
    state: "here",
    seat: "player",
});
const self = player("a");
const other = player("b");
const state = { data: [1, 0, 42] };
const event = (n: number) => ({ data: [n, 1, "hit"] });
const ice = async () => ({});

beforeEach(() => {
    jest.useFakeTimers();
    createConnection.mockClear();
    Object.assign(globalThis, { RTCPeerConnection: createConnection });
});
afterEach(() => {
    jest.useRealTimers();
    Reflect.deleteProperty(globalThis, "RTCPeerConnection");
});

function fakeRoom() {
    const handlers = new Map<string, (data: any) => unknown>();
    const send = jest.fn<void, [string, any]>();
    return {
        id: "room",
        sessionId: self.session,
        send,
        onMessage: (kind: string, fn: (data: any) => unknown) =>
            handlers.set(kind, fn),
        emit: (kind: string, data: unknown) => handlers.get(kind)!(data),
        async connect(signal = "game-match-rtc") {
            const [, { nonce }] = send.mock.calls.find(
                ([kind, data]) => kind === signal && data.kind === "hello"
            )!;
            const claim = JSON.stringify({
                seat: other.id,
                kind: "ready",
                nonce,
            });
            await handlers.get(signal)!({ claim });
            const pc: Connection = createConnection.mock.results.at(-1)!.value;
            pc.events.onopen?.();
            jest.advanceTimersByTime(200);
            return pc;
        },
        relayed: () =>
            send.mock.calls.filter(([kind]) => kind === "game-match"),
    };
}

function party() {
    const room = fakeRoom();
    const post = jest.fn();
    const match = new MatchBridge(post, Date.now, ice);
    match.attach(room);
    const roster = (members = [self, other]) =>
        room.emit("game-roster", {
            self: self.id,
            host: self.id,
            members,
            rtc: 1,
        });
    roster();
    return { room, post, match, roster };
}

it("waits for the latest relay receipt before switching events to direct", async () => {
    const { room, match } = party();
    match.send(event(1));
    const { state: samples, events } = await room.connect();
    match.send(state);
    expect(decodePacket(samples.send.mock.calls.at(-1)![0])).toEqual(
        state.data
    );
    match.send(event(2));
    events.receive("b1");
    match.send(event(3));
    expect(events.send).not.toHaveBeenCalled();
    events.receive("b3");
    match.send(event(4));
    expect(decodePacket(events.send.mock.calls[0][0])).toEqual(event(4).data);
    events.receive("a4");
    jest.advanceTimersByTime(1200);
    expect(room.relayed()).toEqual(
        [1, 2, 3].map((n) => ["game-match", event(n)])
    );
});

it("repeats early relay receipts and delivers replays only once in either order", async () => {
    const { room, post } = party();
    room.emit("game-match", ["b", event(1).data]);
    const { events } = await room.connect();
    expect(events.send).toHaveBeenCalledWith("b1");
    events.receive(encodePacket(event(1).data));
    events.receive(encodePacket(event(2).data));
    expect(events.send).toHaveBeenCalledWith("a2");
    room.emit("game-match", ["b", event(2).data]);
    expect(events.send).toHaveBeenCalledWith("b2");
    expect(post.mock.calls.filter(([kind]) => kind === "match")).toEqual(
        [1, 2].map((n) => ["match", { from: "b", ...event(n) }])
    );
});

it("replays a timed out event once and flushes earlier events before congestion fallback", async () => {
    const { room, match } = party();
    const { events } = await room.connect();
    match.send(event(1));
    expect(room.relayed()).toEqual([]);
    jest.advanceTimersByTime(2200);
    expect(room.relayed()).toEqual([
        ["game-match", { ...event(1), sessions: ["b"] }],
    ]);
    events.receive("b1");
    match.send(event(2));
    expect(events.send).toHaveBeenCalledTimes(2);
    events.bufferedAmount = 65536;
    match.send(event(3));
    expect(room.relayed()).toEqual([
        ["game-match", { ...event(1), sessions: ["b"] }],
        ["game-match", { ...event(2), sessions: ["b"] }],
        ["game-match", event(3)],
    ]);
});

it("keeps broadcasts on the room for spectators and directs private state", async () => {
    const { room, match, roster } = party();
    const pc = await room.connect();
    roster([self, other, { ...player("c"), seat: "spectator" }]);
    match.send(state);
    match.send({ ...state, to: "b" });
    expect(room.relayed()).toEqual([["game-match", state]]);
    expect(pc.state.send).toHaveBeenCalledWith(encodePacket(state.data));
    match.attach(null, true);
    expect(pc.close).toHaveBeenCalled();
    expect(match.send(state)).toBe(false);
});

it("drops the old connection and its event history when a seat changes session", async () => {
    const { room, match, post, roster } = party();
    const pc = await room.connect();
    pc.events.receive(encodePacket(event(1).data));
    roster([self, { ...other, session: "return" }]);
    expect(pc.close).toHaveBeenCalled();
    pc.events.receive(encodePacket(event(2).data));
    room.emit("game-match", ["b", event(1).data]);
    expect(post.mock.calls.filter(([kind]) => kind === "match")).toEqual([
        ["match", { from: "b", ...event(1) }],
        ["match", { from: "b", ...event(1) }],
    ]);
    match.send(state);
    expect(room.relayed()).toEqual([["game-match", state]]);
});

it("lets a healthy mesh continue for 20 seconds without extending grace on retries", async () => {
    const { room, match, post } = party();
    const pc = await room.connect();
    match.attach(null, true);
    jest.advanceTimersByTime(10000);
    match.attach(null, true);
    jest.advanceTimersByTime(9999);
    expect(match.send(state)).toBe(true);
    expect(room.relayed()).toEqual([]);
    jest.advanceTimersByTime(1);
    expect(pc.close).toHaveBeenCalled();
    expect(match.send(state)).toBe(false);
    expect(post).toHaveBeenLastCalledWith("roster", {
        roster: expect.objectContaining({ online: false }),
    });
});

it("ends grace when a link fails", async () => {
    const { room, match } = party();
    const pc = await room.connect();
    match.attach(null, true);
    pc.connectionState = "failed";
    jest.advanceTimersByTime(200);
    expect(pc.close).toHaveBeenCalled();
    expect(match.send(state)).toBe(false);
});

it("keeps table events on the room while connected", async () => {
    const room = fakeRoom();
    const mesh = new MatchMesh(false, ice, jest.fn(), jest.fn());
    mesh.attach(room);
    mesh.roster("table", "a", [self, other]);
    await room.connect("game-table-rtc");
    expect(mesh.send(state)).toBe(true);
    expect(mesh.send(event(2))).toBe(false);
    mesh.offline();
    expect(mesh.send(event(3))).toBe(true);
    mesh.close();
});

it("never retries a broadcast to a late spectator", async () => {
    const { room, match, roster } = party();
    await room.connect();
    match.send(event(1));
    roster([self, other, { ...player("late"), seat: "spectator" }]);
    jest.advanceTimersByTime(1200);
    expect(room.relayed()).toEqual([
        ["game-match", { ...event(1), sessions: ["b"] }],
    ]);
});

it("paces a retry together with a full burst after a path change", async () => {
    const { room, match } = party();
    await room.connect();
    match.send(event(1));
    jest.advanceTimersByTime(500);
    for (let n = 2; n <= 17; n++) expect(match.send(event(n))).toBe(true);
    expect(room.relayed()).toHaveLength(15);
    jest.advanceTimersByTime(70);
    expect(room.relayed().map(([, packet]) => packet.data[0])).toEqual(
        Array.from({ length: 17 }, (_, i) => i + 1)
    );
});

it("recovers from a saturated event queue during a signaling outage", async () => {
    const { room, match } = party();
    const pc = await room.connect();
    match.attach(null, true);
    for (let n = 1; n <= 16; n++) expect(match.send(event(n))).toBe(true);
    jest.advanceTimersByTime(100);
    expect(match.send(event(17))).toBe(false);
    pc.events.receive("a1");
    expect(match.send(event(18))).toBe(true);
    expect(room.relayed()).toHaveLength(0);
});

it("does not reclaim an activity abandoned during grace", async () => {
    const room = fakeRoom();
    const post = jest.fn();
    const tables = new TablesBridge(post, Date.now, ice);
    tables.attach(room);
    tables.watch(["boats"]);
    const active = {
        activity: "boats",
        table: "t1",
        self: "a",
        phase: "playing",
        rtc: 1,
        members: [self, other],
    };
    room.emit("game-table", active);
    const pc = await room.connect("game-table-rtc");
    tables.attach(null, true);
    tables.request({ op: "leave" });
    expect(pc.close).toHaveBeenCalled();
    const next = fakeRoom();
    tables.attach(next);
    post.mockClear();
    next.emit("game-table", active);
    expect(post).not.toHaveBeenCalled();
    expect(next.send.mock.calls).toEqual([
        ["game-table", { op: "leave" }],
        ["game-table", { op: "sync", activity: "boats" }],
    ]);
    next.emit("game-table", { activity: "boats", phase: "idle" });
    expect(post).toHaveBeenCalledTimes(1);
});

it("takes the game's question about the room's time to the room and back", () => {
    const { room, match, post } = party();
    const asked = () =>
        room.send.mock.calls
            .filter(([, m]: any) => m?.kind === "ping" && m.id < 0)
            .map(([, m]: any) => m.id);
    match.askTime({ id: 1 });
    // One each quarter of a second, and only whole numbers from one up.
    match.askTime({ id: 2 });
    jest.advanceTimersByTime(300);
    for (const id of [0, -4, 1.5, "7", undefined]) match.askTime({ id });
    match.askTime({ id: 3 });
    expect(asked()).toEqual([-1, -3]);
    room.emit("game-match-rtc", { pong: -3, at: 1234.5, clock: "ab" });
    // A room from before this says no time, and the game hears nothing.
    room.emit("game-match-rtc", { pong: -1 });
    expect(post.mock.calls.filter(([kind]) => kind === "room-time")).toEqual([
        ["room-time", { id: 3, at: 1234.5, clock: "ab" }],
    ]);
    match.attach(null);
    jest.advanceTimersByTime(300);
    match.askTime({ id: 4 });
    expect(asked()).toEqual([-1, -3]);

    // A page without direct links asks too, once the room says it can answer.
    const plain = fakeRoom();
    const hear = jest.fn();
    const bridge = new MatchBridge(hear);
    bridge.attach(plain);
    bridge.askTime({ id: 1 });
    expect(plain.send).not.toHaveBeenCalled();
    plain.emit("game-roster", {
        self: "a",
        host: "a",
        members: [self, other],
        rtc: 1,
    });
    bridge.askTime({ id: 1 });
    expect(plain.send).toHaveBeenCalledWith("game-match-rtc", {
        kind: "ping",
        id: -1,
    });
    plain.emit("game-match-rtc", { pong: -1, at: 5, clock: "ab" });
    expect(hear).toHaveBeenLastCalledWith("room-time", {
        id: 1,
        at: 5,
        clock: "ab",
    });
});
