import { createMatch } from "fixture/src/match.js";
import { STEP, step } from "fixture/src/rules/step.js";
import { idle } from "fixture/src/rules/state.js";
import { dealCrews } from "fixture/src/rules/roster.js";
import { createMatchChannel } from "lab-sdk/match.ts";
import { matchAuthority } from "lab-sdk/roster.ts";
import { decodePacket, encodePacket } from "../../../frontend/features/games/room/matchWire.ts";

const keys = ["shoot", "pass", "tackle", "through", "jump", "lob", "slide", "swap"];
const counts = () => Object.fromEntries(keys.map((key) => [key, 0]));
const firstTap = 365,
    spacing = 16,
    attempts = 24;
const ms = STEP * 1000;
const now = () => performance.now();
function summary(values) {
    const a = values.slice().sort((x, y) => x - y);
    const q = (p) => (a.length ? +a[Math.ceil(p * a.length) - 1].toFixed(3) : null);
    return { n: a.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1) };
}

// One two-player match. Use the game and its pinned SDK, independently
// driven by each browser. No gameplay messages on the test control lane.
export function trial({ host, id, seed, mode, send, finish, fail }) {
    const self = host ? "p0" : "p1",
        peer = host ? "p1" : "p0";
    const members = ["p0", "p1"].map((id, order) => ({ id, order, seat: "player", state: "here" }));
    const taps = [],
        gaps = [],
        updates = [],
        rewinds = [],
        corrections = [],
        tape = new Map(),
        accepted = [];
    const stats = { sent: 0, received: 0, bytes: 0, receivedBytes: 0, compact: 0, events: 0, invalid: 0 };
    let last,
        frame,
        seq = 0,
        checkpoint,
        firstTick,
        historyError = false,
        active = false,
        frozen = false;
    let updateStart = 0,
        replayTicks = 0,
        prefixTicks = 0,
        firstMove,
        z,
        shirt,
        motion,
        maxQueue = 0;
    const channel = createMatchChannel({
        now,
        post(packet, to) {
            if (to && to !== peer) throw new Error("recipient");
            const bytes = encodePacket(packet);
            if (!bytes) throw new Error("codec");
            const queued = send(packet[1], bytes);
            maxQueue = Math.max(maxQueue, queued);
            stats.sent++;
            stats.bytes += bytes.byteLength;
            stats.events += packet[1];
            if (!host && !packet[1]) {
                const data = packet[2];
                if (data[0] === "u") stats.compact++;
                const ext = data[0] === "u" ? data[2][0] : data[2]?.[9];
                const time = now();
                for (const tap of taps) if (tap.sent == null && ext?.[0] >= tap.seq) tap.sent = time;
            }
        },
    });
    const handlers = {};
    const link = {
        roster: { self, members, host: "p0", online: true },
        channel,
        on(kind, fn) {
            handlers[kind] = fn;
            return () => {};
        },
    };
    const match = createMatch({
        link,
        self: () => self,
        authorityOf: matchAuthority,
        now,
        newId: () => "wan-" + id,
        prediction: true,
        phaseClock: true,
        wan: mode !== "baseline",
        rolling: mode === "rolling",
        trace(e) {
            if (e.kind === "input" && host && e.who === "p1" && e.seq >= firstTap) {
                accepted.push({ through: e.seq, target: e.target, arrival: e.arrival, phase: match.rules.phase });
            }
            if (e.kind === "snapshot") {
                const index = match.view?.humans.findIndex((h) => h.who === self) ?? -1;
                const n = index >= 0 ? e.ack[index + 1]?.[0] : null;
                if (n) for (const tap of taps) if (tap.ack == null && tap.seq <= n) tap.ack = now();
            } else if (e.kind === "correction" && seq >= 360) corrections.push(e.distance);
            else if (e.kind === "rewind" && checkpoint) {
                replayTicks += e.ticks;
                prefixTicks += e.prefix || 0;
                rewinds.push(now() - updateStart);
            } else if (e.kind === "step" && checkpoint) {
                if (e.tick <= firstTick) historyError = true;
                tape.set(e.tick, { ...e.inputs });
            }
        },
    });
    function receive(lane, buf) {
        if (!(buf instanceof ArrayBuffer) || buf.byteLength > 4096) throw new Error("frame");
        const packet = decodePacket(buf);
        if (!packet || packet[1] !== lane || !Array.isArray(packet[2])) throw new Error("envelope");
        const [kind, ref, body] = packet[2];
        if (!(host ? (lane ? kind === "j" : ["i", "u"].includes(kind)) : lane ? kind === "m" : kind === "s")) throw new Error("direction");
        if ((kind === "m" ? body?.[0] : ref) !== "wan-" + id) {
            stats.invalid++;
            return;
        }
        stats.received++;
        stats.receivedBytes += buf.byteLength;
        const msg = channel.receive(peer, packet);
        if (msg) handlers.match(msg);
        if (!host && !active && match.joinable()) {
            match.startParty("versus");
            run();
        }
    }
    function input() {
        seq++;
        const result = idle();
        if (seq < 360 || seq > 760) return result;
        if (seq === 360) {
            shirt = match.me.p;
            z = match.view.players[shirt].z;
            firstMove = seq;
        }
        const t = seq - 360;
        result.z = (z > 0 ? -1 : 1) * (Math.floor(t / 24) % 2 ? -1 : 1);
        result.x = t < 10 ? 0 : Math.round(75 * Math.cos(0.75 * Math.floor(t / 5) + (host ? 0 : 1))) / 100;
        result.sprint = Number(t % 43 < 21);
        const index = (seq - firstTap) / spacing;
        if (Number.isInteger(index) && index >= 0 && index < attempts) {
            result[keys[index % keys.length]] = 1;
            taps.push({ seq, at: now() });
        }
        return result;
    }
    function animate() {
        if (frozen) return;
        try {
            if (document.hidden) return fail();
            const time = now();
            if (seq >= 360) gaps.push(time - last);
            if (host && seq >= 300 && !checkpoint) {
                checkpoint = structuredClone(match.rules);
                firstTick = Math.round(checkpoint.t / STEP);
            }
            updateStart = now();
            match.update((time - last) / 1000, input);
            last = time;
            if (seq >= 360) updates.push(now() - updateStart);
            if (firstMove && motion == null && Math.abs(match.view.players[shirt].z - z) > 0.001) motion = seq - firstMove;
            if (host && seq >= 830) {
                frozen = true;
                finish();
                return;
            }
            frame = requestAnimationFrame(animate);
        } catch {
            fail();
        }
    }
    function run() {
        active = true;
        last = now();
        if (host) {
            let s = seed;
            match.startParty("versus", { seed, arena: "rooftop", duration: 60, level: [0.5, 0.5], crews: dealCrews(() => (s = (s * 16807) % 2147483647) / 2147483647, ["summer"], ["ember"]) });
        }
        frame = requestAnimationFrame(animate);
    }
    function stop() {
        frozen = true;
        cancelAnimationFrame(frame);
    }
    function report() {
        const result = {
            role: host ? "referee" : "guest",
            mode,
            seed,
            steps: seq,
            taps: taps.length,
            motionTicks: motion ?? null,
            score: match.view.score,
            transport: { ...stats, maxQueue, sdk: channel.stats },
            frameMs: summary(gaps),
            updateMs: summary(updates),
            correctionMetres: summary(corrections),
            dispatchMs: summary(taps.filter((t) => t.sent != null).map((t) => t.sent - t.at)),
            // Cumulative sequence acknowledgement is not proof of execution.
            ackMs: summary(taps.filter((t) => t.ack != null).map((t) => t.ack - t.at)),
            rewinds: rewinds.length,
            replayTicks,
            prefixTicks,
            rewindWithTraceMs: summary(rewinds),
        };
        if (host) {
            const phases = new Map(),
                edges = [];
            const hits = { p0: counts(), p1: counts() };
            let previous = {},
                tick = firstTick,
                barrierTicks = 0;
            for (const [n, inputs] of tape) {
                phases.set(n, checkpoint.phase);
                if (n !== ++tick) historyError = true;
                for (const who of ["p0", "p1"])
                    for (const key of keys) {
                        if (inputs[who]?.[key] && !previous[who]?.[key]) {
                            hits[who][key]++;
                            if (who === "p1") edges.push({ key, tick: n, phase: checkpoint.phase });
                        }
                    }
                previous = inputs;
                if (checkpoint.phase !== "play") barrierTicks++;
                step(checkpoint, inputs, STEP);
            }
            // The packet target refers to its last sample. A prior sample
            // may have been clipped. Keep the inferred timeline distinct
            // from actual transitions in the final replay.
            result.guestEdges = edges;
            result.guestSchedule = Array.from({ length: attempts }, (_, i) => {
                const sample = firstTap + i * spacing;
                const ack = accepted.find((entry) => entry.through >= sample);
                const inferred = ack ? ack.target - (ack.through - sample) : null;
                return { sample, key: keys[i % keys.length], inferred, estimatedPhase: phases.get(inferred) ?? null, arrival: ack?.arrival ?? null, arrivalPhase: ack?.phase ?? null };
            });
            result.executed = hits;
            result.nonPlayTicks = barrierTicks;
            result.missed = Object.values(hits.p1).reduce((s, n) => s + Math.max(0, 3 - n), 0);
            result.duplicates = Object.values(hits.p1).reduce((s, n) => s + Math.max(0, n - 3), 0);
            result.replayMatches = tape.size > 400 && !historyError && JSON.stringify(checkpoint) === JSON.stringify(match.rules);
        }
        return result;
    }
    return { run, stop, receive, report };
}
