import assert from "assert";
import { createServer } from "http";
import { AddressInfo } from "net";
import express from "express";
import { ServerMetrics, releaseTag } from "../src/metrics";
import { arenaMetrics, initializeExpress } from "../src/express";

/** What may be in a line: totals and the build. Anything new is looked at. */
const FIELDS = ["service", "release", "region", "uptimeSeconds", "windowSeconds", "cpuPercent", "rssMb", "heapMb", "loopDelayMs", "players", "rooms", "peakPlayers", "peakPlayersSinceStart"];

describe("server metrics", () => {
    it("names the build from Fly's image, and never guesses", () => {
        assert.strictEqual(releaseTag({ FLY_IMAGE_REF: "registry.fly.io/oncyber-arena:deployment-01KDE" }), "deployment-01KDE");
        assert.strictEqual(releaseTag({ RELEASE_TAG: "abc123", FLY_IMAGE_REF: "x:y" }), "abc123");
        for (const RELEASE_TAG of [undefined, "", "a b", "<x>"]) assert.strictEqual(releaseTag({ RELEASE_TAG }), "unknown");
    });

    it("writes one line a minute, with the peak between, and little when empty", async () => {
        // The class under its own timers, without waiting minutes for them.
        const lines: string[] = [];
        let players = 3;
        const metrics: any = new ServerMetrics("arena", () => ({ players, rooms: 1 }), { write: (line) => lines.push(line), env: { RELEASE_TAG: "r1" } });
        await metrics.sample();
        players = 40;
        await metrics.sample();
        players = 2;
        await metrics.minute();
        const line = JSON.parse(lines[0].replace(/^\[metrics\] /, ""));
        assert.deepStrictEqual(Object.keys(line).sort(), [...FIELDS].sort());
        assert.deepStrictEqual([line.players, line.peakPlayers, line.release], [2, 40, "r1"]);
        assert.ok(line.rssMb > 1 && line.cpuPercent >= 0);
        // Each minute's peak starts from who is still here.
        await metrics.minute();
        assert.strictEqual(JSON.parse(lines[1].slice(10)).peakPlayers, 2);
        assert.strictEqual((await metrics.read()).now.peakPlayersSinceStart, 40);
        players = 0;
        await metrics.minute();
        lines.length = 0;
        for (let i = 0; i < 30; i++) await metrics.minute();
        assert.strictEqual(lines.length, 2);
    });

    it("answers over http only behind the monitor's password", async () => {
        const app = express();
        const original = process.env.MONITOR_PASSWORD;
        process.env.MONITOR_PASSWORD = "monitor test";
        initializeExpress(app);
        const server = createServer(app).listen(0, "127.0.0.1");
        await new Promise((resolve) => server.once("listening", resolve));
        const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/cyber-h/metrics`;
        const get = (password?: string) => (globalThis as any).fetch(url, { headers: password === undefined ? {} : { Authorization: "Basic " + Buffer.from("admin:" + password).toString("base64") } });
        const load = (arenaMetrics as any).load;
        (arenaMetrics as any).load = () => ({ players: 5, rooms: 2 });
        try {
            assert.strictEqual((await get()).status, 401);
            assert.strictEqual((await get("wrong")).status, 401);
            const response = await get("monitor test");
            assert.strictEqual(response.status, 200);
            assert.strictEqual(response.headers.get("cache-control"), "no-store");
            const { now } = await response.json();
            assert.deepStrictEqual(Object.keys(now).sort(), [...FIELDS].sort());
            assert.strictEqual(now.players, 5);
            // No password set: no such page, not an open one.
            delete process.env.MONITOR_PASSWORD;
            assert.strictEqual((await get("undefined")).status, 404);
        } finally {
            (arenaMetrics as any).load = load;
            if (original === undefined) delete process.env.MONITOR_PASSWORD;
            else process.env.MONITOR_PASSWORD = original;
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
