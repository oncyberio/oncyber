import assert from "assert";
import { createServer } from "http";
import cors from "cors";
import express from "express";
import { ColyseusTestServer } from "@colyseus/testing";
import { Server } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";

import { initializeExpress, redactJoinBody } from "../src/express";
import { CyberRoom } from "../src/rooms/cyber";
import { setWorldAccessLookup } from "../src/identity/worldAccess";
import { ACTIVITY_CACHE_MS, gameOfRoom, gamesActivity, readPerson } from "../src/rooms/cyber/match/activity";
import { MatchTables, TABLE_GRACE_MS } from "../src/rooms/cyber/match/tables";

process.env.MAX_PLAYERS = process.env.MAX_PLAYERS || "200";
process.env.MONITOR_PASSWORD = process.env.MONITOR_PASSWORD || "test-only";
setWorldAccessLookup(async () => ({ exists: false }));

const PORT = 2587;
const PUBLIC = "oncyber-hoop-social-v1";
const PARTY = "oncyber-hoop-party-secret_party_id_0123456789";
const browser = (name: string) => `${name}-browser-0123456789`;
const tick = (ms = 60) => new Promise((r) => setTimeout(r, ms));

function options(name: string, label: string, more: object = {}) {
    return {
        userId: `guest-${name}`,
        username: encodeURIComponent(`Player ${name}`),
        avatar: "a",
        currentSpace: label,
        position: { x: 0, y: 0, z: 0 },
        rotationY: 0,
        VRM: "",
        token: "",
        label,
        matchKey: `${name}-key-0123456789abcdef`,
        browserKey: browser(name),
        ...more,
    };
}

describe("which game a room's label names", () => {
    it("reads public, own and party rooms, and nothing else", () => {
        const party = (game: string) => ({ game, party: true });
        const open = (game: string) => ({ game, party: false });
        assert.deepStrictEqual(gameOfRoom("oncyber-luna-luna-1987-social-v1"), open("luna-luna-1987"));
        assert.deepStrictEqual(gameOfRoom("oncyber-hotfoot-v2"), open("hotfoot"));
        assert.deepStrictEqual(gameOfRoom("oncyber-ace-party-dev-party-2-preview"), party("ace"));
        // A party's id may spell anything; the game is what comes first.
        assert.deepStrictEqual(gameOfRoom("oncyber-ace-party-x-party-0123456789abcdef-social-v1"), party("ace"));
        for (const label of ["oncyber-lobby-v1", "oncyber-luna-luna-1987--dev-0123456789abcdef-social-v1", "oncyber--social-v1", "oncyber-Ace-social-v1", "some-gallery", "", undefined, { toString: () => "oncyber-ace-social-v1" }]) assert.strictEqual(gameOfRoom(label), null, String(label));
    });

    it("tells people apart without trusting a guest's id", () => {
        assert.deepStrictEqual(readPerson({ userId: "guest-1", browserKey: browser("a") }), { browser: browser("a") });
        assert.deepStrictEqual(readPerson({ userId: "guest-1", browserKey: "short" }), {});
        const wallet = `0x${"Ab".repeat(20)}`;
        assert.deepStrictEqual(readPerson({ userId: "x" }, wallet), { account: wallet.toLowerCase() });
        assert.deepStrictEqual(readPerson({ userId: "mia" }), { account: "mia" });
        assert.deepStrictEqual(readPerson(undefined), {});
    });
});

describe("the counts", () => {
    it("counts one person once by account or browser, across a game's rooms", () => {
        const none = () => null as MatchTables;
        const games = gamesActivity([
            {
                label: PUBLIC,
                people: new Map([
                    ["s1", { account: "mia", browser: "laptop" }],
                    ["s2", { browser: "laptop" }], // the same browser, signed out
                    ["s3", {}],
                ]),
                tables: none,
            },
            {
                label: PARTY,
                people: new Map([
                    ["s4", { account: "mia" }],
                    ["s5", {}],
                ]),
                tables: none,
            },
            { label: "oncyber-empty-social-v1", people: new Map(), tables: none },
        ]);
        assert.deepStrictEqual(games, { hoop: { humans: 3, looking: 0, seats: 0, playing: 0 } });
    });
});

describe("GET /games/activity, with people in rooms over sockets", () => {
    let colyseus: ColyseusTestServer;

    before(async () => {
        const app = express();
        app.use(cors());
        app.use(express.json());
        initializeExpress(app);
        const server = new Server({ transport: new WebSocketTransport({ server: createServer(app) }) });
        server.define("cyber", CyberRoom);
        await server.listen(PORT, "127.0.0.1");
        colyseus = new ColyseusTestServer(server);
    });
    after(async () => colyseus.shutdown());
    beforeEach(async () => await colyseus.cleanup());

    const ask = () => fetch(`http://127.0.0.1:${PORT}/games/activity`, { headers: { Origin: "https://example.test" } });
    /** The route's answer, past its cache. */
    async function counts() {
        await tick(ACTIVITY_CACHE_MS + 50);
        return (await ask()).json();
    }
    async function join(room: any, name: string, more: object = {}) {
        const client: any = await colyseus.connectTo(room, options(name, room.metadata.spaceId, more));
        client.states = [];
        client.onMessage("game-table", (m: any) => client.states.push(m));
        for (const type of ["rtc-join", "rtc-leave", "game-roster", "game-match", "game-table-data"]) client.onMessage(type, () => {});
        await tick();
        return client;
    }

    it("says how many people, seekers and seats, and nothing about anyone", async function () {
        this.timeout(20_000);
        const open = await colyseus.createRoom("cyber", { label: PUBLIC });
        const closed = await colyseus.createRoom("cyber", { label: PARTY });
        const gallery = await colyseus.createRoom("cyber", { label: "some-gallery" });
        const ada = await join(open, "ada");
        await join(open, "ada2", { browserKey: browser("ada") }); // her second tab
        const bo = await join(open, "bo");
        const cy = await join(closed, "cy");
        await join(gallery, "di");
        ada.send("game-table", { op: "join", activity: "duel", max: 4, wait: true });
        // A party's own table is not open to strangers: never "looking".
        cy.send("game-table", { op: "join", max: 4, wait: true });
        const body: any = await counts();
        assert.deepStrictEqual(body, { success: true, games: { hoop: { humans: 3, looking: 1, seats: 3, playing: 0 } } });
        const text = JSON.stringify(body);
        for (const secret of ["party", "ada", "Player", "browser", (open as any).roomId]) assert.ok(!text.includes(secret), secret);

        bo.send("game-table", { op: "join", activity: "duel" });
        await tick();
        ada.send("game-table", { op: "start" });
        assert.deepStrictEqual(((await counts()) as any).games.hoop, { humans: 3, looking: 0, seats: 0, playing: 2 });
        await bo.leave(true);
        assert.deepStrictEqual(((await counts()) as any).games.hoop, { humans: 2, looking: 0, seats: 0, playing: 1 });
    });

    it("answers any origin, from a short cache, and forgets a closed room", async function () {
        this.timeout(20_000);
        const room = await colyseus.createRoom("cyber", { label: PUBLIC });
        const ada = await join(room, "ada");
        assert.strictEqual(((await counts()) as any).games.hoop.humans, 1);
        await join(room, "bo");
        const again = await ask();
        assert.strictEqual(((await again.json()) as any).games.hoop.humans, 1, "the same answer inside the cache");
        assert.strictEqual(again.headers.get("access-control-allow-origin"), "*");
        assert.strictEqual(again.headers.get("cache-control"), "public, max-age=2");
        assert.ok(ada);
        await colyseus.cleanup();
        assert.deepStrictEqual(((await counts()) as any).games, {});
    });

    it("limits one address without touching another", async function () {
        this.timeout(20_000);
        const from = (address: string) => fetch(`http://127.0.0.1:${PORT}/games/activity`, { headers: { "x-forwarded-for": `9.9.9.9, ${address}` } });
        let limited = 0;
        for (let i = 0; i < 250; i++) if ((await from("1.1.1.1")).status === 429) limited++;
        assert.strictEqual(limited, 10);
        assert.strictEqual((await from("2.2.2.2")).status, 200);
    });

    it("keeps a searcher's seat past the countdown, over a socket", async function () {
        this.timeout(20_000);
        const room = await colyseus.createRoom("cyber", { label: PUBLIC });
        const ada = await join(room, "ada");
        const bo = await join(room, "bo");
        const ask = { op: "join", activity: "duel", min: 2, max: 2, countdown: 3 };
        ada.send("game-table", { ...ask, wait: true });
        await tick(3600);
        assert.ok(!ada.states.some((m: any) => m.phase === "ended"));
        assert.strictEqual(ada.states.at(-1).phase, "gathering");
        assert.strictEqual(ada.states.at(-1).open, true);
        bo.send("game-table", ask);
        await tick(TABLE_GRACE_MS + 500);
        for (const who of [ada, bo]) assert.strictEqual(who.states.at(-1).phase, "playing");
    });

    it("seats a rematch of the two who agreed, over sockets", async function () {
        this.timeout(20_000);
        const room = await colyseus.createRoom("cyber", { label: PUBLIC });
        const [ada, bo, cy] = [await join(room, "ada"), await join(room, "bo"), await join(room, "cy")];
        cy.send("game-table", { op: "sync", activity: "duel" });
        for (const who of [ada, bo]) who.send("game-table", { op: "join", activity: "duel", max: 2 });
        await tick();
        ada.send("game-table", { op: "start" });
        await tick();
        ada.send("game-table", { op: "end", result: { winner: "bo" } });
        await tick();
        const { rematch, self } = bo.states.find((m: any) => m.phase === "ended");
        assert.deepStrictEqual(rematch.wants, []);
        bo.send("game-table", { op: "rematch", table: rematch.table });
        await tick();
        assert.deepStrictEqual(ada.states.at(-1).rematch.wants, [self]);
        // The place is theirs meanwhile, and what they agree on is not cy's news.
        cy.send("game-table", { op: "join", activity: "duel", max: 2 });
        await tick();
        assert.strictEqual(cy.states.at(-1).why, "busy");
        assert.ok(!cy.states.some((m: any) => m.rematch));
        ada.send("game-table", { op: "rematch", table: rematch.table });
        await tick();
        for (const who of [ada, bo]) assert.strictEqual(who.states.at(-1).phase, "gathering");
        await tick(TABLE_GRACE_MS + 400);
        for (const who of [ada, bo]) assert.strictEqual(who.states.at(-1).phase, "playing");
        // Someone who drops while the other waits: told at once.
        ada.send("game-table", { op: "end" });
        await tick();
        const second = bo.states.filter((m: any) => m.phase === "ended").at(-1).rematch.table;
        ada.send("game-table", { op: "rematch", table: second });
        await tick();
        await bo.leave(true);
        await tick(120);
        assert.strictEqual(ada.states.at(-1).rematch.closed, "gone");
    });

    it("never writes the browser's key to a log", () => {
        assert.strictEqual(redactJoinBody({ browserKey: browser("ada") }).browserKey, "[redacted]");
    });
});
