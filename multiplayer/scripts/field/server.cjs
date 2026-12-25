// node server.cjs /absolute/path/to/lab.html
// Private lab only. If proxied, terminate TLS and enforce access upstream.
// The proxy must preserve Host or overwrite the forwarded host and scheme.
const { randomBytes } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { createServer } = require("node:http");

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const maxBytes = 64 * 1024;
const lifetime = 5 * 60_000;
const paths = new Set(["/pair", "/join", "/answer", "/poll", "/close", "/result"]);

function sameOrigin(headers) {
    const site = headers["sec-fetch-site"];
    const host = headers["x-forwarded-host"] || headers.host;
    const scheme = headers["x-forwarded-proto"] || "http";
    return (!site || site === "same-origin") && host && (scheme === "http" || scheme === "https") && headers.origin === `${scheme}://${host}`;
}

function newCode() {
    return Array.from(randomBytes(10), (byte) => alphabet[byte & 31]).join("");
}

const newToken = () => randomBytes(32).toString("base64url");
const hasText = (value) => typeof value === "string" && value.trim().length > 0;

// Only aggregate measurements and fixed ICE categories may reach stdout.
const candidates = new Set(["host", "srflx", "prflx", "relay", "unknown"]);
const transports = new Set(["udp", "tcp", "tls", "unknown"]);
const percentiles = ["p50", "p95", "p99"];
const count = (n) => Number.isSafeInteger(n) && n >= 0;

function exactFields(value, keys) {
    return value !== null && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function validTimes({ p50, p95, p99 }) {
    return [p50, p95, p99].every(Number.isFinite) && 0 <= p50 && p50 <= p95 && p95 <= p99;
}

function validRollback(row) {
    return (
        exactFields(row, [...percentiles, "checks", "errors"]) &&
        validTimes(row) &&
        count(row.checks) &&
        row.checks > 0 &&
        count(row.errors) &&
        // A check can report both a state and an event mismatch.
        row.errors <= 2 * row.checks
    );
}

function validStream(row) {
    if (!exactFields(row, [...percentiles, "sent", "delivered", "echoed"])) return false;
    const { sent, delivered, echoed } = row;
    return [sent, delivered, echoed].every(count) && sent >= delivered && delivered >= echoed && (echoed === 0 ? percentiles.every((key) => row[key] === null) : validTimes(row));
}

function validResult(data) {
    if (data.kind === "rollback") {
        return exactFields(data, ["kind", "two", "six", "resolution"]) && Number.isFinite(data.resolution) && data.resolution > 0 && validRollback(data.two) && validRollback(data.six);
    }
    return data.kind === "network" && exactFields(data, ["kind", "local", "remote", "protocol", "relay", "input", "snapshot", "events"]) && candidates.has(data.local) && candidates.has(data.remote) && transports.has(data.protocol) && transports.has(data.relay) && [data.input, data.snapshot, data.events].every(validStream);
}

function createLabServer(html, logResult = console.log) {
    const rooms = new Map();
    // Global budget for a private test. No client addresses or cookies needed.
    let windowStart = Date.now();
    let posts = 0;

    const server = createServer(async (req, res) => {
        const path = req.url;
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (req.method === "GET" && path === "/") {
            res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
            return res.end(html);
        }
        function send(data, status = 200) {
            res.writeHead(status, { "Content-Type": "application/json" });
            res.end(JSON.stringify(data));
        }
        const fail = (status, error) => send({ error }, status);
        if (req.method !== "POST" || !paths.has(path)) return fail(404, "Unknown route");
        if (!sameOrigin(req.headers)) return fail(403, "Origin rejected");
        if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers["content-type"])) return fail(415, "Expected JSON");

        if (Date.now() - windowStart >= 10_000) {
            posts = 0;
            windowStart = Date.now();
        }
        if (++posts > 100) return fail(429, "Slow down");

        let body;
        try {
            const chunks = [];
            let bytes = 0;
            for await (const chunk of req) {
                bytes += chunk.length;
                if (bytes > maxBytes) return fail(413, "Body too large");
                chunks.push(chunk);
            }
            body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        } catch {
            return fail(400, "Invalid JSON");
        }
        if (!body || typeof body !== "object" || Array.isArray(body)) return fail(400, "Expected an object");

        if (path === "/result") {
            if (!validResult(body)) return fail(400, "Invalid result");
            logResult(JSON.stringify(body));
            return send({ ok: true });
        }

        const { offer, answer, code, token } = body;
        if (path === "/pair") {
            if (!hasText(offer)) return fail(400, "Missing offer");
            if (rooms.size >= 32) return fail(429, "Lab busy");
            let code = newCode();
            while (rooms.has(code)) code = newCode();
            const host = newToken();
            const timer = setTimeout(() => rooms.delete(code), lifetime);
            timer.unref();
            rooms.set(code, { host, timer, offer, answer: null });
            return send({ code, token: host });
        }

        const room = rooms.get(code);
        if (!room) return fail(404, "Unknown or expired code");
        if (path === "/join") {
            if (room.guest) return fail(409, "Code already used");
            room.guest = newToken();
            send({ offer: room.offer, token: room.guest });
            delete room.offer;
            return;
        }
        if (path === "/answer") {
            if (!room.guest || room.guest !== token) return fail(403, "Invalid token");
            if (!hasText(answer)) return fail(400, "Missing answer");
            if (room.answer !== null) return fail(409, "Already answered");
            room.answer = answer;
            return send({ ok: true });
        }
        if (room.host !== token) return fail(403, "Invalid token");
        if (path === "/poll") return send({ answer: room.answer });
        if (path === "/close") {
            clearTimeout(room.timer);
            rooms.delete(code);
            return send({ ok: true });
        }
    });
    server.on("close", () => {
        for (const room of rooms.values()) clearTimeout(room.timer);
        rooms.clear();
    });
    return server;
}

module.exports = { createLabServer };
if (require.main === module) {
    const html = readFileSync(process.argv[2]);
    const host = process.env.HOST || "127.0.0.1";
    const port = Number(process.env.PORT || 3000);
    createLabServer(html).listen(port, host);
}
