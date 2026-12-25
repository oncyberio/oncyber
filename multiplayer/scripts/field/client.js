import { createProbe } from "./probe";
import { host, join, manualOffer, manualAnswer, accept } from "./signals";

const $ = (id) => document.getElementById(id);
const served = location.protocol === "https:" || (location.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname));
const insecure = !served && location.protocol !== "file:";
const manual = !served || location.hash === "#manual";
const results = {};
let worker,
    link,
    pending,
    submitting = false;
const show = (id, value) => {
    $(id).textContent = value;
};
const ms = (v) => (Number.isFinite(v) ? v.toFixed(2) + " ms" : "—");
$("manual").hidden = !manual;
$("pairing").hidden = manual;
$("share").hidden = manual;
if (insecure) show("instructions", "Hosted pairing requires HTTPS or localhost. Download the private file to run offline.");
else if (manual) show("instructions", "Make an offer and send it privately. The other device pastes it and uses the message, then sends back its answer. Paste the answer here and use it. Manual mode skips the pairing service. Messages contain temporary ICE secrets and may include addresses.");

function clearPrevious(kind) {
    delete results[kind];
    report(null);
}
function report(summary) {
    show("results", JSON.stringify(results, null, 2));
    $("save").disabled = !Object.keys(results).length;
    pending = summary;
    $("share").disabled = !pending || submitting;
    show("delivery", !manual && pending ? "Send shares only the latest test’s summary with this workspace." : "");
}
$("save").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(results, null, 2)], { type: "application/json" }));
    a.download = "hotfoot-field.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
};
$("share").onclick = async () => {
    if (!pending || submitting || manual) return;
    const item = pending;
    $("share").disabled = submitting = true;
    try {
        const response = await fetch("/result", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item), redirect: "error", signal: AbortSignal.timeout(10000) });
        if (!response.ok || !(await response.json()).ok) throw Error();
        if (item === pending) {
            pending = null;
            show("delivery", "Summary received by the workspace.");
        }
    } catch {
        if (item === pending) show("delivery", "Send failed. Save the JSON or retry.");
    } finally {
        submitting = false;
        $("share").disabled = !pending;
    }
};
function refresh() {
    $("run").disabled = !!worker || !!link;
    for (const id of ["create", "join", "offer", "code", "ice", "user", "key", "relay", "consent"]) $(id).disabled = !!worker || !!link;
    $("accept").disabled = !!worker || (!!link && !link.waitingForAnswer);
    $("stop").disabled = !link;
    $("network").disabled = !link?.probe.ready();
}
function endWorker(note) {
    worker?.terminate();
    worker = null;
    show("cpu", note);
    refresh();
}
$("run").onclick = () => {
    if (link || worker || document.hidden) return;
    clearPrevious("rollback");
    show("cpu", "Warming up and checking every correction…");
    for (const key of ["two", "six"]) {
        show(key, "— ms");
        show(key + "Note", "Waiting for results");
    }
    const url = URL.createObjectURL(new Blob([LAB_WORKER], { type: "text/javascript" }));
    try {
        worker = new Worker(url);
        refresh();
        const trial = { kind: "rollback" };
        const measurements = {};
        const current = worker;
        worker.onerror = (e) => {
            if (current !== worker) return;
            e.preventDefault();
            endWorker("Test stopped. This browser may not support the benchmark.");
        };
        worker.onmessage = ({ data }) => {
            if (current !== worker) return;
            const key = data.seats === 2 ? "two" : "six";
            const row = data.rows[1];
            const { p50, p95, p99 } = row.correctionMs;
            const errors = data.rows.reduce((sum, r) => sum + r.stateMismatches + r.eventMismatches, 0);
            trial[key] = { p50, p95, p99, checks: row.checks, errors };
            measurements[key] = data.rows;
            trial.resolution = data.resolution;
            show(key, ms(p95));
            show(key + "Note", errors ? errors + " mismatches" : "p50 " + ms(p50) + " · p99 " + ms(p99));
            if (key === "two") return show("cpu", "Checking the six-player match…");
            results.rollback = { ...trial, measurements };
            const invalid = trial.two.errors || trial.six.errors;
            const coarse = !trial.resolution || trial.resolution >= 0.5;
            endWorker(invalid ? "Correctness failed. Discard timings." : coarse ? "State and events matched. Timer too coarse to assess the target." : "State and events matched. " + ([trial.two, trial.six].every((v) => Number(v.p95.toFixed(2)) < 2) ? "Both p95 results are under 2 ms." : "At least one p95 reached 2 ms or more."));
            report(!invalid && !coarse ? trial : null);
        };
        worker.postMessage(null);
    } catch {
        endWorker("The worker could not start. Try a current browser.");
    } finally {
        URL.revokeObjectURL(url);
    }
};

function configuration() {
    const urls = $("ice").value.trim(),
        relay = $("relay").checked;
    const turn = /^turns?:/i.test(urls);
    if (relay && !turn) throw Error();
    const server = { urls };
    if (turn) Object.assign(server, { username: $("user").value, credential: $("key").value });
    return { iceTransportPolicy: relay ? "relay" : "all", iceServers: urls ? [server] : [] };
}
async function route(pc) {
    const path = { local: "unknown", remote: "unknown", protocol: "unknown", relay: "unknown" };
    try {
        const stats = await pc.getStats();
        const all = Array.from(stats.values());
        const pair = stats.get(all.find((r) => r.type === "transport")?.selectedCandidatePairId) || all.find((r) => r.type === "candidate-pair" && r.nominated && r.state === "succeeded");
        const src = stats.get(pair?.localCandidateId),
            dst = stats.get(pair?.remoteCandidateId);
        for (const [key, type] of [
            ["local", src?.candidateType],
            ["remote", dst?.candidateType],
        ])
            if (["host", "srflx", "prflx", "relay"].includes(type)) path[key] = type;
        for (const [key, protocol] of [
            ["protocol", src?.protocol],
            ["relay", src?.relayProtocol],
        ])
            if (["udp", "tcp", "tls"].includes(protocol)) path[key] = protocol;
    } catch {
        /* Some browsers do not expose the selected pair. */
    }
    return path;
}
function describe({ local, remote, protocol, relay }) {
    show("path", local + " → " + remote + " · " + protocol.toUpperCase() + (relay !== "unknown" ? " · TURN over " + relay.toUpperCase() : ""));
}
function disconnect(message = "Disconnected.") {
    const old = link;
    link = null;
    if (old) {
        clearInterval(old.timer);
        old.abort.abort();
        old.probe.stop();
        old.pc.close();
    }
    for (const id of ["inbound", "outbound", "code", "key", "user"]) $(id).value = "";
    show("pairCode", "");
    show("path", "");
    show("status", message);
    refresh();
}
async function finish(session, data) {
    if (session !== link) return;
    if (data.status !== "complete") return disconnect("Test interrupted. Reconnect and try again.");
    const sequence = session.sequence;
    const path = await route(session.pc);
    if (session !== link || session.sequence !== sequence) return;
    describe(path);
    const summary = { kind: "network", ...path };
    for (const name of ["input", "snapshot", "events"]) {
        const {
            sent,
            delivered,
            echoed,
            rttMs: { p50, p95, p99 },
        } = data[name];
        summary[name] = { sent, delivered, echoed, p50, p95, p99 };
    }
    results.network = { ...path, ...data };
    show("status", "Round trip p95 · inputs " + ms(data.input.rttMs.p95) + " · snapshots " + ms(data.snapshot.rttMs.p95) + " · events " + ms(data.events.rttMs.p95) + ". State packets delivered " + data.state.delivered + "/" + data.state.sent + ". Skipped locally " + data.state.dropped + " state slots and " + data.events.dropped + " event slots.");
    report(summary);
    refresh();
}
async function connect(action) {
    if (worker || document.hidden) return;
    if (insecure) return show("status", "Use HTTPS, localhost or the downloaded file.");
    if (!$("consent").checked) return show("status", "Confirm that you trust the other device first.");
    let session = link;
    try {
        if (session) {
            if (action !== "accept" || !session.waitingForAnswer) return;
            session.waitingForAnswer = false;
            refresh();
            await accept(session.pc, $("inbound").value, session.abort.signal);
            $("inbound").value = $("outbound").value = "";
            return;
        }
        const pc = new RTCPeerConnection(configuration());
        session = { pc, abort: new AbortController(), connected: false };
        session.sequence = 0;
        session.probe = createProbe(
            pc,
            (data) => finish(session, data),
            () => link === session && !document.hidden,
            () => {
                session.sequence++;
                clearPrevious("network");
                show("status", "Measuring both directions. Keep both tabs visible…");
                refresh();
            }
        );
        link = session;
        refresh();
        show("status", "Gathering connection details…");
        const { signal } = session.abort;
        session.timer = setInterval(() => {
            if (["failed", "closed"].includes(pc.connectionState) || pc.iceConnectionState === "failed") return disconnect("Connection failed. Check the network settings on both devices.");
            if (session.probe.closed()) return disconnect("The peer disconnected.");
            const ready = session.probe.ready();
            if ((ready || session.probe.running()) && !session.connected) {
                session.connected = true;
                show("pairCode", "");
                for (const id of ["inbound", "outbound", "code"]) $(id).value = "";
                if (ready) show("status", "Connected. Start the test on one device.");
                route(pc).then((path) => {
                    if (link === session) describe(path);
                });
            }
            refresh();
        }, 200);
        if (action === "create")
            await host(
                pc,
                (code) => {
                    show("pairCode", code);
                    show("status", "Waiting for the second device. Code valid for five minutes.");
                },
                signal
            );
        if (action === "join") await join(pc, $("code").value, signal);
        if (action === "offer") {
            $("outbound").value = await manualOffer(pc, signal);
            session.waitingForAnswer = true;
            refresh();
            return show("status", "Send the offer privately and wait for the answer.");
        }
        if (action === "accept") {
            $("outbound").value = await manualAnswer(pc, $("inbound").value, signal);
            $("inbound").value = "";
            return show("status", "Send the answer back privately.");
        }
        if (link === session && !session.connected) show("status", "Connecting to the other device…");
    } catch {
        if (link === session || (!link && !session)) disconnect("Could not connect. Check ICE settings, browser support and pairing details. Retry with a new offer.");
    }
}
for (const id of ["create", "join", "offer", "accept"]) $(id).onclick = () => connect(id);
$("network").onclick = () => {
    if (link?.probe.ready()) {
        link.probe.start();
        refresh();
    }
};
$("stop").onclick = () => disconnect();
function hidden() {
    if (worker) endWorker("Backgrounded. Keep this tab visible and rerun.");
    if (link?.probe.running()) disconnect("Backgrounded. Reconnect and rerun with both tabs visible.");
}
document.addEventListener("visibilitychange", () => {
    if (document.hidden) hidden();
});
window.addEventListener("pagehide", () => {
    hidden();
    disconnect();
});
refresh();
