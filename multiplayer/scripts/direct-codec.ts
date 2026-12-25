// Browser-safe. Import benchCodec into a lab bundle or see direct-codec-run.ts.
// Pass a previous checkout's module alongside current to check parity and
// interleave the same workloads. Times are batch means in microseconds/packet.
export type Codec = {
    encodePacket(packet: unknown[]): ArrayBuffer | null;
    decodePacket(bytes: ArrayBuffer): unknown[] | null;
};

export function codecFixtures(tick = 1500) {
    const samples = Array.from({ length: 9 }, (_, i) => [40 + ((tick + i) % 17), -80, 2, 0, 0, 0, 0, 0]);
    const input = [tick, 0, ["i", "round-23", [samples[8][0], -80, 2, "000100000000000", 0, 0, 0, 0, 0, [tick, tick - 4, tick - 2, samples]]]];
    const players = Array.from({ length: 6 }, (_, i) => [-940 + i * 310 + (tick % 127), 280 - i * 99, 20 + i, -52, 320, 0, tick % 100, 0, 0, 40, -80, 93, 0, 1, 0, 0, 0]);
    const snapshot = [tick, 0, ["s", "round-23", [tick * 2, 2, 0, 1040, [1, 0], players, [-290, 18, 451, 73, 1, -40, 2, 0, 0, -1, 72, 21, 30, 0, 0], 0, 0, players.map((_, i) => ["seat-" + i, i, -1])], [], [1, ...players.map((_, i) => (i ? [tick - i, tick - 1] : 0))]]];
    return { input, snapshot };
}

export function* codecJobs(codecs: Record<string, Codec>) {
    const cases = Array.from({ length: 32 }, (_, i) => codecFixtures(1500 + i));
    const candidates = Object.entries(codecs);
    if (!candidates.length) throw Error("No codecs to compare");
    for (const fixture of ["input", "snapshot"] as const) {
        const packets = cases.map((c) => c[fixture]);
        const buffers = packets.map((packet) => candidates[0][1].encodePacket(packet)!);
        for (const [name, codec] of candidates) {
            packets.forEach((packet, index) => {
                const bytes = new Uint8Array(codec.encodePacket(packet)!);
                const expected = new Uint8Array(buffers[index]);
                if (!bytes.length || bytes.length !== expected.length || bytes.some((n, i) => n !== expected[i]) || JSON.stringify(codec.decodePacket(buffers[index])) !== JSON.stringify(packet)) {
                    throw Error(name + " differs on " + fixture + " packet " + index);
                }
            });
        }
        for (const op of ["encode", "decode"] as const) {
            const jobs = candidates.map(([name, codec]) => {
                const run = op === "encode" ? (i: number) => codec.encodePacket(packets[i])!.byteLength : (i: number) => codec.decodePacket(buffers[i])![0] as number;
                return { name, run };
            });
            // Both fixtures contain ASCII strings only.
            yield {
                fixture,
                op,
                jobs,
                bytes: buffers[0].byteLength,
                jsonBytes: JSON.stringify(packets[0]).length,
            };
        }
    }
}

export function benchCodec(codecs: Record<string, Codec>, iterations = 1024, rounds = 21) {
    const results = [];
    for (const { fixture, op, jobs: batch, bytes, jsonBytes } of codecJobs(codecs)) {
        const jobs = batch.map((job) => ({ ...job, times: [] as number[] }));
        for (let round = 0; round < rounds + 5; round++) {
            for (let j = 0; j < jobs.length; j++) {
                const { run, times } = jobs[(round + j) % jobs.length];
                let sum = 0;
                const start = performance.now();
                for (let i = 0; i < iterations; i++) sum += run(i & 31);
                const us = ((performance.now() - start) * 1000) / iterations;
                if (!sum) throw Error("empty codec result");
                if (round >= 5) times.push(us);
            }
        }
        for (const { name, times } of jobs) {
            times.sort((a, b) => a - b);
            results.push({
                name,
                fixture,
                op,
                bytes,
                jsonBytes,
                p50us: times[Math.ceil(rounds * 0.5) - 1],
                p95us: times[Math.ceil(rounds * 0.95) - 1],
            });
        }
    }
    return results;
}
