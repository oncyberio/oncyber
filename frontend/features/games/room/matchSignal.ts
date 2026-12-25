export type MatchSeat = { id: string; session: string };
export type Signal = {
    kind: "hello" | "ready" | "offer" | "answer" | "close";
    nonce: string;
    sdp: string;
};

// Called exclusively from the room listener, never from RTC or postMessage.
// Public verification keys come from the TLS-authenticated room as they rotate.
export async function verifySignal(
    message: any,
    room: string,
    scope: string,
    self: MatchSeat,
    peer: MatchSeat
): Promise<Signal | null> {
    try {
        const { claim, signature, jwk } = message;
        if (
            typeof claim !== "string" ||
            claim.length > 16384 ||
            typeof signature !== "string" ||
            signature.length !== 88
        )
            return null;
        const c = JSON.parse(claim);
        if (
            c.v !== 1 ||
            c.room !== room ||
            c.scope !== scope ||
            c.from !== peer.session ||
            c.seat !== peer.id ||
            c.to !== self.session ||
            c.target !== self.id ||
            !Number.isSafeInteger(c.issued) ||
            Math.abs(Date.now() - c.issued) > 30000 ||
            !/^[0-9a-f]{24}$/.test(c.nonce) ||
            typeof c.sdp !== "string" ||
            c.sdp.length > 8192
        )
            return null;
        const key = await crypto.subtle.importKey(
            "jwk",
            jwk,
            { name: "ECDSA", namedCurve: "P-256" },
            false,
            ["verify"]
        );
        const ok = await crypto.subtle.verify(
            { name: "ECDSA", hash: "SHA-256" },
            key,
            Uint8Array.from(atob(signature), (ch) => ch.charCodeAt(0)),
            new TextEncoder().encode(claim)
        );
        return ok ? c : null;
    } catch {
        return null;
    }
}
