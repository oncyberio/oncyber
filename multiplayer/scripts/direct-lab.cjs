// Run from multiplayer/ with playwright + esbuild available on NODE_PATH.
// Local Colyseus. Host ICE by default, or relay-only with LAB_TURN JSON.
const assert = require("node:assert/strict");
process.env.MAX_PLAYERS = "200";
process.env.GAME_DIRECT = "1";
// The lab has no TURN to issue, only the one LAB_TURN names.
process.env.GAME_DIRECT_STRANGERS = "direct";
require("ts-node/register/transpile-only");
const { CyberRoom } = require("../src/rooms/cyber");
require("../src/identity/worldAccess").setWorldAccessLookup(async () => ({
    exists: false,
}));
const { ColyseusTestServer } = require("@colyseus/testing");
const { Server } = require("colyseus");
const { chromium } = require("playwright");
const { buildSync } = require("esbuild");
const port = Number(process.env.LAB_PORT || 2597);
const url = "http://127.0.0.1:" + port;
const native = process.env.LAB_NODE === "1";
const fixture = process.env.LAB_HOTFOOT;
const script =
    fixture &&
    buildSync({
        entryPoints: ["scripts/direct-frame.ts"],
        alias: {
            fixture,
            "lab-sdk": process.env.LAB_PINNED ? fixture + "/node_modules/oncyber/sdk/games/runtime/src" : require("path").resolve("../games/runtime/src"),
        },
        write: false,
        bundle: true,
        platform: "browser",
    }).outputFiles[0].text;
const client = buildSync({
    stdin: {
        resolveDir: process.cwd(),
        contents: `
            import { MatchBridge } from "../frontend/features/games/room/gameMatch";
            import { TablesBridge } from "../frontend/features/games/room/gameTables";
            Object.assign(window, { MatchBridge, TablesBridge });
        `,
    },
    write: false,
    bundle: true,
    platform: "browser",
}).outputFiles[0].text;

async function trial(server, browser, n, mode, mobile) {
    const table = mode === "tables";
    const label = table ? "oncyber-luna-luna-1987-social-v1" : "oncyber-hotfoot-party-01234567890123456789";
    const room = await server.createRoom("cyber", { label });
    const options = {
        n,
        mode,
        table,
        label,
        game: !!fixture,
        wan: mode !== "relay" && process.env.LAB_WAN === "1",
        rolling: mode !== "relay" && process.env.LAB_ROLLING === "1",
        phaseClock: mode !== "relay" && process.env.LAB_PHASE === "1",
        stall: mode === "direct" && process.env.LAB_STALL === "1",
        uneven: Number(process.env.LAB_UNEVEN || 0),
        id: room.roomId,
        turn: process.env.LAB_TURN ? JSON.parse(process.env.LAB_TURN) : null,
        endpoint: url.replace("http", "ws"),
    };
    const exercise = async ({ n, mode, table, label, id, turn, endpoint, game, phaseClock, wan, rolling, stall, uneven }) => {
        const frames = [],
            done = [];
        let compactPackets = 0;
        const ports = [],
            rtc = [],
            sockets = [];
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const Native = RTCPeerConnection;
        globalThis.RTCPeerConnection = class extends Native {
            constructor(config) {
                super(config);
                rtc.push(this);
            }
        };
        let stepIndex = 0,
            suppressed = 0;
        let targeted = 0,
            roomDeliveries = 0,
            roomJsonBytes = 0,
            sent = 0,
            signals = 0,
            delivered = 0,
            errors = 0,
            phase = "start";
        const times = [],
            members = [],
            arrivals = [];
        const start = performance.now();
        for (let i = 0; i < n; i++) {
            const userId = "client" + i;
            const room = await new Colyseus.Client(endpoint).joinById(id, {
                label,
                currentSpace: label,
                userId,
                username: userId,
                position: { x: 0, y: 0, z: 0 },
                rotationY: 0,
                matchKey: "visitor-key-0123456789-" + i,
                avatar: "",
                VRM: "",
                token: "",
            });
            room.onMessage("rtc-join", () => {});
            room.onMessage("rtc-leave", () => {});
            if (game)
                room.onMessage("game-match", (message) => {
                    roomDeliveries++;
                    roomJsonBytes += new TextEncoder().encode(JSON.stringify(message)).length;
                });
            sockets.push(room);
            const send = room.send.bind(room);
            room.send = (kind, msg) => {
                if (kind === "game-match" || kind === "game-table-data") sent++;
                if (kind.endsWith("-rtc")) signals++;
                // LAB_UNEVEN: the odd ones reach the room slowly (ms), and hear
                // it at once. The room's time must still keep its limit.
                if (uneven && i % 2 && msg.kind === "ping") setTimeout(send, uneven, kind, msg);
                else send(kind, msg);
            };
            const ice =
                mode === "relay" || mode === "prediction" || (mode === "mixed" && i === 0)
                    ? undefined
                    : async () =>
                          mode === "blocked"
                              ? { iceTransportPolicy: "relay", iceServers: [] }
                              : turn
                              ? {
                                    iceTransportPolicy: "relay",
                                    iceServers: [turn],
                                }
                              : { iceServers: [] };
            const bridge = new (table ? TablesBridge : MatchBridge)(
                (kind, body) => {
                    if (kind === "roster") members[i] = body.roster;
                    if (kind === "table" && body.state.self) members[i] = body.state;
                    if (game && frames[i]) {
                        // Exercise a burst of missing pictures near a press.
                        // Leave inputs, critical events and RTC probes intact.
                        if (stall && stepIndex >= 337 && stepIndex < 355 && kind === "match" && body.data?.[2]?.[0] === "s") {
                            suppressed++;
                            return;
                        }
                        frames[i].contentWindow.postMessage({ type: "oncyber:game:" + kind, ...body }, "*");
                        return;
                    }
                    if (kind !== "match" && kind !== "table-data") return;
                    const [seq, type, [source, ts, round]] = body.data;
                    const expected = members[source]?.self;
                    if (expected !== body.from || source === i || (table && source % 2 !== i % 2)) errors++;
                    if (round !== phase) return;
                    delivered++;
                    arrivals.push([source, i, seq]);
                    times.push(performance.now() - ts);
                },
                undefined,
                ice
            );
            bridge.attach(room);
            if (table)
                bridge.request({
                    op: "join",
                    activity: i % 2 ? "boats" : "balloon",
                    min: 2,
                    max: 8,
                    countdown: 15,
                });
            ports.push(bridge);
        }
        const direct = mode === "direct" || table;
        const links = table ? n / 2 - 1 : n - 1;
        const connected = () => ports.every((p) => p.directStats().filter((x) => x.direct).length === links);
        while (performance.now() - start < 15000 && (members.filter(Boolean).length < n || (direct && !connected()))) await sleep(30);
        if (direct && !connected())
            throw Error(
                JSON.stringify({
                    stats: ports.map((p) => p.directStats()),
                    signals,
                    pcs: rtc.map((p) => [p.connectionState, p.iceConnectionState, p.signalingState, p.localDescription?.sdp.match(/a=candidate/g)?.length, p.remoteDescription?.sdp.match(/a=candidate/g)?.length]),
                })
            );
        const setup = performance.now() - start;
        // Count both endpoints. Never retain candidate addresses, SDP,
        // IDs or credentials. Some native stacks omit data-channel stats.
        async function measure() {
            const paths = {};
            let bytes = 0,
                channels = 0,
                payload = 0;
            await Promise.all(
                rtc.map(async (pc) => {
                    if (pc.connectionState !== "connected") return;
                    const report = await pc.getStats();
                    for (const row of report.values()) {
                        if (row.type === "data-channel") {
                            channels++;
                            payload += row.bytesSent || 0;
                        }
                        if (row.type !== "transport" || !row.selectedCandidatePairId) continue;
                        const pair = report.get(row.selectedCandidatePairId);
                        const local = report.get(pair?.localCandidateId);
                        const remote = report.get(pair?.remoteCandidateId);
                        const path = [local?.candidateType, remote?.candidateType, local?.protocol, local?.relayProtocol].filter(Boolean).join("/");
                        paths[path || "unknown"] = (paths[path || "unknown"] || 0) + 1;
                        bytes += row.bytesSent || 0;
                    }
                })
            );
            return { paths, bytes, channels, payload };
        }
        const before = await measure();
        async function traffic() {
            const after = await measure();
            return {
                paths: after.paths,
                setupBytes: before.bytes,
                transportBytes: after.bytes - before.bytes,
                channelBytes: after.channels ? after.payload - before.payload : null,
            };
        }
        if (game) {
            const prefix = "oncyber:game:";
            addEventListener("message", (e) => {
                const i = frames.findIndex((f) => e.source === f.contentWindow);
                if (i < 0 || e.origin !== "null") return;
                if (e.data.type === prefix + "match") {
                    if (e.data.to) targeted++;
                    if (e.data.data?.[2]?.[0] === "u") compactPackets++;
                    if (!ports[i].send(e.data)) errors++;
                }
                if (e.data.type === prefix + "room-time") ports[i].askTime(e.data);
                if (e.data.type === "lab-done") done.push(e.data);
            });
            await Promise.all(
                ports.map(
                    (_, i) =>
                        new Promise((resolve) => {
                            const frame = document.createElement("iframe");
                            frames[i] = frame;
                            frame.sandbox = "allow-scripts";
                            frame.onload = resolve;
                            frame.src = mode === "relay" ? "/frame" : "/frame?predict" + (phaseClock ? "&phase" : "") + (wan ? "&wan" : "") + (rolling ? "&rolling" : "");
                            document.body.appendChild(frame);
                        })
                )
            );
            for (const [i, frame] of frames.entries())
                frame.contentWindow.postMessage(
                    {
                        type: prefix + "party",
                        party: {
                            id: "lab",
                            members: members[i].members.filter((m) => m.id !== members[i].self),
                            roster: members[i],
                        },
                    },
                    "*"
                );
            let clock = performance.now();
            let minReady = direct ? n * (n - 1) : 0,
                maxPeerRtt = 0,
                maxStallMs = 0;
            for (let i = 0; i < 390; i++) {
                stepIndex = i;
                maxStallMs = Math.max(maxStallMs, performance.now() - clock);
                if (direct && i % 15 === 0) {
                    const peers = ports.flatMap((p) => p.directStats());
                    minReady = Math.min(minReady, peers.filter((p) => p.direct).length);
                    maxPeerRtt = Math.max(maxPeerRtt, ...peers.map((p) => p.rtt));
                }
                for (const frame of frames) frame.contentWindow.postMessage({ type: "lab-step" }, "*");
                // Drop wall time when the lab itself stalls. Never inject
                // an unbounded burst of old frames to catch up.
                clock = Math.max(performance.now(), clock + 1000 / 60);
                await sleep(Math.max(1, clock - performance.now()));
            }
            await sleep(250);
            const usage = await traffic();
            ports.forEach((p) => p.dispose());
            await Promise.all(sockets.map((s) => s.leave()));
            return {
                n,
                mode,
                phaseClock,
                wan,
                rolling,
                compactPackets,
                suppressed,
                minReady,
                maxPeerRtt,
                maxStallMs,
                turn: !!turn && direct,
                setup,
                sent,
                targeted,
                roomDeliveries,
                roomJsonBytes,
                usage,
                errors,
                elapsed: performance.now() - start,
                done,
            };
        }
        let seq = 0;
        function step(type = 0) {
            seq++;
            ports.forEach((port, i) => {
                const msg = {
                    data: [seq, type, [i, performance.now(), phase]],
                };
                if (!(table ? port.data(msg) : port.send(msg))) errors++;
            });
        }
        phase = "run";
        for (let tick = 0; tick < 30; tick++) {
            step(tick % 10 === 0 && !table ? 1 : 0);
            await sleep(35);
        }
        const drain = async (count) => {
            const end = performance.now() + 2500;
            while (delivered < count && performance.now() < end) await sleep(10);
            await sleep(50);
        };
        await drain(n * links * 30);
        const expected = n * links * 30;
        const unique = new Set(arrivals.map((a) => a.join("/"))).size;
        times.sort((a, b) => a - b);
        const summary = {
            n,
            mode,
            turn: !!turn && direct,
            mobileEmulation: globalThis.matchMedia?.("(pointer:coarse)").matches ?? false,
            setup,
            signals,
            sent,
            delivered,
            expected,
            unique,
            connections: rtc.length / 2,
            ms: [0.5, 0.95, 0.99].map((q) => times[Math.ceil(times.length * q) - 1]),
            heap: performance.memory?.usedJSHeapSize,
            usage: await traffic(),
        };
        if (direct && !table && n === 2) {
            phase = "outage";
            ports.forEach((p) => p.attach(null, true));
            delivered = 0;
            step();
            step(1);
            await drain(4);
            summary.outage = delivered;
            ports.forEach((p, i) => p.attach(sockets[i]));
        } else if (direct) {
            phase = "fallback";
            rtc[0].close();
            await sleep(400);
            delivered = 0;
            const baseline = sent;
            step();
            await drain(n * links);
            summary.fallback = { sent: sent - baseline, delivered };
        }
        ports.forEach((p) => p.dispose());
        await Promise.all(sockets.map((s) => s.leave()));
        globalThis.RTCPeerConnection = Native;
        return { ...summary, errors };
    };
    let result;
    if (native) {
        Object.assign(
            globalThis,
            {
                Colyseus: require("colyseus.js"),
                RTCPeerConnection: require("@roamhq/wrtc").RTCPeerConnection,
            },
            require("../../frontend/features/games/room/gameMatch.ts"),
            require("../../frontend/features/games/room/gameTables.ts")
        );
        result = await exercise(options);
    } else {
        const page = await browser.newPage(
            mobile
                ? {
                      isMobile: true,
                      hasTouch: true,
                      viewport: { width: 390, height: 844 },
                  }
                : {}
        );
        await page.goto(url + "/lab");
        page.on("pageerror", (error) => console.error(error));
        page.on("console", (msg) => {
            if (msg.type() === "error" && !msg.text().includes("404")) console.error(msg.text().replace(/sessionId=\w+/g, "redacted"));
        });
        await page.addScriptTag({
            path: "../node_modules/colyseus.js/dist/colyseus.js",
        });
        await page.addScriptTag({ content: client });
        result = await page.evaluate(exercise, options);
        await page.close();
    }
    // Judge the frames against each other: they share one browser's origin,
    // while Node's differs from it by a few tenths of a millisecond.
    const steps = new Map();
    for (const p of result.done ?? []) {
        for (const [step, off, error] of p.clocks) steps.set(step, [...(steps.get(step) ?? []), [off, error]]);
        const { timeOrigin } = require("node:perf_hooks").performance;
        const past = p.clocks.map(([, off, error]) => Math.abs(off + timeOrigin) - error);
        p.clock = { readings: past.length, error: p.clocks.at(-1)?.[2], past: Math.max(...past) };
        delete p.clocks;
    }
    // Every true offset is inside its range, so every two ranges meet.
    result.clockPast = Math.max(...[...steps.values()].map((all) => Math.max(...all.map(([off, e]) => off - e)) - Math.min(...all.map(([off, e]) => off + e))));
    console.log(JSON.stringify(result));

    assert.equal(result.errors, 0);
    if (fixture) {
        assert.equal(result.done.length, n);
        assert.equal(result.compactPackets > 0, options.wan);
        assert.equal(result.done.filter((p) => p.host).length, 1);
        if (mode === "direct") {
            if (options.stall) assert.ok(result.suppressed > 0);
            assert.equal(result.sent, 0);
            assert.equal(result.roomDeliveries, 0);
        }
        for (const p of result.done) {
            assert.equal(p.seats, n);
            assert.equal(p.dropped, 0);
            if (options.phaseClock) assert.ok(p.clock.readings > 300 && p.clock.past < 1 && result.clockPast <= 0);
            assert.ok(p.onset >= 0);
            if (mode !== "relay") assert.ok(p.onset <= 1);
        }
        return;
    }
    assert.equal(result.unique, result.expected);
    assert.equal(result.delivered, result.expected);
    assert.equal(result.sent, mode === "direct" || table ? 0 : n * 30);
    if (result.outage !== undefined) assert.equal(result.outage, 4);
    if (result.fallback) {
        assert.ok(result.fallback.sent > 0);
        assert.equal(result.fallback.delivered, result.expected / 30);
    }
}
async function main() {
    const http = require("node:http").createServer((req, res) => {
        if (script && req.url.startsWith("/frame")) {
            res.setHeader("content-type", "text/html");
            res.end('<script src="/game.js"></script>');
        } else if (script && req.url === "/game.js") {
            res.setHeader("content-type", "application/javascript");
            res.end(script);
        } else if (req.url === "/lab") res.end("<!doctype html>");
        else res.writeHead(404).end();
    });
    const server = new Server({ server: http });
    server.define("cyber", CyberRoom);
    await server.listen(port, "127.0.0.1");
    const lab = new ColyseusTestServer(server);
    const browser = native
        ? null
        : await chromium.launch({
              executablePath: process.env.CHROMIUM,
              args: ["--enable-precise-memory-info"],
          });
    try {
        if (fixture) {
            assert.ok(!native);
            const modes = process.env.LAB_MODES ? process.env.LAB_MODES.split(",") : process.env.LAB_STALL === "1" ? ["direct"] : ["relay", "prediction", "direct"];
            for (const n of [2, 6]) for (const mode of modes) await trial(lab, browser, n, mode, false);
            return;
        }
        for (const n of process.env.LAB_BLOCKED ? [] : [2, 4, 8]) {
            await trial(lab, browser, n, "relay", false);
            await trial(lab, browser, n, "direct", false);
        }
        for (const mode of process.env.LAB_BLOCKED ? ["mixed", "blocked"] : native ? ["mixed", "tables"] : ["mixed", "blocked", "direct", "tables"]) await trial(lab, browser, mode === "tables" ? 4 : 2, mode, true);
    } finally {
        await browser?.close();
        await lab.shutdown();
    }
}
main().then(
    () => process.exit(0),
    (error) => {
        console.error(error);
        process.exit(1);
    }
);
