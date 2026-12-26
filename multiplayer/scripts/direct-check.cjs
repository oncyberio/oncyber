// Two players, end to end, with everything real but WebRTC itself: the room
// server and its signatures, the sockets, the page's bridges and links, and
// the runtime's match channel. The connection is a stand-in with loss and
// delay, which refuses what a browser would. From multiplayer/:
//
//   node scripts/direct-check.cjs
//
// test/DirectMatch_test.ts runs it. scripts/direct-lab.cjs has real WebRTC.
const assert = require("node:assert/strict");
Object.assign(process.env, { MAX_PLAYERS: "20" });
require("ts-node/register/transpile-only");
const { Server } = require("colyseus");
const { Client } = require("colyseus.js");
const { CyberRoom } = require("../src/rooms/cyber");
require("../src/identity/worldAccess").setWorldAccessLookup(async () => ({ exists: false }));
const { MatchBridge } = require("../../frontend/features/games/room/gameMatch");
const { TablesBridge } = require("../../frontend/features/games/room/gameTables");
const { createTransportMonitor } = require("../../frontend/features/games/health/transportHealth");
const { createMatchChannel } = require("../../games/runtime/src/match.ts");

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(what, check, ms = 6000) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) if (check()) return;
    assert.fail("never: " + what);
}

const HOST = "192.0.2.10";
const PUBLIC = "203.0.113.7";
const RELAY = "198.51.100.9";
const TURN = [{ urls: ["turn:relay.example.org"], username: "u", credential: "c" }];
const made = [];
/** Match packets the players sent to the room, because no link took them. */
const toRoom = { "game-match": 0, "game-table-data": 0 };
let loss = 0.1;

/** What RTCPeerConnection does, as far as matchPeer.ts can tell. */
class Connection {
    constructor(config) {
        this.config = config;
        this.connectionState = "new";
        this.iceGatheringState = "complete";
        this.channels = new Map();
        this.id = made.push(this) - 1;
        this.sent = this.received = 0;
    }
    get relayOnly() {
        return this.config.iceTransportPolicy === "relay";
    }
    describe() {
        const turn = this.config.iceServers.some((s) => String(s.urls).includes("turn:"));
        return ["v=0", `o=- ${this.id + 1} 2 IN IP4 127.0.0.1`, "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", `c=IN IP4 ${this.relayOnly ? RELAY : PUBLIC}`, ...(this.relayOnly ? [] : [`a=candidate:1 1 udp 9 ${HOST} 5000 typ host`, `a=candidate:2 1 udp 8 ${PUBLIC} 5001 typ srflx raddr ${HOST} rport 5000`]), ...(turn ? [`a=candidate:3 1 udp 7 ${RELAY} 6000 typ relay raddr ${PUBLIC} rport 5001`] : []), `a=stand-in:${this.id}`, "a=fingerprint:sha-256 " + Array(32).fill("AB").join(":"), ""].join("\r\n");
    }
    async createOffer() {
        return { type: "offer", sdp: this.describe() };
    }
    async createAnswer() {
        return { type: "answer", sdp: this.describe() };
    }
    async setLocalDescription(description) {
        this.localDescription = description;
    }
    async setRemoteDescription({ type, sdp }) {
        this.remote = sdp;
        this.peer = made[Number(/a=stand-in:(\d+)/.exec(sdp)[1])];
        assert.match(sdp, /^a=candidate/m, "nothing to connect to");
        if (type !== "answer") return;
        for (const pc of [this, this.peer]) {
            pc.connectionState = "connected";
            for (const channel of pc.channels.values()) {
                channel.readyState = "open";
                channel.onopen?.();
            }
        }
    }
    createDataChannel(_label, { id, ordered }) {
        const channel = {
            readyState: "connecting",
            bufferedAmount: 0,
            send: (data) => {
                assert.equal(channel.readyState, "open");
                this.sent += data.byteLength ?? data.length;
                // State may be lost and overtaken; events may be neither.
                if (!ordered && Math.random() < loss) return;
                // Quick, or the page would rightly prefer a room next door.
                setTimeout(() => this.peer.arrive(id, data), ordered ? 40 : 1 + Math.random() * 4);
            },
        };
        this.channels.set(id, channel);
        return channel;
    }
    arrive(id, data) {
        const channel = this.channels.get(id);
        if (channel.readyState !== "open") return;
        this.received += data.byteLength ?? data.length;
        channel.onmessage({ data });
    }
    async getStats() {
        return new Map([
            ["T", { type: "transport", selectedCandidatePairId: "P" }],
            ["P", { id: "P", type: "candidate-pair", localCandidateId: "L", remoteCandidateId: "L", bytesSent: this.sent, bytesReceived: this.received }],
            ["L", { candidateType: this.relayOnly ? "relay" : "host" }],
        ]);
    }
    close() {
        const ends = [this, this.peer].filter(Boolean);
        for (const pc of ends) pc.connectionState = "closed";
        for (const pc of ends)
            for (const channel of pc.channels.values()) {
                if (channel.readyState === "closed") continue;
                channel.readyState = "closed";
                if (pc !== this) channel.onclose?.();
            }
    }
}
globalThis.RTCPeerConnection = Connection;

const ice = (turn) => async (route) => route === "relay" ? (turn ? { iceTransportPolicy: "relay", iceServers: TURN } : null) : { iceServers: [{ urls: "stun:x" }, ...(turn ? TURN : [])] };

async function player(url, label, name, { table, turn, linked = true }) {
    const room = await new Client(url).joinOrCreate("cyber", { label, currentSpace: label, userId: name, username: name, position: { x: 0, y: 0, z: 0 }, rotationY: 0, matchKey: "visitor-key-0123456789-" + name, avatar: "", VRM: "", token: "" });
    for (const kind of ["rtc-join", "rtc-leave", "voice-plan"]) room.onMessage(kind, () => {});
    const say = room.send.bind(room);
    room.send = (kind, body) => {
        if (kind in toRoom) toRoom[kind]++;
        say(kind, body);
    };
    const got = [];
    const usage = [];
    const me = { name, room, got, usage, view: null };
    const channel = createMatchChannel({
        post: (data, to, sure) => bridge[table ? "data" : "send"]({ data, to, sure }),
        order: { self: () => me.view?.self ?? "", deliver: ({ kind, data }) => got.push([kind, data]) },
    });
    const monitor = createTransportMonitor({ send: (window) => usage.push(window), roomType: table ? "social" : "party", directPolicy: "direct", sampleRate: 1 });
    monitor.connection("connected");
    const heard = (kind, body) => {
        if (kind === "match" || kind === "table-data") channel.accept(body.from, body.data);
        if (kind === "roster") me.view = body.roster;
        if (kind === "table") me.view = body.state;
    };
    const config = linked ? ice(turn) : undefined;
    const bridge = table ? new TablesBridge(heard, undefined, config, monitor) : new MatchBridge(heard, undefined, config, undefined, monitor);
    bridge.attach(room);
    const timer = setInterval(() => channel.pump(), 16);
    return Object.assign(me, {
        bridge,
        channel,
        monitor,
        linkedTo: () => bridge.directStats().filter((link) => link.direct).length,
        async leave() {
            clearInterval(timer);
            bridge.dispose();
            monitor.dispose();
            await room.leave();
        },
    });
}

/** Both sides send as a game does; each must read the other's order. */
async function play(players, seconds) {
    const said = new Map(players.map((p) => [p, []]));
    for (const p of players) p.got.length = 0;
    let n = 0;
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(16))
        for (const p of players) {
            p.channel.state(["s", ++n]);
            if (Math.random() < 0.05) {
                p.channel.event(["e", ++n]);
                said.get(p).push(n);
            }
        }
    const last = new Map(players.map((p) => [p, ++n]));
    for (const p of players) p.channel.state(["s", last.get(p)]);
    await sleep(900);
    for (const [i, p] of players.entries()) {
        const other = players[1 - i];
        const events = p.got.filter(([kind]) => kind === "event").map(([, [, v]]) => v);
        const states = p.got.filter(([kind]) => kind === "state").map(([, [, v]]) => v);
        assert.deepEqual(events, said.get(other), `${p.name}: every event once, in order`);
        assert.ok(
            states.every((v, at) => !at || v > states[at - 1]),
            `${p.name}: states only go forward`
        );
        assert.equal(states.at(-1), last.get(other), `${p.name}: the last state arrives`);
        assert.ok(states.length > seconds * 15, `${p.name}: ${states.length} states`);
        // A state made before an event is never read after it. One made
        // after it may leave with it, but not be read before it.
        let event = 0;
        for (const [kind, [, value]] of p.got) {
            if (kind === "event") event = value;
            else assert.ok(value > event || value === event - 1, `${p.name}: ${value} after event ${event}`);
        }
    }
}

const PARTY = "oncyber-ace-party-01234567890123456789";
const PUBLIC_ROOM = "oncyber-ace-social-v1";
const carried = (kind) => toRoom[kind === "party" ? "game-match" : "game-table-data"];

async function main() {
    const server = new Server();
    server.define("cyber", CyberRoom).filterBy(["label"]);
    const port = Number(process.env.CHECK_PORT || 2598);
    await server.listen(port, "127.0.0.1");
    const url = "ws://127.0.0.1:" + port;
    const done = [];
    const trial = async (name, label, env, options, body) => {
        for (const key of ["GAME_DIRECT", "GAME_DIRECT_STRANGERS", "TURN_SECRET", "TURN_HOST", "CLOUDFLARE_TURN_KEY_ID", "CLOUDFLARE_TURN_API_TOKEN"]) delete process.env[key];
        Object.assign(process.env, env);
        made.length = 0;
        const players = [];
        for (const who of ["ada", "bo"]) players.push(await player(url, label, who, { ...options, ...options[who] }));
        if (options.table) {
            for (const p of players) p.bridge.request({ op: "join", min: 2, max: 2, countdown: 3 });
            await until("the match starts", () => players.every((p) => p.view?.phase === "playing"));
        } else await until("both arrive", () => players.every((p) => p.view?.members?.length === 2));
        await body(players);
        for (const p of players) await p.leave();
        await sleep(100);
        done.push(name);
        console.log("ok - " + name);
    };
    const turn = { TURN_SECRET: "test", TURN_HOST: "relay.example.org" };
    const connected = (players) => until("a link", () => players.every((p) => p.linkedTo() === 1));

    await trial("a party plays over links with nothing configured, then by the room when they break", PARTY, {}, {}, async (players) => {
        await connected(players);
        await sleep(200);
        const before = carried("party");
        await play(players, 3);
        const during = carried("party") - before;
        // Each side's last state, and an event whose receipt was slow.
        assert.ok(during < 24, `the room carried ${during}`);
        assert.ok(made.some((pc) => pc.remote.includes(PUBLIC)));
        made.forEach((pc) => pc.close());
        await play(players, 1);
        assert.ok(carried("party") - before > 30);
        players[0].monitor.flush();
        const [window] = players[0].usage;
        assert.equal(window.peakMatchSeats, 2);
        assert.ok(window.dataChannelSentBytes > 0 && window.roomMatchSentBytes > 0, JSON.stringify(window));
    });
    await trial("strangers without a relay to offer play by the room", PUBLIC_ROOM, {}, { table: true }, async (players) => {
        const before = carried("table");
        await play(players, 1);
        assert.equal(made.length, 0);
        assert.ok(carried("table") - before > 30);
    });
    await trial("strangers play through a relay, and neither learns an address", PUBLIC_ROOM, turn, { table: true, turn: true }, async (players) => {
        await connected(players);
        const before = carried("table");
        await play(players, 2);
        // A table's events stay with the room; its states do not.
        assert.ok(carried("table") - before < 30, `${carried("table") - before}`);
        for (const pc of made) {
            assert.ok(pc.relayOnly);
            assert.ok(pc.remote.includes(RELAY) && !pc.remote.includes(PUBLIC) && !pc.remote.includes(HOST), pc.remote);
        }
    });
    await trial("a page that ignores the route still learns nothing", PUBLIC_ROOM, turn, { table: true, turn: true }, async () => {
        // Stands in for a page from before the route: STUN, no TURN.
        const { signSignal } = require("../src/rooms/cyber/match/signaling");
        const old = new Connection({ iceServers: [{ urls: "stun:x" }] });
        const seat = { id: "a", scope: "t1" };
        assert.equal(signSignal("r", "a", seat, "b", { id: "b", scope: "t1" }, { scope: "t1", kind: "offer", nonce: "ab".repeat(12), sdp: old.describe() }, Date.now(), "relay"), null);
    });
    await trial("GAME_DIRECT=0 on the server alone puts everyone back on the room", PARTY, { GAME_DIRECT: "0" }, { turn: true }, async (players) => {
        const before = carried("party");
        await play(players, 1);
        assert.equal(made.length, 0);
        assert.ok(carried("party") - before > 30);
    });
    await trial("one player on an older build keeps both on the room", PARTY, {}, { bo: { linked: false } }, async (players) => {
        const before = carried("party");
        await play(players, 1);
        assert.equal(made.length, 0);
        assert.ok(carried("party") - before > 30);
    });
    console.log(done.length + " trials");
    process.exit(0);
}
main().catch((error) => {
    console.error(error);
    process.exit(1);
});
