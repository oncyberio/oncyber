import { configuration, route } from "./ice.js";
import { manualOffer, manualAnswer, accept } from "./signals.js";
import { trial } from "./match-trial.js";

const $ = (id) => document.getElementById(id);
const status = (value) => ($("status").textContent = value);
const modes = ["baseline", "improved", "rolling"];
let pc,
    host,
    lanes,
    control,
    abort,
    test,
    runId = 0,
    watchdog,
    phase = "idle",
    path;
const ready = () => pc && [...lanes, control].every((c) => c.readyState === "open");
function close(message) {
    abort?.abort();
    clearTimeout(watchdog);
    test?.stop();
    test = null;
    const previous = pc;
    pc = null;
    previous?.close();
    $("network").disabled = true;
    $("offer").disabled = $("accept").disabled = false;
    $("inbound").value = $("outbound").value = $("key").value = "";
    phase = "idle";
    runId = 0;
    status(message);
}
function fail() {
    close("Incomplete trial. Reconnect with both tabs visible.");
}
function send(type, data = {}) {
    control.send(JSON.stringify({ type, id: runId, ...data }));
}
function prepare(id, mode, seed) {
    if (!ready() || phase !== "idle" || !Number.isSafeInteger(id) || id !== runId + 1 || !modes.includes(mode) || !Number.isInteger(seed) || seed < 1 || seed > 99999999 || document.hidden) throw Error();
    runId = id;
    phase = "prepared";
    $("network").disabled = true;
    $("results").textContent = "";
    status("Running " + mode + " · Keep this page visible");
    watchdog = setTimeout(fail, 30000);
    path = route(pc);
    test = trial({
        id,
        host,
        mode,
        seed,
        fail,
        finish() {
            if (host && phase === "running") {
                phase = "draining";
                send("stop");
            }
        },
        send(lane, bytes) {
            const channel = lanes[lane];
            if (channel.bufferedAmount > 65536) throw Error();
            channel.send(bytes);
            return channel.bufferedAmount;
        },
    });
}
async function done() {
    // Let both unreliable lanes drain before sampling final counters.
    const current = test;
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (test !== current) return;
    const result = current.report();
    result.route = await path;
    result.endRoute = await route(pc);
    if (test !== current) return;
    clearTimeout(watchdog);
    test = null;
    phase = "idle";
    $("results").textContent = JSON.stringify(result, null, 2);
    status("Trial complete · " + result.role);
    $("network").disabled = !host;
}
function command({ data }) {
    if (typeof data !== "string" || data.length > 256) throw Error();
    const { type, id, mode, seed } = JSON.parse(data);
    if (type === "prepare" && !host) {
        prepare(id, mode, seed);
        phase = "running";
        send("ready");
    } else if (id === runId && type === "ready" && host && phase === "prepared") {
        phase = "running";
        test.run();
    } else if (id === runId && type === "stop" && !host && phase === "running") {
        phase = "draining";
        test.stop();
        send("stopped");
        done().catch(fail);
    } else if (id === runId && type === "stopped" && host && phase === "draining") {
        done().catch(fail);
    } else throw Error();
}
async function connect(make) {
    if (!$("consent").checked) return status("Confirm that you trust the other device.");
    if (document.hidden) return;
    let current;
    try {
        $("accept").disabled = $("offer").disabled = true;
        const inbound = $("inbound").value.trim();
        $("inbound").value = "";
        if (pc) {
            current = pc;
            if (!host || make) throw Error();
            await accept(pc, inbound, abort.signal);
            return;
        }
        host = make;
        $("results").textContent = "";
        abort = new AbortController();
        current = pc = new RTCPeerConnection(configuration());
        $("key").value = "";
        lanes = [pc.createDataChannel("inputs", { id: 0, negotiated: true, ordered: false, maxRetransmits: 0 }), pc.createDataChannel("events", { id: 1, negotiated: true, ordered: true })];
        control = pc.createDataChannel("trial", { id: 2, negotiated: true, ordered: true });
        function disconnected() {
            if (pc !== current) return;
            if (test) fail();
            else close("Peer disconnected.");
        }
        current.onconnectionstatechange = () => {
            if (pc === current && ["disconnected", "closed", "failed"].includes(pc.connectionState)) disconnected();
        };
        [...lanes, control].forEach((channel, i) => {
            channel.binaryType = "arraybuffer";
            channel.onopen = () => {
                if (pc !== current || !ready()) return;
                $("outbound").value = "";
                $("network").disabled = !host;
                status(host ? "Connected. Run a trial." : "Connected. Waiting for the offerer.");
            };
            channel.onerror = channel.onclose = disconnected;
            channel.onmessage = (e) => {
                if (pc !== current) return;
                try {
                    if (i === 2) command(e);
                    else test?.receive(i, e.data);
                } catch {
                    fail();
                }
            };
        });
        status("Gathering connection details…");
        const text = make ? await manualOffer(pc, abort.signal) : await manualAnswer(pc, inbound, abort.signal);
        if (pc !== current) return;
        $("outbound").value = text;
        $("accept").disabled = !make;
        status(make ? "Send the offer. Paste the answer below." : "Send the answer to the offerer.");
    } catch {
        if (!current || pc === current) close("Pairing failed. Check network settings and messages.");
    }
}
$("offer").onclick = () => connect(true);
$("accept").onclick = () => connect(false);
$("network").onclick = () => {
    if (!host || !ready()) return;
    try {
        const mode = $("mode").value,
            seed = Number($("seed").value);
        prepare(runId + 1, mode, seed);
        send("prepare", { mode, seed });
    } catch {
        fail();
    }
};
$("stop").onclick = () => close("Disconnected.");
$("consent").onchange = () => {
    if (!$("consent").checked) close("Disconnected.");
};
document.addEventListener("visibilitychange", () => {
    if (document.hidden && test) fail();
});
addEventListener("pagehide", () => close("Disconnected."));
