import assert from "assert";
import { createHmac } from "crypto";
import { ColyseusTestServer } from "@colyseus/testing";
import { Server } from "colyseus";
import { CyberRoom } from "../src/rooms/cyber";
import { setWorldAccessLookup } from "../src/identity/worldAccess";
import { TargetRound, ROUND_MS } from "../src/rooms/cyber/match/targets";
import { GameSocialHandler } from "../src/rooms/cyber/events/GameSocialHandler";

const channel = "game-social";
const park = "oncyber-luna-luna-1987-social-v1";
const jwtKey = "jwt-test".repeat(5);
const proofKey = "room-test".repeat(5);
function auth(user: string, exp = Math.floor(Date.now() / 1000) + 120) {
    const header = Buffer.from(JSON.stringify({ alg: "HS256" })).toString("base64url");
    const body = Buffer.from(JSON.stringify({ user, exp })).toString("base64url");
    const payload = header + "." + body;
    return payload + "." + createHmac("sha256", jwtKey).update(payload).digest("base64url");
}

describe("private game commerce over a real room", () => {
    let service: ColyseusTestServer;
    const env = ["GAME_ROOM_PROOF_SECRET", "SECRET_JWT_KEY"];
    const saved = env.map((key) => process.env[key]);

    before(async () => {
        process.env.SECRET_JWT_KEY = jwtKey;
        setWorldAccessLookup(async () => ({ exists: false }));
        const server = new Server();
        server.define("cyber", CyberRoom);
        await server.listen(2578, "127.0.0.1");
        service = new ColyseusTestServer(server);
    });
    beforeEach(async () => {
        process.env.GAME_ROOM_PROOF_SECRET = proofKey;
        await service.cleanup();
    });
    after(async () => {
        env.forEach((key, i) => {
            if (saved[i] === undefined) delete process.env[key];
            else process.env[key] = saved[i];
        });
        await service.shutdown();
    });

    async function person(room: any, userId: string, proof = auth(userId)) {
        const client = await service.connectTo(room, {
            userId,
            proof,
            username: "Identical",
            avatar: "",
            VRM: "",
            token: "",
            label: park,
            position: { x: 0, y: 0, z: 0 },
            rotationY: 0,
        });
        const inbox: any[] = [];
        for (const type of ["rtc-join", "rtc-leave", "game-table", "voice-plan"]) client.onMessage(type, () => {});
        client.onMessage(channel, (data) => inbox.push(data));
        let requests = 0;
        async function ask(data: object) {
            const request = "req" + ++requests;
            client.send(channel, { ...data, request });
            for (let i = 0; i < 120; i++) {
                await new Promise((resolve) => setTimeout(resolve, 10));
                const msg = inbox.find((reply) => reply.request === request);
                if (msg) return msg;
            }
            throw Error("No room reply");
        }
        return { client, inbox, ask, id: client.sessionId };
    }

    it("attests only two authenticated accounts currently present in this exact room", async () => {
        const room = await service.createRoom("cyber", { label: park });
        const replaced = await person(room, "accountAlice");
        const bob = await person(room, "accountBob");
        const alice = await person(room, "accountAlice");
        assert.equal((room.state as any).players.has(replaced.id), false);
        const guest = await person(room, "guest", "");
        const liar = await person(room, "accountBob", auth("accountAlice"));
        const expired = await person(room, "accountAlice", auth("accountAlice", 1));
        const elsewhere = await person(await service.createRoom("cyber", { label: park }), "accountC");
        const pair = (target: string) => alice.ask({ op: "pair", target });
        for (const target of [alice.id, replaced.id, guest.id, liar.id, expired.id, elsewhere.id]) assert.equal((await pair(target)).reason, "unavailable");
        assert.equal((await alice.ask({ op: "pair", target: bob.id, recipient: "accountC" })).reason, "invalid");
        assert.equal((await guest.ask({ op: "pair", target: alice.id })).reason, "unavailable");
        alice.client.send("login", [auth("accountBob"), "Else", "", "accountBob"]);
        alice.client.send("init", [0, 0, 0, 0, 0, park, "accountAlice"]);
        alice.client.send("attr-set-user", { key: "walletId", value: "accountAlice" });
        const ok = await pair(bob.id);
        const state = room.state as any;
        assert.equal(state.players.get(alice.id).userId, alice.id);
        assert.equal(state.players.get(bob.id).walletId, "");
        assert.equal((room as any).userAttributes.get(alice.id)?.get("walletId"), undefined);
        assert.deepEqual(Object.keys(ok).sort(), ["op", "proof", "request"]);
        assert.ok(!Buffer.from(ok.proof, "base64url").toString().includes("accountBob"));
        assert.equal(bob.inbox.length, 0);
        assert.deepEqual(
            guest.inbox.map((msg) => msg.op),
            ["error"]
        );
        await bob.client.leave();
        assert.equal((await pair(bob.id)).reason, "unavailable");
    });

    it("keeps public visitors connected even with the optional service disabled", async () => {
        delete process.env.GAME_ROOM_PROOF_SECRET;
        const room = await service.createRoom("cyber", { label: park });
        const a = await person(room, "a"),
            b = await person(room, "b");
        assert.equal((await a.ask({ op: "pair", target: b.id })).reason, "unavailable");
        assert.equal(room.clients.length, 2);
        assert.equal((room.state as any).players.get(a.id).userId, "a");
    });

    it("scores server-chosen targets and emits at most one outcome without accepting reported results", async () => {
        const room = await service.createRoom("cyber", { label: park });
        const a = await person(room, "a"),
            b = await person(room, "b");
        let current = await a.ask({ op: "start" });
        const round = current.round;
        const shot = () => ({ op: "shoot", round, index: current.index, x: current.x, y: current.y });
        assert.equal((await b.ask(shot())).reason, "invalid");
        assert.equal((await a.ask({ ...shot(), score: 5 })).reason, "invalid");
        const first = shot();
        for (let index = 0; index < 5; index++) {
            assert.equal(current.index, index);
            current = await a.ask(shot());
            if (!index) assert.equal((await a.ask(first)).reason, "invalid");
        }
        assert.equal(current.op, "end");
        assert.equal(current.score, 5);
        assert.ok(current.proof);
        assert.equal((await a.ask({ op: "finish", round })).reason, "invalid");
        assert.equal((await a.ask({ op: "start" })).reason, "limited");
        assert.equal(a.inbox.filter((msg) => msg.proof).length, 1);
    });

    it("leaves early rounds and misses without an award, including in parties", async () => {
        const party = await service.createRoom("cyber", { label: "oncyber-luna-luna-1987-party-dev-party-2-preview" });
        const a = await person(party, "a"),
            b = await person(party, "b");
        const { round } = await a.ask({ op: "start" });
        assert.equal((await a.ask({ op: "cancel", round })).proof, undefined);
        assert.equal((await a.ask({ op: "finish", round })).reason, "invalid");
        let target = await b.ask({ op: "start" });
        for (let i = 0; i < 5; i++) target = await b.ask({ op: "shoot", round: target.round, index: i, x: 0, y: 0 });
        assert.equal(target.score, 0);
        assert.equal(target.proof, undefined);
    });

    it("uses server time, exact coordinates, a bounded round and deterministic scoring", () => {
        const a = new TargetRound(40, Buffer.alloc(20, 4));
        const b = new TargetRound(40, Buffer.alloc(20, 4));
        const t = a.target(40);
        assert.equal(t.x, b.target(40).x);
        assert.equal(t.y, b.target(40).y);
        assert.equal(a.shoot(0, NaN, 2, 55), false);
        assert.equal(a.shoot(0, t.x, t.y, 40 + ROUND_MS), false);
        assert.equal(a.shoot(0, t.x + t.radius, t.y, 55), true);
        assert.equal(a.shoot(0, t.x, t.y, 60), false);
        for (let i = 1; i < 5; i++) assert.equal(a.shoot(i, 1000, 1000, 60 + i), true);
        assert.equal(a.end().score, 1);
        assert.equal(a.shoot(5, 10, 10, 77), false);
        assert.equal(GameSocialHandler.for({} as any, "gallery"), null);
    });
});
