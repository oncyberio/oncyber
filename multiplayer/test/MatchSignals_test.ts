import assert from "assert";
import { existsSync } from "fs";
import { join } from "path";
import { MatchChannel, MATCH_REPLACED } from "../src/rooms/cyber/events/MatchChannelHandler";
import { MatchTablesHandler } from "../src/rooms/cyber/events/MatchTablesHandler";
import { MATCH_PLAYER_SEATS } from "../src/rooms/cyber/match/limits";
import { seatId } from "../src/rooms/cyber/match/roster";
import { signSignal } from "../src/rooms/cyber/match/signaling";

const party = "oncyber-ace-party-dev-party-2-preview";
const key = "seat-key-0123456789abcdef";
const hello = { scope: "party", kind: "hello", nonce: "ab".repeat(12) };
const sdp = ["v=0", "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", "a=fingerprint:sha-256 " + Array(32).fill("AB").join(":"), ""].join("\r\n");

function fakeRoom() {
    const handlers = new Map<string, Function>();
    const clients: any[] = [];
    const room: any = {
        roomId: "room",
        clients,
        clock: { setInterval: () => ({ clear() {} }) },
        onMessage: (type: string, fn: Function) => handlers.set(type, fn),
    };
    function connect(handler: MatchChannel | MatchTablesHandler, sessionId: string, matchKey = "") {
        const inbox: Record<string, any[]> = {};
        const client: any = {
            sessionId,
            send(type: string, message: any) {
                (inbox[type] ??= []).push(message);
            },
            leave(code: number) {
                client.closed = code;
            },
        };
        clients.push(client);
        handler.join(client, { matchKey });
        return {
            client,
            received: (type: string) => inbox[type] ?? [],
            send: (type: string, body: any) => handlers.get(type)(client, body),
        };
    }
    return { room, connect };
}

describe("direct match signaling", () => {
    const originalFlag = process.env.GAME_DIRECT;
    const now = Date.now;
    beforeEach(() => {
        process.env.GAME_DIRECT = "1";
    });
    afterEach(() => {
        Date.now = now;
        if (originalFlag === undefined) delete process.env.GAME_DIRECT;
        else process.env.GAME_DIRECT = originalFlag;
    });

    it("rejects invalid directions, nonces and non-data offers", () => {
        const a = { id: "a", scope: "party" };
        const b = { id: "b", scope: "party" };
        const offer = { ...hello, kind: "offer", sdp };
        const sign = (msg: any) => signSignal("room", "a", a, "b", b, msg, now());
        assert.ok(sign(offer));
        const close = { ...hello, kind: "close" };
        assert.ok(sign(close));
        assert.ok(signSignal("room", "b", b, "a", a, close, now()));
        assert.strictEqual(signSignal("room", "a", a, "a", a, close, now()), null);
        assert.ok(signSignal("room", "b", b, "a", a, { ...offer, kind: "answer" }, now()));
        const invalid = [null, { ...close, sdp }, { ...offer, sdp: sdp.replace("AB:", "") }, { ...hello, kind: "ready" }, { ...hello, kind: "candidate" }, { ...hello, nonce: ["ab".repeat(12)] }, { ...hello, nonce: "z".repeat(24) }, { ...hello, nonce: "ab".repeat(11) }, { ...hello, sdp }, { ...offer, kind: "answer" }, { ...offer, sdp: {} }, { ...offer, sdp: sdp.replace("sha-256", "sha-1") }, { ...offer, sdp: sdp.replace("application", "video") }, { ...offer, sdp: sdp + "m=audio 9 RTP/AVP 0\r\n" }, { ...offer, sdp: sdp + "a".repeat(8192) }];
        for (const msg of invalid) assert.strictEqual(sign(msg), null);
    });

    it("rotates the public signing key after 15 minutes without disclosing its private part", () => {
        const start = now() + 15 * 60_000;
        const issue = (ms: number) => signSignal("room", "a", { id: "a", scope: "party" }, "b", { id: "b", scope: "party" }, hello, start + ms);
        const first = issue(0);
        assert.ok(!("d" in first.jwk));
        assert.deepStrictEqual(issue(899999).jwk, first.jwk);
        assert.notDeepStrictEqual(issue(900000).jwk, first.jwk);
    });

    it("verifies a room signature in the page and rejects expired or altered claims", async function () {
        // The multiplayer-only container omits the page sources.
        const file = join(__dirname, "../../frontend/features/games/room/matchSignal.ts");
        if (!existsSync(file)) return this.skip();
        const { verifySignal } = require(file);
        const a = { id: "seatA", session: "a", scope: "party" };
        const b = { id: "seatB", session: "b", scope: "party" };
        const issued = now();
        const packet = signSignal("room", "a", a, "b", b, { ...hello, kind: "offer", sdp }, issued);
        const verify = (message: any) => verifySignal(message, "room", "party", b, a);
        assert.strictEqual((await verify(packet))?.sdp, sdp);
        assert.strictEqual(await verify({ ...packet, claim: packet.claim.replace("AB:AB", "CD:AB") }), null);
        assert.strictEqual(await verifySignal(packet, "room", "party", b, { ...a, session: "new" }), null);
        Date.now = () => issued - 30_001;
        assert.strictEqual(await verify(packet), null);
        Date.now = () => issued + 30_001;
        assert.strictEqual(await verify(packet), null);
    });

    it("defaults to room relay only", () => {
        delete process.env.GAME_DIRECT;
        const { room, connect } = fakeRoom();
        const partyHandler = MatchChannel.for(room, party);
        const a = connect(partyHandler, "a");
        const b = connect(partyHandler, "b");
        assert.ok(!("rtc" in a.received("game-roster").pop()));
        a.send("game-match-rtc", { ...hello, to: "b" });
        assert.deepStrictEqual(b.received("game-match-rtc"), []);
        a.send("game-match", { data: [1] });
        assert.deepStrictEqual(b.received("game-match"), [["a", [1]]]);
    });

    it("binds the current party seat to its session and excludes spectators and replaced sessions", () => {
        const { room, connect } = fakeRoom();
        const handler = MatchChannel.for(room, party);
        const channel = "game-match-rtc";
        const a = connect(handler, "a", key);
        const b = connect(handler, "b");
        for (let i = 2; i < MATCH_PLAYER_SEATS; i++) connect(handler, "p" + i);
        const watcher = connect(handler, "z");
        assert.strictEqual(b.received("game-roster").pop().rtc, 1);
        b.send(channel, { ...hello, to: "z" });
        watcher.send(channel, { ...hello, kind: "ready", to: "b" });
        const replacement = connect(handler, "aa", key);
        assert.strictEqual(a.client.closed, MATCH_REPLACED);
        a.send(channel, { ...hello, to: "b" });
        b.send(channel, { ...hello, kind: "ready", to: "a" });
        replacement.send(channel, { ...hello, to: "b", from: "a", seat: "spoof", issued: 0 });
        assert.deepStrictEqual(watcher.received(channel), []);
        assert.deepStrictEqual(a.received(channel), []);
        assert.strictEqual(b.received(channel).length, 1);
        const claim = JSON.parse(b.received(channel)[0].claim);
        assert.deepStrictEqual(claim, {
            v: 1,
            room: "room",
            ...hello,
            from: "aa",
            seat: seatId(key),
            to: "b",
            target: "b",
            sdp: "",
            issued: claim.issued,
        });
        assert.ok(claim.issued > 0);
    });

    it("does not replay a missing ACK to a late join or replacement", () => {
        const { room, connect } = fakeRoom();
        const handler = MatchChannel.for(room, party);
        const a = connect(handler, "a");
        const b = connect(handler, "b", key);
        const c = connect(handler, "c");
        const retry = { data: [1, 1, ["move"]], sessions: ["b"] };
        a.send("game-match", retry);
        assert.strictEqual(b.received("game-match").length, 1);
        const next = connect(handler, "bb", key);
        a.send("game-match", retry);
        assert.deepStrictEqual(next.received("game-match"), []);
        assert.deepStrictEqual(c.received("game-match"), []);
        assert.strictEqual(b.received("game-match").length, 1);
    });

    it("limits pings and negotiations together per sender and refills at five a second", () => {
        let time = now();
        Date.now = () => time;
        const { room, connect } = fakeRoom();
        const handler = MatchChannel.for(room, party);
        const a = connect(handler, "a");
        const b = connect(handler, "b");
        const channel = "game-match-rtc";
        for (let id = 0; id < 30; id++) a.send(channel, { kind: "ping", id, extra: "private" });
        assert.strictEqual(a.received(channel).length, 24);
        const [first, second] = a.received(channel);
        assert.deepStrictEqual(Object.keys(first), ["pong", "at", "clock"]);
        assert.strictEqual(first.pong, 0);
        assert.ok(second.at >= first.at && second.clock === first.clock);
        a.send(channel, { ...hello, to: "b" });
        assert.strictEqual(b.received(channel).length, 0);
        b.send(channel, { ...hello, kind: "ready", to: "a" });
        assert.strictEqual(a.received(channel).length, 25);
        time += 200;
        for (let i = 0; i < 2; i++) a.send(channel, { ...hello, to: "b" });
        assert.strictEqual(b.received(channel).length, 1);
    });

    it("restricts signaling to current members of the same table", () => {
        const { room, connect } = fakeRoom();
        const handler = MatchTablesHandler.for(room, "oncyber-ace-social-v1");
        const [a, b, c, d] = ["a", "b", "c", "d"].map((id) => connect(handler, id));
        const channel = "game-table-rtc";
        for (const player of [a, b]) player.send("game-table", { op: "join", activity: "boats" });
        c.send("game-table", { op: "join", activity: "chess" });
        d.send("game-table", { op: "sync", activity: "boats" });
        const { table, rtc } = a.received("game-table").pop();
        assert.strictEqual(rtc, 1);
        assert.ok(!("rtc" in d.received("game-table").pop()));
        for (const to of ["b", "c", "d"]) a.send(channel, { ...hello, scope: table, to });
        a.send(channel, { ...hello, to: "b" });
        d.send(channel, { ...hello, scope: table, kind: "ready", to: "a" });
        b.send("game-table", { op: "leave" });
        a.send(channel, { ...hello, scope: table, to: "b" });
        assert.strictEqual(b.received(channel).length, 1);
        assert.strictEqual(JSON.parse(b.received(channel)[0].claim).scope, table);
        for (const excluded of [a, c, d]) assert.deepStrictEqual(excluded.received(channel), []);
    });
});
