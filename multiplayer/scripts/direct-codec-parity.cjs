// Run with Node 24 and the path to a trusted prior matchWire.ts.
// Exercise both encoding and bounded decoding on the same seeded inputs.
if (!process.argv[2]) throw new Error("Expected a reference matchWire.ts");
const before = require(require("node:path").resolve(process.argv[2]));
const next = require("../../frontend/features/games/room/matchWire.ts");
const assert = require("node:assert/strict");
let seed = 1200,
    count = 0,
    decoded = 0;
function draw(limit) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * limit);
}
const edges = [
    null,
    true,
    false,
    undefined,
    0,
    -0,
    -100,
    -101,
    139,
    140,
    -2147483648,
    2147483647,
    2147483648,
    -2147483649,
    9007199254740991,
    -9007199254740991,
    Number.MIN_VALUE,
    Number.MAX_VALUE,
    1.255,
    NaN,
    Infinity,
    -Infinity,
    "\ud800⛄\udcc0",
    "\ufeff",
    "😀",
    "⚽",
    'a\n\u0001"\\',
    Symbol("a"),
    { a: [null, 7], bad: undefined },
    new Date("2020-01-01"),
    new Number(2),
    new String("😀"),
    new Uint8Array([1, 2, 3]),
    {
        toJSON(key) {
            return [key, 1];
        },
    },
    () => 7,
];
function item(depth) {
    if (depth > 3 || draw(3) === 0) return edges[draw(edges.length)];
    switch (draw(4)) {
        case 0:
            return Array.from({ length: draw(9) }, () => item(depth + 1));
        case 1:
            return String.fromCharCode(...Array.from({ length: draw(18) }, () => draw(65536)));
        case 2:
            return { a: item(depth + 1), b: item(depth + 1) };
        default:
            return (draw(2) ? 1 : -1) * draw(100000000) * 10 ** (draw(28) - 16);
    }
}
for (let j = 0; j < 8000; j++) {
    const packet = [draw(1e5) + 1, draw(2), Array.from({ length: draw(10) }, () => item(0))];
    if (draw(2)) packet[2].push("x".repeat(Math.max(0, 1200 - JSON.stringify(packet).length - draw(7))));
    const a = before.encodePacket(packet),
        b = next.encodePacket(packet);
    assert.deepEqual(a, b);
    if (!a) continue;
    count++;
    assert.deepEqual(before.decodePacket(a), next.decodePacket(a));
    for (let i = 0; i < 4; i++) {
        const bytes = new Uint8Array(a.slice(0, draw(2) ? a.byteLength : draw(a.byteLength)));
        if (bytes.length) bytes[draw(bytes.length)] = draw(256);
        assert.deepEqual(before.decodePacket(bytes.buffer), next.decodePacket(bytes.buffer));
        decoded++;
    }
}
console.log(JSON.stringify({ initialSeed: 1200, packets: 8000, encoded: count, mutations: decoded }));
