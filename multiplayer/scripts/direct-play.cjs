// Two players of a real game build on one screen, to try by hand. Local only:
// the real room server, the real page bridge, real peer connections between
// two frames, and a made-up distance between them. From multiplayer/, with
// esbuild on NODE_PATH:
//
//   node scripts/direct-play.cjs /path/to/hotfoot/dist
//   open http://127.0.0.1:14390
//
// Not the site: no sign-in, chat, voice or avatars, and nobody else can join.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
process.env.MAX_PLAYERS = "20";
process.env.GAME_DIRECT = "1";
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

const seat = `<!doctype html><meta charset="utf-8"><style>html,body,iframe{margin:0;border:0;width:100%;height:100%;display:block;background:#111}</style>
<script src="/colyseus.js"></script><script src="/bridge.js"></script><script>
(async () => {
    const q = new URLSearchParams(location.search), guest = q.get("seat") === "guest", P = "oncyber:game:";
    // The host sits near the room. All of the distance is the guest's.
    const way = guest ? Number(q.get("way")) : 0, lean = Number(q.get("lean"));
    const up = way * (1 + lean), down = way * (1 - lean);
    const later = (ms, run) => (ms ? setTimeout(run, ms + Math.random() * ms * 0.1) : run());
    if (guest) await new Promise((r) => setTimeout(r, 1200));
    const label = "oncyber-hotfoot-party-01234567890123456789";
    const name = guest ? "Guest" : "Host";
    const room = await new Colyseus.Client(location.origin.replace("http", "ws")).joinById(q.get("room"), { label, currentSpace: label, userId: name, username: name, position: { x: 0, y: 0, z: 0 }, rotationY: 0, matchKey: "visitor-key-0123456789-" + name, avatar: "", VRM: "", token: "" });
    for (const kind of ["rtc-join", "rtc-leave"]) room.onMessage(kind, () => {});
    const frame = document.createElement("iframe");
    let roster = null, ready = false, said = "", limit = null, asked = new Map();
    const tell = (kind, data = {}) => frame.contentWindow?.postMessage({ type: P + kind, ...data }, "*");
    const trip = () => roster && { id: "table", room: q.get("room"), size: roster.members.length, self: roster.self, late: true, members: roster.members.filter((m) => m.id !== roster.self), arrived: roster.members.filter((m) => m.id !== roster.self), roster };
    const bridge = new MatchBridge((kind, data) => {
        if (kind === "roster") { roster = data.roster; return ready && tell("party", { party: trip() }); }
        if (kind === "room-time") limit = (performance.now() - asked.get(data.id)) / 2 + down / 2;
        later(down, () => tell(kind, data));
    }, undefined, async () => ({ iceServers: [] }));
    bridge.attach(room);
    addEventListener("message", (e) => {
        if (e.source !== frame.contentWindow || !String(e.data?.type).startsWith(P)) return;
        const kind = e.data.type.slice(P.length);
        if (kind === "hello") tell("identity", { name, pfp: "", avatarUrl: "", motion: false });
        else if (kind === "ready" && !ready) { ready = true; tell("self", { id: roster?.self ?? "" }); tell("enter", { arrival: { from: "direct", view: null }, trip: trip() }); }
        else if (kind === "arrival-ready") tell("entered");
        else if (kind === "match") later(up, () => bridge.send(e.data));
        else if (kind === "room-time") { asked.set(e.data.id, performance.now()); later(up, () => bridge.askTime(e.data)); }
    });
    frame.sandbox = "allow-scripts allow-pointer-lock"; frame.allow = "autoplay; gamepad";
    frame.src = "/game/index.html" + (q.get("net") === "old" ? "" : "?prediction=1");
    document.body.append(frame);
    addEventListener("focus", () => frame.focus());
    setInterval(() => {
        const link = bridge.directStats()[0];
        const line = [name, (roster?.members.length ?? 0) + " here", link?.direct ? "playing directly" : "through the room", way ? Math.round(up) + " ms up, " + Math.round(down) + " ms down" : "no delay", limit === null ? "" : "clock proven to " + limit.toFixed(1) + " ms"].filter(Boolean).join(" · ");
        if (line !== said) parent.postMessage({ line: (said = line) }, "*");
    }, 500);
})().catch((error) => parent.postMessage({ line: "Stopped: " + error.message }, "*"));
</script>`;

const http = require("node:http").createServer(async (req, res) => {
    const { pathname } = new URL(req.url, "http://local");
    const send = (type, body) => res.writeHead(200, { "content-type": type, "cache-control": "no-store", "access-control-allow-origin": "*" }).end(body);
    if (pathname === "/") return send("text/html", table);
    if (pathname === "/seat") return send("text/html", seat);
    if (pathname === "/bridge.js") return send(TYPES[".js"], client);
    if (pathname === "/colyseus.js") return send(TYPES[".js"], library);
    if (pathname === "/room" && req.method === "POST") {
        const room = await matchMaker.createRoom("cyber", { label: "oncyber-hotfoot-party-01234567890123456789" });
        return send("text/plain", room.roomId);
    }
    if (pathname.startsWith("/game/")) {
        const file = path.resolve(dist, "." + decodeURIComponent(pathname.slice(5)));
        if (file.startsWith(dist + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) return send(TYPES[path.extname(file)] ?? "application/octet-stream", fs.readFileSync(file));
    }
    res.writeHead(404).end();
});
const server = new Server({ server: http });
server.define("cyber", CyberRoom);
server.listen(port, "127.0.0.1").then(() => console.log("http://127.0.0.1:" + port));
