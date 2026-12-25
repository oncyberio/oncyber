// The caller owns the peer connection and its negotiated data channels.
// Exchange a single description per side, including gathered candidates.
const codePattern = /^[A-HJ-NP-Z2-9]{10}$/;
const maxLength = 64 * 1024;

function wait(ms, signal, pc) {
    signal?.throwIfAborted();
    return new Promise((resolve, reject) => {
        function finish() {
            clearTimeout(timer);
            pc?.removeEventListener("icegatheringstatechange", check);
            signal?.removeEventListener("abort", finish);
            if (signal?.aborted) reject(signal.reason);
            else resolve();
        }
        function check() {
            if (pc.iceGatheringState === "complete") finish();
        }
        const timer = setTimeout(finish, ms);
        signal?.addEventListener("abort", finish);
        if (pc) {
            pc.addEventListener("icegatheringstatechange", check);
            check();
        }
    });
}

// Closing a connection can leave pending browser operations unresolved.
// Also keep browser parse errors containing private SDP out of UI messages.
async function negotiate(run, signal, message) {
    signal?.throwIfAborted();
    let cancel;
    try {
        if (!signal) return await run();
        const aborted = new Promise((_, reject) => {
            cancel = () => reject(signal.reason);
            signal.addEventListener("abort", cancel);
        });
        return await Promise.race([run(), aborted]);
    } catch {
        signal?.throwIfAborted();
        throw new Error(message);
    } finally {
        signal?.removeEventListener("abort", cancel);
    }
}

async function local(pc, type, signal) {
    await negotiate(
        async () => {
            const description = type === "offer" ? await pc.createOffer() : await pc.createAnswer();
            signal?.throwIfAborted();
            await pc.setLocalDescription(description);
        },
        signal,
        `Could not create the ${type}. Check your network settings.`
    );
    // A slow STUN or TURN server should not block usable candidates.
    if (pc.iceGatheringState !== "complete") await wait(8000, signal, pc);
    signal?.throwIfAborted();
    const sdp = pc.localDescription?.sdp;
    if (!sdp || !/^a=candidate:/m.test(sdp)) throw new Error("No ICE candidates. Check your network settings.");
    return { type, sdp };
}

async function remote(pc, type, sdp, signal) {
    const message = `Invalid ${type}. Start a new pairing.`;
    if (typeof sdp !== "string" || !sdp.trim() || sdp.length > maxLength) throw new Error(message);
    await negotiate(() => pc.setRemoteDescription({ type, sdp }), signal, message);
    signal?.throwIfAborted();
}

async function post(path, body, signal) {
    signal?.throwIfAborted();
    const request = new AbortController();
    const cancel = () => request.abort();
    const timer = setTimeout(cancel, 12_000);
    signal?.addEventListener("abort", cancel);
    let response;
    try {
        response = await fetch(path, {
            method: "POST",
            mode: "same-origin",
            redirect: "error",
            cache: "no-store",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: request.signal,
            keepalive: path === "/close",
        });
        if (response.ok) return await response.json();
    } catch {
        signal?.throwIfAborted();
        throw new Error("Could not reach the pairing service.");
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
    }
    if (response.status === 404) throw new Error("Unknown or expired code.");
    if (response.status === 409) throw new Error("Code already used.");
    if (response.status === 429) throw new Error("Lab busy. Try again shortly.");
    throw new Error("Pairing request rejected.");
}

export async function host(pc, onCode, signal) {
    const { sdp: offer } = await local(pc, "offer", signal);
    const { code, token } = await post("/pair", { offer }, signal);
    if (!codePattern.test(code) || !token) throw new Error("Invalid pairing response.");
    try {
        signal?.throwIfAborted();
        onCode(code);
        // The server expires rooms five minutes after creation.
        const expires = Date.now() + 5 * 60_000;
        while (Date.now() < expires) {
            await wait(1200, signal);
            const { answer } = await post("/poll", { code, token }, signal);
            if (answer !== null) {
                await remote(pc, "answer", answer, signal);
                return;
            }
        }
        throw new Error("Code expired. Create a new code.");
    } finally {
        // Clean up on success, failure and cancellation, even on page exit.
        post("/close", { code, token }).catch(() => {});
    }
}

export async function join(pc, code, signal) {
    code = code.trim().toUpperCase();
    if (!codePattern.test(code)) throw new Error("Enter a 10-character code.");
    const { offer, token } = await post("/join", { code }, signal);
    if (!token) throw new Error("Invalid pairing response.");
    await remote(pc, "offer", offer, signal);
    const { sdp: answer } = await local(pc, "answer", signal);
    await post("/answer", { code, token, answer }, signal);
}

function readMessage(text, type) {
    if (typeof text === "string" && text.length <= maxLength) {
        try {
            const message = JSON.parse(text);
            if (message?.type === type) return message.sdp;
        } catch {
            // Do not expose pasted content in a JSON parser error.
        }
    }
    throw new Error(`Paste the complete ${type} from the other device.`);
}

export async function manualOffer(pc, signal) {
    return JSON.stringify(await local(pc, "offer", signal));
}

export async function manualAnswer(pc, text, signal) {
    await remote(pc, "offer", readMessage(text, "offer"), signal);
    return JSON.stringify(await local(pc, "answer", signal));
}

export async function accept(pc, text, signal) {
    await remote(pc, "answer", readMessage(text, "answer"), signal);
}
