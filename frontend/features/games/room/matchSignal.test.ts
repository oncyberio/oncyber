/** @jest-environment node */
import { verifySignal } from "./matchSignal";
const { webcrypto } = require("crypto");

it("binds both live seats, scope, time, session and the exact SDP to the room key", async () => {
    const api = webcrypto as unknown as Crypto;
    Object.defineProperty(globalThis, "crypto", {
        configurable: true,
        value: api,
    });
    const pair = await api.subtle.generateKey(
        { name: "ECDSA", namedCurve: "P-256" },
        true,
        ["sign", "verify"]
    );
    const jwk = await api.subtle.exportKey("jwk", pair.publicKey);
    const peer = { id: "A", session: "a" };
    const self = { id: "B", session: "b" };
    const data = {
        v: 1,
        from: "a",
        seat: "A",
        to: "b",
        target: "B",
        room: "room",
        scope: "t1",
        nonce: "0".repeat(24),
        kind: "offer",
        sdp: "description",
        issued: Date.now(),
    };
    async function signed(fields: typeof data) {
        const claim = JSON.stringify(fields);
        const bytes = await api.subtle.sign(
            { name: "ECDSA", hash: "SHA-256" },
            pair.privateKey,
            new TextEncoder().encode(claim)
        );
        return { claim, jwk, signature: Buffer.from(bytes).toString("base64") };
    }
    const message = await signed(data);
    expect(await verifySignal(message, "room", "t1", self, peer)).toEqual(data);
    expect(
        await verifySignal(message, "room", "t1", self, {
            ...peer,
            session: "rejoin",
        })
    ).toBeNull();
    expect(await verifySignal(message, "room", "t2", self, peer)).toBeNull();
    expect(await verifySignal(message, "other", "t1", self, peer)).toBeNull();
    expect(await verifySignal(message, "room", "t1", peer, self)).toBeNull();
    expect(
        await verifySignal(
            {
                ...message,
                claim: message.claim.replace("description", "changed"),
            },
            "room",
            "t1",
            self,
            peer
        )
    ).toBeNull();
    expect(
        await verifySignal(
            await signed({ ...data, issued: Date.now() - 31000 }),
            "room",
            "t1",
            self,
            peer
        )
    ).toBeNull();
});
