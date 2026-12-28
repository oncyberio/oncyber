// From multiplayer with @roamhq/wrtc installed in a separate lab prefix:
// NODE_PATH="$PREFIX/node_modules" LAB_RUNS=1 node scripts/field/native.cjs
// The default is three fresh peer pairs. Redirect stdout to save the JSON.
"use strict";

const { setTimeout: sleep } = require("node:timers/promises");
const slots = { state: 420, input: 210, snapshot: 210, events: 30 };
let phase = "configuration";

class LabError extends Error {}
function check(condition, message) {
    if (!condition) throw new LabError(message);
}

async function waitFor(ready) {
    const deadline = performance.now() + 5000;
    while (!ready()) {
        check(performance.now() < deadline, "timed out");
        await sleep(10);
    }
}

// Exchange only locally generated UDP host candidates in memory. There is
// no signaling service, STUN server or TURN server.
async function transfer(from, to, description) {
    await from.setLocalDescription(description);
    await waitFor(() => from.iceGatheringState === "complete");
    const { type, sdp } = from.localDescription;
    const lines = sdp.split("\r\n");
    const udpHost = (line) => /^a=candidate:\S+ \d+ udp \d+ \S+ \d+ typ host(?: |$)/i.test(line);
    check(lines.some(udpHost), "missing UDP host candidate");
    await to.setRemoteDescription({
        type,
        sdp: lines.filter((line) => !line.startsWith("a=candidate:") || udpHost(line)).join("\r\n"),
    });
}

async function route(pc) {
    const stats = await pc.getStats();
    const transport = [...stats.values()].find((row) => row.type === "transport" && row.selectedCandidatePairId);
    const pair = stats.get(transport?.selectedCandidatePairId);
    check(pair?.state === "succeeded", "no successful selected pair");
    const local = stats.get(pair.localCandidateId);
    const remote = stats.get(pair.remoteCandidateId);
    for (const candidate of [local, remote]) {
        check(candidate?.candidateType === "host" && candidate.protocol === "udp", "selected route is not host UDP");
    }
    // Never serialize raw stats, candidate identifiers, addresses or SDP.
    return {
        local: local.candidateType,
        remote: remote.candidateType,
        protocol: local.protocol,
        state: pair.state,
    };
}

function verify(report, peer) {
    check(report.status === "complete", "incomplete probe");
    for (const [kind, count] of Object.entries(slots)) {
        const row = report[kind];
        check(row.sent + row.dropped === count, "unaccounted send slots");
        check(row.delivered === peer[kind].received, "delivery mismatch");
        check(row.echoed > 0 && row.echoed <= row.delivered, "invalid echoes");
    }
    check(report.input.sent + report.snapshot.sent === report.state.sent, "state count mismatch");
}

async function runTrial(trial, RTCPeerConnection, createProbe) {
    phase = "create peers";
    const peers = [0, 1].map(() => new RTCPeerConnection({ iceServers: [] }));
    const [a, b] = peers;
    // Bound native negotiation and teardown failures as well as probe time.
    const watchdog = setTimeout(() => fail(new LabError("timed out")), 40000);
    try {
        const reports = peers.map(() => Promise.withResolvers());
        const probes = peers.map((pc, i) => createProbe(pc, reports[i].resolve));
        phase = "offer";
        await transfer(a, b, await a.createOffer());
        phase = "answer";
        await transfer(b, a, await b.createAnswer());
        phase = "open channels";
        await waitFor(() => probes.every((probe) => probe.ready()));
        phase = "initial route";
        const before = await Promise.all(peers.map(route));
        phase = "measure";
        probes[0].start();
        const [aToB, bToA] = await Promise.all(reports.map((r) => r.promise));
        phase = "final route";
        const after = await Promise.all(peers.map(route));
        phase = "validate";
        verify(aToB, bToA);
        verify(bToA, aToB);
        return { trial, routes: { before, after }, directions: { aToB, bToA } };
    } finally {
        peers.forEach((pc) => pc.close());
        clearTimeout(watchdog);
    }
}

async function main() {
    const runs = Number(process.env.LAB_RUNS ?? 3);
    check(Number.isSafeInteger(runs) && runs > 0, "invalid LAB_RUNS");
    phase = "load ts-node, probe and @roamhq/wrtc";
    require("ts-node/register/transpile-only");
    const { createProbe } = require("./probe.ts");
    const { RTCPeerConnection } = require("@roamhq/wrtc");
    const wrtc = require("@roamhq/wrtc/package.json").version;
    const trials = [];
    for (let i = 1; i <= runs; i++) trials.push(await runTrial(i, RTCPeerConnection, createProbe));
    // Preserve the probe's per-direction quantiles. They cannot be pooled.
    return {
        environment: { topology: "same process", node: process.version, wrtc },
        completedDirections: 2 * trials.length,
        trials,
    };
}

// Native exceptions can contain signaling data. Only print known messages.
function fail(error) {
    const reason = error instanceof LabError ? error.message : "unexpected failure";
    console.error("Native field probe failed during " + phase + " (" + reason + ")");
    process.exit(1);
}

main().then((result) => {
    process.stdout.write(JSON.stringify(result) + "\n", () => process.exit(0));
}, fail);
