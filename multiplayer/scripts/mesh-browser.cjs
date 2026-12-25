// Local laboratory only. Use node -r ts-node/register/transpile-only.
// LAB_TURN (optional) is a local test RTCIceServer JSON, never logged.
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { randomUUID } = require("node:crypto");
const { Server } = require("ws");
const { chromium } = require("playwright");
const { buildSync } = require("esbuild");
const { WorldGateway } = require("../src/world/gateway");
const { createSharedWorld } = require("../src/world/shared");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const n = Number(process.env.LAB_PEERS || 4);
assert(Number.isInteger(n) && n >= 2 && n <= 8);
const turn = process.env.LAB_TURN ? JSON.parse(process.env.LAB_TURN) : undefined;
process.env.LOBBY_MESH = "1";
const shared = createSharedWorld(n);
const gateway = new WorldGateway({
    shared,
    owner: 0,
    roomId: "test",
    region: "loopback",
    epoch: 1,
    post(m) {
        if (m.type === "relay") for (const to of m.to) gateway.deliver(m.from, to, m.event, m.data);
    },
});
const src = buildSync({ entryPoints: [__dirname + "/mesh-client.ts"], bundle: true, write: false, logLevel: "silent" }).outputFiles[0].text;
const server = createServer((req, res) => {
    res.setHeader("Content-Type", "text/html");
    res.end("<!doctype html><title>Local lobby motion check</title>");
});
const wss = new Server({ noServer: true, maxPayload: 16384 });
const clients = [];
let origin;
server.on("upgrade", (req, socket, head) => {
    if (req.headers.origin !== origin || req.url !== "/lab") return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => {
        let id;
        ws.on("close", () => {
            if (id) gateway.disconnect(id);
        });
        ws.on("message", async (raw, binary) => {
            if (typeof binary === "boolean" ? binary : typeof raw !== "string") return id && gateway.receiveDatagram(id, raw);
            const { type, data } = JSON.parse(raw.toString());
            if (!id && type === "session") {
                id = await gateway.accept(data.token, {
                    sendControl(type, data) {
                        ws.send(JSON.stringify({ type, data }));
                        return true;
                    },
                    sendDatagram(bytes) {
                        ws.send(bytes, { binary: true });
                        return true;
                    },
                    bufferedAmount: () => ws.bufferedAmount,
                    close: () => ws.close(),
                });
                if (!id) return ws.close();
                const c = gateway.sessions.get(id);
                Object.assign(c.pose, { x: Number(id), z: 0 });
                gateway.shared.write(c.pose);
            } else if (id) gateway.receiveControl(id, type, data);
        });
    });
});
async function run() {
    await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
    origin = "http://127.0.0.1:" + server.address().port;
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
    let errors = 0;
    try {
        gateway.start();
        for (let id = 1; id <= n; id++) {
            const p = await browser.newPage();
            p.on("pageerror", () => {
                errors++;
            });
            await p.goto(origin);
            await p.addScriptTag({ content: src });
            const token = randomUUID();
            gateway.reserve({ id, slot: id - 1, owner: 0, expires: Date.now() + 5000, token, profile: { sessionId: String(id), userId: "", username: "test", avatar: "", VRM: "", scale: 1 } });
            await p.evaluate((options) => window.begin(options), { id: String(id), token, turn });
            clients.push(p);
        }
        const snapshot = () => Promise.all(clients.map((p) => p.evaluate(() => window.statusReport())));
        const until = Date.now() + 18000;
        let ready = false;
        while (Date.now() < until) {
            await sleep(450);
            if ((await snapshot()).every((c) => c.healthy === n - 1)) {
                ready = true;
                break;
            }
        }
        const start = await snapshot();
        await sleep(3300);
        const live = await snapshot();
        await clients[0].evaluate(() => window.suspend());
        await sleep(1800);
        const fallback = await snapshot();
        const delta = (key, after, before) => after.map((row, i) => row[key] - before[i][key]);
        console.log(JSON.stringify({ n, engine: browser.version(), icePolicy: turn ? "relay-only" : "host-only", errors, ready, live, healthyWindow: { poses: delta("poses", live, start), peerFrames: delta("received", live, start), previewSamples: delta("used", live, start) }, suspended: { links: fallback.map((c) => c.links), poses: delta("poses", fallback, live), previewSamples: delta("used", fallback, live) } }));
        assert.equal(errors, 0);
        assert(ready && live.every((c, i) => c.healthy === n - 1 && c.used > start[i].used && c.received > start[i].received));
        assert(fallback[0].links === 0 && fallback.slice(1).every((c) => c.links === n - 2));
        assert(fallback[0].poses - live[0].poses > 20 * (n - 1));
    } finally {
        gateway.stop();
        await browser.close();
    }
}
run()
    .catch((e) => {
        console.error(e.message);
        process.exitCode = 1;
    })
    .finally(() => {
        for (const ws of wss.clients) ws.terminate();
        wss.close();
        server.close();
    });
