/** @jest-environment node */
import { decodePacket, encodePacket } from "./matchWire";

it("compresses repeated sports button samples and reproduces their JSON", () => {
    const data = [
        320,
        0,
        [
            "i",
            "round",
            Array.from({ length: 9 }, (_, i) => [100, -100, i, 0, 0, 0, 1, 0]),
        ],
    ];
    const binary = encodePacket(data)!;
    expect(binary.byteLength).toBeLessThan(
        Buffer.byteLength(JSON.stringify(data))
    );
    expect(decodePacket(binary)).toEqual(data);
    for (let n = 0; n < binary.byteLength; n++)
        expect(decodePacket(binary.slice(0, n))).toBeNull();
});
it("preserves event payloads and numbers at encoding boundaries", () => {
    const data = [
        Number.MAX_SAFE_INTEGER,
        1,
        [
            null,
            false,
            true,
            1.25,
            -101,
            -100,
            139,
            140,
            2 ** 32,
            1e-19,
            {},
            [],
            { a: 1 },
            "⚽",
            "\ufeff",
            "😀",
            "\ud800",
        ],
    ];
    expect(decodePacket(encodePacket(data))).toEqual(data);
});
it("rejects unknown kinds, invalid sequences, trailing bytes and oversized frames", () => {
    for (const data of [
        [],
        [1, 2, []],
        [-1, 1, 1],
        [1.5, 1, 2],
        [2, 0, "a".repeat(1200)],
    ])
        expect(encodePacket(data)).toBeNull();
    const valid = encodePacket([1, 0, 42])!;
    for (const bytes of [
        "invalid",
        null,
        new ArrayBuffer(5000),
        Uint8Array.of(240, 255, 255).buffer,
        Uint8Array.of(...new Uint8Array(valid), 0).buffer,
    ])
        expect(decodePacket(bytes)).toBeNull();
});
