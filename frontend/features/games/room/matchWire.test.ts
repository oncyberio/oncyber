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

// A fixed v1 frame catches two matching changes to the encoder and decoder.
it("keeps v1 tags, network byte order and UTF-8 unchanged", () => {
    const packet = [
        1,
        1,
        [
            -101,
            -100,
            139,
            140,
            1.25,
            null,
            "A",
            "\ufeff",
            "⚽",
            "😀",
            "\ud800",
            { a: 1 },
        ],
    ];
    const hex =
        "f000036565f0000cf2ffffff9b00eff20000008cf33ff4000000000000" +
        "f400046e756c6cf1000141f10003efbbbff10003e29abd" +
        "f4000622f09f988022f40008225c756438303022f400077b2261223a317d";
    expect(Buffer.from(encodePacket(packet)!).toString("hex")).toBe(hex);
    expect(
        decodePacket(Uint8Array.from(Buffer.from(hex, "hex")).buffer)
    ).toEqual(packet);
});

it("normalizes array holes, JSON hooks and non-finite values once", () => {
    const inner: unknown[] = [23, 0, ["inner", 99]];
    let saved: ArrayBuffer | null = null;
    const hook = jest.fn((key: string) => {
        saved = encodePacket(inner);
        return [key, null];
    });
    const packet = [
        73,
        0,
        [
            "outer",
            { toJSON: hook },
            undefined,
            NaN,
            Infinity,
            -0,
            new Array(2),
            { valid: true, missing: undefined },
        ],
    ];
    const outer = encodePacket(packet)!;
    expect(hook).toHaveBeenCalledTimes(1);
    expect(hook).toHaveBeenCalledWith("1");
    expect(encodePacket([7, 0, BigInt(1)])).toBeNull();
    expect(encodePacket([7, 0, "x".repeat(500)])).not.toBeNull();
    expect(decodePacket(saved)).toEqual(inner);
    expect(decodePacket(outer)).toEqual([
        73,
        0,
        [
            "outer",
            ["1", null],
            null,
            null,
            null,
            0,
            [null, null],
            { valid: true },
        ],
    ]);
});

// Construct untrusted frames independently of the encoder.
const frame = (...payload: number[]) =>
    Uint8Array.of(240, 0, 3, 101, 100, ...payload).buffer;
function field(tag: number, value: string) {
    const bytes = new TextEncoder().encode(value);
    return [tag, bytes.length >> 8, bytes.length & 255, ...bytes];
}

it("counts the same 1200 UTF-16 units as the room for both directions", () => {
    for (const value of [
        [[], true, null, false],
        [
            -2147483648, -100000, -99999, -10000, -999, -10, 9, 10, 99, 100,
            9999, 10000, 100000, 1e-19, 1e21,
        ],
        ["😀", "\ud800", "\ufeff", "\u0000", '"', "\n", "\\"],
        { effect: "⚽" },
    ]) {
        const packet = [1, 0, [value, ""]];
        const pad = "界".repeat(1200 - JSON.stringify(packet).length);
        const exact = [1, 0, [value, pad]];
        expect(decodePacket(encodePacket(exact))).toEqual(exact);
        expect(encodePacket([1, 0, [value, pad + "x"]])).toBeNull();
        const encoded = new Uint8Array(encodePacket(exact)!);
        // The final field is three bytes per UTF-16 unit. Append one byte.
        const lengthOffset = encoded.length - pad.length * 3 - 2;
        new DataView(encoded.buffer).setUint16(
            lengthOffset,
            pad.length * 3 + 1
        );
        expect(decodePacket(Uint8Array.of(...encoded, 97).buffer)).toBeNull();
    }
    expect(decodePacket(frame(...field(241, "\u0000".repeat(199))))).toBeNull();
});

it("bounds nested and wide arrays before allocation", () => {
    const nested = (depth: number) =>
        Array.from({ length: depth }, () => [240, 0, 1]).flat();
    expect(decodePacket(frame(...nested(15), 100))).not.toBeNull();
    expect(decodePacket(frame(...nested(16), 100))).toBeNull();
    const wide = (n: number) =>
        frame(240, n >> 8, n & 255, ...Array(n).fill(100));
    expect(decodePacket(wide(596))).toEqual([1, 0, Array(596).fill(0)]);
    expect(decodePacket(wide(597))).toBeNull();
    expect(decodePacket(wide(655))).toBeNull();
    const cycle: unknown[] = [];
    cycle.push(cycle);
    expect(encodePacket([1, 0, cycle])).toBeNull();
});

it("rejects bad tags, non-canonical JSON, non-finite floats and malformed UTF-8", () => {
    for (const bad of [
        frame(245, 0, 0),
        frame(241, 255, 255),
        frame(243, 127, 240, 0, 0, 0, 0, 0, 0),
        frame(243, 127, 248, 0, 0, 0, 0, 0, 0),
        frame(...field(244, '{"a":1,"a":2}')),
        frame(...field(244, "1e0")),
        frame(...field(244, " null")),
        frame(241, 0, 1, 255),
        frame(241, 0, 2, 192, 128),
        frame(244, 0, 3, 237, 160, 128),
    ])
        expect(decodePacket(bad)).toBeNull();
    expect(decodePacket(frame(...field(241, "\ufeffvalid")))).toEqual([
        1,
        0,
        "\ufeffvalid",
    ]);
});
