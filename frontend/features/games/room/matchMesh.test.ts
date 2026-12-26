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
/** The configuration a connection was made with. */
const made = () => (createConnection.mock.calls as unknown[][]).map(([c]) => c);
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
    mesh.roster("table", "a", [self, other], "direct");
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
    jest.advanceTimersByTime(200);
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

it("sends a lost event by the room soon, for the states that wait on it", async () => {
    const { room, match } = party();
    await room.connect();
    match.send(event(1));
    jest.advanceTimersByTime(250);
    expect(room.relayed()).toHaveLength(0);
    jest.advanceTimersByTime(200);
    expect(room.relayed()).toEqual([
        ["game-match", { ...event(1), sessions: ["b"] }],
    ]);
});

it("sends a state that nothing follows by the room, and says so to nobody", async () => {
    const { room, match } = party();
    const { state: samples } = await room.connect();
    samples.send.mockClear();
    match.send({ data: [1, 0, "last", [0, 0]], sure: true });
    expect(samples.send).not.toHaveBeenCalled();
    expect(room.relayed()).toEqual([
        ["game-match", { data: [1, 0, "last", [0, 0]] }],
    ]);
    // With the room away, a link that holds is the only way left.
    match.attach(null, true);
    match.send({ data: [2, 0, "last"], sure: true });
    expect(samples.send).toHaveBeenCalledTimes(1);
});

it("carries what a state follows over a link", async () => {
    const { room, match, post } = party();
    const { state: samples } = await room.connect();
    const packet = [3, 0, { x: 1 }, [0, 2, "b", 1]];
    match.send({ data: packet });
    const bytes = samples.send.mock.calls.at(-1)![0];
    expect(decodePacket(bytes)).toEqual(packet);
    samples.receive(bytes);
    expect(post).toHaveBeenLastCalledWith("match", { from: "b", data: packet });
});

it.each([
    // What the room said, and the way it may be taken.
    ["a party", "game-match-rtc", { rtc: 1, route: "direct" }, "direct"],
    ["a party on an older server", "game-match-rtc", { rtc: 1 }, "direct"],
    [
        "a party kept to TURN",
        "game-match-rtc",
        { rtc: 1, route: "relay" },
        "relay",
    ],
    ["strangers", "game-table-rtc", { rtc: 1, route: "relay" }, "relay"],
    ["strangers on an older server", "game-table-rtc", { rtc: 1 }, "relay"],
    [
        "strangers let through",
        "game-table-rtc",
        { rtc: 1, route: "direct" },
        "direct",
    ],
    [
        "a route from the future",
        "game-table-rtc",
        { rtc: 1, route: "any" },
        "relay",
    ],
])(
    "connects %s no more openly than the room says",
    async (_, kind, said, way) => {
        const room = fakeRoom();
        const asked = jest.fn(async (route: string) => ({ route } as any));
        const members = [self, other];
        if (kind === "game-match-rtc") {
            new MatchBridge(jest.fn(), Date.now, asked).attach(room);
            room.emit("game-roster", {
                self: "a",
                host: "a",
                members,
                ...said,
            });
        } else {
            const post = jest.fn();
            new TablesBridge(post, Date.now, asked).attach(room);
            room.emit("game-table", {
                activity: "",
                table: "t1",
                self: "a",
                phase: "playing",
                members,
                ...said,
            });
            // Not the game's business.
            const { state } = post.mock.calls.at(-1)![1];
            expect(state).not.toHaveProperty("route");
            expect(state).not.toHaveProperty("rtc");
        }
        await room.connect(kind);
        expect(asked.mock.calls).toEqual([[way]]);
        expect(made()).toEqual([{ route: way }]);
    }
);

it("makes no link where the room allows none", () => {
    const room = fakeRoom();
    const match = new MatchBridge(jest.fn(), Date.now, ice);
    match.attach(room);
    const roster = { self: "a", host: "a", members: [self, other] };
    room.emit("game-roster", roster);
    jest.advanceTimersByTime(5000);
    expect(room.send).not.toHaveBeenCalled();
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

/** Two ways to the other player, each with a delay (ms) that can change. */
async function routes(ways: { direct: number; room: number; far?: number }) {
    const { room, match } = party();
    const pc = await room.connect();
    const later = (ms: number, fn: () => void) => setTimeout(fn, ms);
    const answer = (channel: Channel) =>
        channel.send.mockImplementation((data) => {
            if (typeof data === "string" && data.startsWith("p"))
                later(ways.direct, () => channel.receive("r" + data.slice(1)));
        });
    answer(pc.state);
    if (ways.far) pc.state.receive("m" + ways.far);
    room.send.mockImplementation((kind, data) => {
        if (kind === "game-match-rtc" && data.kind === "ping")
            later(ways.room, () => room.emit(kind, { pong: data.id }));
    });
    // The first question went before anybody answered: the next in ten seconds.
    jest.advanceTimersByTime(14000);
    /** Of so many seconds, how many had the direct way in use. */
    const direct = (seconds: number) => {
        let used = 0;
        for (let i = 0; i < seconds; i++) {
            jest.advanceTimersByTime(1000);
            const before = room.relayed().length;
            match.send(state);
            if (room.relayed().length === before) used++;
        }
        return used;
    };
    return { ways, direct };
}

it("stays direct while a loading page makes both ways slow", async () => {
    const { ways, direct } = await routes({ direct: 25, room: 40 });
    expect(direct(5)).toBe(5);
    Object.assign(ways, { direct: 420, room: 440 });
    expect(direct(20)).toBe(20);
    Object.assign(ways, { direct: 25, room: 40 });
    expect(direct(5)).toBe(5);
});

it("leaves a direct way that is the slower one, and comes back", async () => {
    const { ways, direct } = await routes({ direct: 25, room: 40 });
    ways.direct = 400;
    direct(5);
    expect(direct(10)).toBe(0);
    ways.direct = 25;
    direct(4);
    expect(direct(5)).toBe(5);
});

it("keeps a stable route through short clusters of high RTT and jitter", async () => {
    // A high tail on an otherwise responsive connection. Crossing two
    // routes repeatedly reorders positions relative to the player's inputs.
    const { ways, direct } = await routes({ direct: 55, room: 15, far: 50 });
    let used = 0;
    for (let burst = 0; burst < 4; burst++) {
        ways.direct = 140;
        used += direct(2);
        ways.direct = 55;
        used += direct(5);
    }
    expect(used).toBe(28);
    // A real regression still hands over to the faster room.
    ways.direct = 140;
    direct(6);
    expect(direct(4)).toBe(0);
    ways.direct = 55;
    direct(5);
    expect(direct(4)).toBe(4);
});

it("counts the other player's way to the room as well as its own", async () => {
    // 90 ms direct against 40 + 80 by way of the room.
    const near = await routes({ direct: 90, room: 40, far: 80 });
    expect(near.direct(10)).toBe(10);
});

it("races small inputs only on a shaky private path and spends at most 5% of direct bytes", async () => {
    const { room, match } = party();
    const pc = await room.connect();
    const emit = (seq: number) =>
        match.send({ to: "b", data: [seq, 0, Array(85).fill(1)] });
    room.send.mockImplementation((kind, data) => {
        if (kind === "game-match-rtc" && data.kind === "ping")
            setTimeout(() => room.emit(kind, { pong: data.id }), 50);
    });
    jest.advanceTimersByTime(10500);
    for (let i = 1; i <= 90; i++) {
        jest.advanceTimersByTime(50);
        expect(emit(i)).toBe(true);
    }
    expect(room.relayed()).toHaveLength(0);
    let skipped = false;
    pc.state.send.mockImplementation((data) => {
        if (typeof data !== "string" || data[0] !== "p") return;
        if (!skipped) {
            skipped = true;
            return;
        }
        setTimeout(() => pc.state.receive("r" + data.slice(1)), 120);
    });
    for (let i = 91; i <= 133; i++) {
        jest.advanceTimersByTime(50);
        expect(emit(i)).toBe(true);
    }
    const copied = room.relayed();
    expect(copied).toHaveLength(1);
    expect(copied[0][1]).toMatchObject({ to: "b", sessions: ["b"] });
    const direct = pc.state.send.mock.calls
        .map(([data]) => data)
        .filter((data): data is ArrayBuffer => typeof data !== "string");
    expect(direct).toHaveLength(133);
    expect(
        20 * Buffer.byteLength(JSON.stringify(copied[0][1]))
    ).toBeLessThanOrEqual(direct.reduce((n, data) => n + data.byteLength, 0));
    expect(direct.map(decodePacket)).toContainEqual(copied[0][1].data);
    match.attach(null);
});

it("allows slow ICE gathering a longer retry without changing the room's route", async () => {
    const { room, match } = party();
    const gathering = () => {
        const pc = new Connection();
        pc.state.readyState = pc.events.readyState = "connecting";
        pc.iceGatheringState = "gathering";
        return pc;
    };
    createConnection
        .mockImplementationOnce(gathering)
        .mockImplementationOnce(gathering);
    const answer = () => {
        const nonce = room.send.mock.calls
            .filter(([, msg]) => msg.kind === "hello")
            .at(-1)![1].nonce;
        return room.emit("game-match-rtc", {
            claim: JSON.stringify({ seat: "b", kind: "ready", nonce }),
        });
    };
    const offers = () =>
        room.send.mock.calls.filter(([, msg]) => msg.kind === "offer");
    async function begin() {
        // Let signature verification, the config, and the SDP promise settle.
        const done = answer();
        for (let i = 0; i < 10; i++) await Promise.resolve();
        return { done };
    }
    const { done: first } = await begin();
    jest.advanceTimersByTime(1801);
    await first;
    expect(offers()).toHaveLength(1);
    const initial = createConnection.mock.results.at(-1)!.value;
    initial.connectionState = "failed";
    initial.onconnectionstatechange();
    jest.advanceTimersByTime(1300);
    const { done: second } = await begin();
    jest.advanceTimersByTime(2200);
    expect(offers()).toHaveLength(1);
    const pc = createConnection.mock.results.at(-1)!.value;
    pc.iceGatheringState = "complete";
    pc.onicegatheringstatechange();
    await second;
    expect(offers()).toHaveLength(2);
    expect(made()[0]).toEqual(made()[1]);
    match.attach(null);
});
