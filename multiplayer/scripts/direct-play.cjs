// Two players of a real game build on one screen, to try by hand. Local only:
// the real room server, the real page bridge, real peer connections between
// two frames, and a made-up distance between them. From multiplayer/, with
// esbuild on NODE_PATH:
//
//   node scripts/direct-play.cjs /path/to/hotfoot/dist
//   open http://127.0.0.1:14390
//
// One player per device: open /device on each. They meet in one room, with no
// made-up distance, and /report collects how the connection did. A phone
// needs https for direct links: put a tunnel in front of the second port,
// PLAY_GATE, which only answers under /t/<PLAY_TOKEN>/.
//
// Not the site: no sign-in, chat, voice or avatars, and nobody else can join.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
process.env.MAX_PLAYERS = "20";
process.env.GAME_DIRECT = "1";
process.env.GAME_DIRECT_STRANGERS = "direct";
require("ts-node/register/transpile-only");
const { CyberRoom } = require("../src/rooms/cyber");
require("../src/identity/worldAccess").setWorldAccessLookup(async () => ({ exists: false }));
const { Server, matchMaker } = require("colyseus");
const { buildSync } = require("esbuild");

const dist = path.resolve(process.argv[2] ?? "");
assert.ok(fs.existsSync(path.join(dist, "index.html")), "give the game's built folder");
const port = Number(process.env.PLAY_PORT || 14390);
const client = buildSync({
    stdin: { resolveDir: process.cwd(), contents: `import { MatchBridge } from "../frontend/features/games/room/gameMatch"; window.MatchBridge = MatchBridge;` },
    write: false,
    bundle: true,
    platform: "browser",
}).outputFiles[0].text;
const library = fs.readFileSync(path.join(path.dirname(require.resolve("colyseus.js/package.json")), "dist/colyseus.js"), "utf8");
const TYPES = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".glb": "model/gltf-binary", ".woff2": "font/woff2" };

const table = `<!doctype html><meta charset="utf-8"><title>HOTFOOT, two players</title>
<style>
html,body{margin:0;height:100%;background:#111;color:#eee;font:14px system-ui}
body{display:grid;grid-template-rows:auto 1fr}
form{display:flex;gap:18px;align-items:center;padding:8px 12px;flex-wrap:wrap}
label{display:flex;gap:6px;align-items:center} select{font:inherit}
main{display:grid;grid-template-columns:1fr 1fr;gap:4px;min-height:0}
section{display:grid;grid-template-rows:auto 1fr;min-height:0} iframe{border:0;width:100%;height:100%}
p{margin:0;padding:4px 12px;color:#bbb;font-variant-numeric:tabular-nums}
section:focus-within{outline:2px solid #ffc400}
</style>
<form><label>Netcode <select name="net"><option value="new">New: prediction, fair calls</option><option value="old">Today's: wait for the host</option></select></label>
<label>Distance <select name="way"><option value="0">Same room</option><option value="20">40 ms there and back</option><option value="40">80 ms there and back</option><option value="70">140 ms there and back</option></select></label>
<label>Route <select name="lean"><option value="0">Even</option><option value="0.5">Slow on the way up</option><option value="-0.5">Slow on the way down</option></select></label>
<span>Click a side to play it. Kick off "Against each other" on the left, then join in on the right. A setting starts a new room.</span></form>
<main></main>
<script>
const q = new URLSearchParams(location.search);
for (const s of document.querySelectorAll("select")) { s.value = q.get(s.name) ?? (s.name === "way" ? "40" : s.options[0].value); q.set(s.name, s.value); s.onchange = () => { q.set(s.name, s.value); location.search = q; }; }
fetch("/room", { method: "POST" }).then((r) => r.text()).then((room) => {
    for (const seat of ["host", "guest"]) {
        const box = document.createElement("section"), line = document.createElement("p"), frame = document.createElement("iframe");
        line.textContent = seat; frame.allow = "autoplay; gamepad"; frame.src = "/seat?" + new URLSearchParams({ ...Object.fromEntries(q), room, seat });
        addEventListener("message", (e) => { if (e.source === frame.contentWindow && e.data.line) line.textContent = e.data.line; });
        box.append(line, frame); document.querySelector("main").append(box);
    }
});
</script>`;

const seat = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>HOTFOOT</title><style>html,body,iframe{margin:0;border:0;width:100%;height:100%;display:block;background:#111;overflow:hidden}#line{position:fixed;z-index:1;left:50%;bottom:2px;transform:translateX(-50%);font:11px system-ui;color:#fff;background:#0008;padding:1px 8px;border-radius:8px;pointer-events:none;white-space:nowrap}</style>
<script src="colyseus.js"></script><script src="bridge.js"></script><script>
(async () => {
    const q = new URLSearchParams(location.search), guest = q.get("seat") === "guest", P = "oncyber:game:";
    const device = location.pathname.endsWith("/device"), base = new URL(".", location).href.slice(0, -1);
    let key = "visitor-key-0123456789-" + q.get("seat");
    if (device) {
        key = sessionStorage.key16 ??= "visitor-key-" + Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
        q.set("room", await (await fetch("shared-room", { method: "POST" })).text());
    }
    // The host sits near the room. All of the distance is the guest's.
    const way = guest ? Number(q.get("way")) : 0, lean = Number(q.get("lean"));
    const up = way * (1 + lean), down = way * (1 - lean);
    const later = (ms, run) => (ms ? setTimeout(run, ms + Math.random() * ms * 0.1) : run());
    if (guest) await new Promise((r) => setTimeout(r, 1200));
    const label = "oncyber-hotfoot-party-01234567890123456789";
    const name = device ? (matchMedia("(pointer:coarse)").matches ? "Phone" : "Computer") : guest ? "Guest" : "Host";
    const room = await new Colyseus.Client(base.replace("http", "ws")).joinById(q.get("room"), { label, currentSpace: label, userId: key.slice(-12), username: name, position: { x: 0, y: 0, z: 0 }, rotationY: 0, matchKey: key, avatar: "", VRM: "", token: "" });
    for (const kind of ["rtc-join", "rtc-leave"]) room.onMessage(kind, () => {});
    const frame = document.createElement("iframe");
    let roster = null, ready = false, said = "", limit = null, asked = new Map(), gaps = [], heard = 0, wasDirect = false, falls = 0, broke, opened = performance.now(), loaded = null, entered = false, played = -1e9;
    const tell = (kind, data = {}) => frame.contentWindow?.postMessage({ type: P + kind, ...data }, "*");
    const trip = () => roster && { id: "table", room: q.get("room"), size: roster.members.length, self: roster.self, late: true, members: roster.members.filter((m) => m.id !== roster.self), arrived: roster.members.filter((m) => m.id !== roster.self), roster };
    const bridge = new MatchBridge((kind, data) => {
        if (kind === "match" && data.data?.[2]?.[0] === "s") { const t = (played = performance.now()); if (heard) gaps.push(t - heard); heard = t; }
        if (kind === "roster") { roster = data.roster; return ready && tell("party", { party: trip() }); }
        if (kind === "room-time") limit = (performance.now() - asked.get(data.id)) / 2 + down / 2;
        later(down, () => tell(kind, data));
    }, undefined, async () => ({ iceServers: device ? [{ urls: ["stun:stun1.l.google.com:19302", "stun:stun2.l.google.com:19302"] }] : [] }));
    bridge.attach(room);
    addEventListener("message", (e) => {
        if (e.source === frame.contentWindow && device && e.data?.pace)
            return void fetch("report", { method: "POST", body: JSON.stringify({ name, at: performance.now() - played < 2000 ? "match" : entered ? "court" : "loading", loaded, ...e.data.pace, webgl: frame.src.includes("&webgl"), phone: /iPhone|iPad/.test(navigator.userAgent) }), keepalive: true }).catch(() => {});
        if (e.source !== frame.contentWindow || !String(e.data?.type).startsWith(P)) return;
        const kind = e.data.type.slice(P.length);
        // What stopped the game, and on what, since a phone has no console here.
        if (kind === "error" || (kind === "health" && e.data.message && !/MetaMask/.test(e.data.message))) {
            broke ??= String(e.data.message).slice(0, 120);
            fetch("report", { method: "POST", body: JSON.stringify({ name, broke: { ...e.data, type: kind, stack: String(e.data.stack ?? "").slice(0, 700) }, agent: navigator.userAgent, webgpu: !!navigator.gpu }) }).catch(() => {});
        }
        if (kind === "hello") { tell("identity", { name, pfp: "", avatarUrl: "", motion: false }); edges(); }
        else if (kind === "ready" && !ready) { ready = true; tell("self", { id: roster?.self ?? "" }); tell("enter", { arrival: { from: "direct", view: null }, trip: trip() }); }
        else if (kind === "arrival-ready") { tell("entered"); entered = true; loaded ??= Math.round(performance.now() - opened); }
        else if (kind === "match") { if (e.data.data?.[2]?.[0] === "s") played = performance.now(); later(up, () => bridge.send(e.data)); }
        else if (kind === "room-time") { asked.set(e.data.id, performance.now()); later(up, () => bridge.askTime(e.data)); }
    });
    frame.sandbox = "allow-scripts allow-pointer-lock"; frame.allow = "autoplay; gamepad";
    frame.src = "game/index.html" + (["old", "today"].includes(q.get("net")) ? "?prediction=0" : "?prediction=1") + (q.has("webgl") || (device && !q.has("webgpu") && /iPhone|iPad/.test(navigator.userAgent)) ? "&webgl" : "");
    document.body.append(frame);
    // What the phone keeps for itself, as the site tells a game.
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
    document.body.append(probe);
    function edges() {
        const at = getComputedStyle(probe), px = (edge) => Math.ceil(parseFloat(at["padding" + edge]) || 0);
        tell("safe-area", { insets: { top: px("Top"), right: px("Right"), bottom: px("Bottom"), left: px("Left") }, width: innerWidth, height: innerHeight });
    }
    addEventListener("resize", () => { edges(); setTimeout(edges, 400); });
    addEventListener("focus", () => frame.focus());
    // Pictures from the player running the match: how evenly they arrive.
    const strip = document.createElement("div"); strip.id = "line"; if (device) document.body.append(strip);
    let since = performance.now();
    function watch(link) {
        if (wasDirect && !link?.direct) falls++;
        wasDirect = !!link?.direct;
        strip.textContent = [name, ...(broke ? ["stopped: " + broke] : []), roster?.online === false ? "room lost" : (roster?.members.filter((m) => m.state === "here").length ?? 0) + " here", !link ? "waiting for the other device" : link.direct ? "direct, " + Math.round(link.rtt) + " ms" : "through the server"].join(" · ");
        const now = performance.now();
        if (now - since < 5000) return;
        const sorted = gaps.splice(0).sort((a, b) => a - b), at = (p) => sorted.length ? Math.round(sorted[Math.ceil(p * sorted.length) - 1]) : null;
        fetch("report", { method: "POST", body: JSON.stringify({ name, runs: roster?.host === roster?.self, net: q.get("net") ?? "new", direct: wasDirect, falls, rtt: link ? Math.round(link.rtt) : null, pictures: sorted.length, gap50: at(0.5), gap95: at(0.95), gapMax: at(1), hidden: document.hidden, clock: limit && Math.round(limit) }), keepalive: true }).catch(() => {});
        since = now;
    }
    setInterval(() => {
        const link = bridge.directStats()[0];
        const line = [name, (roster?.members.length ?? 0) + " here", link?.direct ? "playing directly" : "through the room", way ? Math.round(up) + " ms up, " + Math.round(down) + " ms down" : "no delay", limit === null ? "" : "clock proven to " + limit.toFixed(1) + " ms"].filter(Boolean).join(" · ");
        if (device) return watch(link);
        if (line !== said) parent.postMessage({ line: (said = line) }, "*");
    }, 500);
})().catch((error) => { parent.postMessage({ line: "Stopped: " + error.message }, "*"); if (parent === window) document.body.textContent = "Stopped: " + error.message; });
</script>`;

// Goes into the game's own page, which this one cannot look into: how long
// from one picture to the next, how much of it is the game's own work, and
// how large it draws.
const pace = `<script>(() => {
    const every = [], work = [], { port1, port2 } = new MessageChannel();
    let last = 0, began = 0, since = performance.now();
    port1.onmessage = () => began && (work.push(performance.now() - began), (began = 0));
    const at = (list, p) => list.length ? Math.round(list[Math.ceil(p * list.length) - 1] * 10) / 10 : null;
    const spread = (list) => (list.sort((a, b) => a - b), [at(list, 0.5), at(list, 0.95), at(list, 1)]);
    document.addEventListener("visibilitychange", () => (last = 0));
    requestAnimationFrame(function frame() {
        requestAnimationFrame(frame);
        const now = performance.now();
        if (last) every.push(now - last);
        last = began = now;
        port2.postMessage(0);
        if (now - since < 5000) return;
        const canvas = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
        parent.postMessage({ pace: { frames: every.length, frame: spread(every), work: spread(work), canvas: canvas ? [canvas.width, canvas.height] : null, page: [innerWidth, innerHeight, devicePixelRatio] } }, "*");
        every.length = work.length = 0;
        since = now;
    });
})()</script>`;

// Everybody at /device meets here. A new room once the last one is gone.
let shared;
async function sharedRoom() {
    const now = shared && (await matchMaker.query({ roomId: await shared }));
    if (!now?.length) shared = matchMaker.createRoom("cyber", { label: "oncyber-hotfoot-party-01234567890123456789" }).then((room) => room.roomId);
    return shared;
}

const http = require("node:http").createServer(async (req, res) => {
    const { pathname } = new URL(req.url, "http://local");
    const send = (type, body) => res.writeHead(200, { "content-type": type, "cache-control": "no-store", "access-control-allow-origin": "*" }).end(body);
    if (pathname === "/") return send("text/html", table);
    if (pathname === "/seat" || pathname === "/device") return send("text/html", seat);
    if (pathname === "/bridge.js") return send(TYPES[".js"], client);
    if (pathname === "/colyseus.js") return send(TYPES[".js"], library);
    if (pathname === "/room" && req.method === "POST") {
        const room = await matchMaker.createRoom("cyber", { label: "oncyber-hotfoot-party-01234567890123456789" });
        return send("text/plain", room.roomId);
    }
    if (pathname === "/shared-room" && req.method === "POST") return send("text/plain", await sharedRoom());
    if (pathname === "/report" && req.method === "POST") {
        let body = "";
        for await (const part of req) if ((body += part).length > 2000) return res.writeHead(413).end();
        try {
            console.log(new Date().toISOString().slice(11, 19), JSON.stringify(JSON.parse(body)));
        } catch {}
        return res.writeHead(204).end();
    }
    if (pathname.startsWith("/game/")) {
        const file = path.resolve(dist, "." + decodeURIComponent(pathname.slice(5)));
        if (file.startsWith(dist + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
            const body = fs.readFileSync(file);
            return send(TYPES[path.extname(file)] ?? "application/octet-stream", pathname === "/game/index.html" ? String(body).replace("<head>", () => "<head>" + pace) : body);
        }
    }
    res.writeHead(404).end();
});
const server = new Server({ server: http });
server.define("cyber", CyberRoom);
server.listen(port, "127.0.0.1").then(() => console.log("http://127.0.0.1:" + port));

// The only way in from outside: the token in the path, or nothing. Headers
// cannot carry it, since the game's sandboxed frame sends no cookies.
const token = process.env.PLAY_TOKEN,
    gate = Number(process.env.PLAY_GATE || 0);
if (gate) {
    assert.match(token ?? "", /^[A-Za-z0-9_-]{24,}$/, "PLAY_TOKEN: 24 characters or more");
    const { request, createServer } = require("node:http");
    const prefix = "/t/" + token;
    const inside = (req) => (req.url.startsWith(prefix + "/") ? req.url.slice(prefix.length) : null);
    const onward = (req, url) => request({ host: "127.0.0.1", port, method: req.method, path: url, headers: req.headers });
    const front = createServer((req, res) => {
        const url = inside(req);
        if (!url || url === "/" || url.startsWith("/room")) return res.writeHead(404).end();
        const out = onward(req, url);
        out.on("response", (answer) => {
            res.writeHead(answer.statusCode, { ...answer.headers, "referrer-policy": "no-referrer", "x-robots-tag": "noindex" });
            answer.pipe(res);
        });
        out.on("error", () => res.destroy());
        req.pipe(out);
    });
    front.on("upgrade", (req, socket, head) => {
        const url = inside(req);
        if (!url) return socket.destroy();
        const out = onward(req, url);
        out.on("upgrade", (answer, other, first) => {
            socket.write(
                "HTTP/1.1 101 Switching Protocols\r\n" +
                    Object.entries(answer.headers)
                        .map(([k, v]) => k + ": " + v + "\r\n")
                        .join("") +
                    "\r\n"
            );
            if (first.length) socket.write(first);
            if (head.length) other.write(head);
            socket.pipe(other).pipe(socket);
            for (const [one, two] of [
                [socket, other],
                [other, socket],
            ])
                one.on("error", () => two.destroy()).on("close", () => two.destroy());
        });
        out.on("response", () => socket.destroy());
        out.on("error", () => socket.destroy());
        out.end();
    });
    front.listen(gate, "127.0.0.1", () => console.log("Gate on " + gate));
}
