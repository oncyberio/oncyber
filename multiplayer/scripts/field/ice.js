const $ = (id) => document.getElementById(id);
export function configuration() {
    const urls = $("ice").value.trim(),
        relay = $("relay").checked;
    const turn = /^turns?:/i.test(urls);
    if (relay && !turn) throw Error();
    const server = { urls };
    if (turn) Object.assign(server, { username: $("user").value, credential: $("key").value });
    return { iceTransportPolicy: relay ? "relay" : "all", iceServers: urls ? [server] : [] };
}
export async function route(pc) {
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
