// Horizontal player/ball offsets (mm) and one tick of relative travel.
// See README for valid ranges. A tangent is not a hit in the sports fixture.
export type Pair = [x: number, z: number, u: number, v: number];

export function near(x: number, z: number) {
    // The unsigned sum may exceed 2^31. Each square fits its signed lane.
    return +((Math.imul(x, x) + Math.imul(z, z)) >>> 0 < 700 * 700);
}

export function swept(x: number, z: number, u: number, v: number) {
    // Each axis travels at most 500 mm. Reject before multiplying.
    if (Math.abs(x) >= 1200 || Math.abs(z) >= 1200) return 0;
    const dot = Math.imul(x, u) + Math.imul(z, v);
    if (dot >= 0) return near(x, z); // includes zero travel
    const length2 = Math.imul(u, u) + Math.imul(v, v);
    if (-dot >= length2) return near(x + u, z + v);
    // Interior closest point. Avoid a division and any rounding at tangency.
    const area = Math.imul(x, v) - Math.imul(z, u);
    return +(area * area < 700 * 700 * length2);
}

type Exports = {
    memory: WebAssembly.Memory;
    input(): number;
    output(): number;
    near: typeof near;
    swept: typeof swept;
    many_near(offset: number, n: number): void;
    many_swept(offset: number, n: number): void;
};
export type Modules = Record<string, WebAssembly.Module>;
export type Runner = {
    name: string;
    flags: Uint8Array;
    run(group: number): void;
};

// Each call processes n pairs. Arrange the same pairs as rows (x,z,u,v)
// and columns (all x, all z, all u, all v). Discrete tests omit u,v.
export function candidates(
    modules: Modules,
    pairs: Pair[],
    n: number,
    continuous: boolean
): Runner[] {
    if (
        !Number.isInteger(n) ||
        n < 1 ||
        pairs.length > 4096 ||
        pairs.length % n
    )
        throw new Error("Invalid batch length");
    const width = continuous ? 4 : 2;
    const stride = width * n;
    const columns = new Int32Array(width * pairs.length);
    const rows = new Int32Array(columns.length);
    const chunks: Int32Array[] = [];
    for (let j = 0; j < pairs.length; j++) {
        const start = j - (j % n);
        for (let f = 0; f < width; f++) {
            const value = pairs[j][f];
            if (
                !Number.isInteger(value) ||
                Math.abs(value) > (f < 2 ? 34000 : 500)
            )
                throw new RangeError("Pair outside integer contact bounds");
            columns[start * width + f * n + (j % n)] = value;
            rows[j * width + f] = pairs[j][f];
        }
        if (j === start)
            chunks.push(columns.subarray(j * width, j * width + stride));
    }

    // Keep JS direct calls monomorphic. V8 can inline them into the batch.
    const result: Runner[] = [];
    const flags = new Uint8Array(n);
    const a = columns;
    if (continuous) {
        result.push(
            {
                name: "js-rows",
                flags,
                run(group) {
                    let i = group * stride;
                    for (let j = 0; j < n; j++, i += 4)
                        flags[j] = swept(
                            rows[i],
                            rows[i + 1],
                            rows[i + 2],
                            rows[i + 3]
                        );
                },
            },
            {
                name: "js-columns",
                flags,
                run(group) {
                    let i = group * stride;
                    for (let j = 0; j < n; j++, i++)
                        flags[j] = swept(
                            a[i],
                            a[i + n],
                            a[i + 2 * n],
                            a[i + 3 * n]
                        );
                },
            }
        );
    } else {
        result.push(
            {
                name: "js-rows",
                flags,
                run(group) {
                    let i = group * stride;
                    for (let j = 0; j < n; j++, i += 2)
                        flags[j] = near(rows[i], rows[i + 1]);
                },
            },
            {
                name: "js-columns",
                flags,
                run(group) {
                    let i = group * stride;
                    for (let j = 0; j < n; j++, i++)
                        flags[j] = near(a[i], a[i + n]);
                },
            }
        );
    }

    for (const [name, module] of Object.entries(modules)) {
        // Separate copies, so the copy test cannot clobber resident inputs.
        const instantiate = () =>
            new WebAssembly.Instance(module).exports as unknown as Exports;
        const scalar = instantiate();
        if (name.endsWith("-base")) {
            const { swept: testSweep, near: testNear } = scalar;
            result.push({
                name: name + "-scalar",
                flags,
                run(group) {
                    let i = group * stride;
                    if (continuous) {
                        for (let j = 0; j < n; j++, i++)
                            flags[j] = testSweep(
                                a[i],
                                a[i + n],
                                a[i + 2 * n],
                                a[i + 3 * n]
                            );
                    } else {
                        for (let j = 0; j < n; j++, i++)
                            flags[j] = testNear(a[i], a[i + n]);
                    }
                },
            });
        }

        for (const copy of [true, false]) {
            const instance = copy ? scalar : instantiate();
            const buffer = instance.memory.buffer;
            const input = new Int32Array(buffer, instance.input(), a.length);
            const output = new Uint8Array(buffer, instance.output(), n);
            const batch = continuous ? instance.many_swept : instance.many_near;
            if (!copy) input.set(a);
            result.push(
                copy
                    ? {
                          name: name + "-copy",
                          flags,
                          run(group) {
                              input.set(chunks[group]);
                              batch(0, n);
                              flags.set(output);
                          },
                      }
                    : {
                          name: name + "-resident",
                          flags: output,
                          run(group) {
                              batch(group * stride, n);
                          },
                      }
            );
        }
    }
    return result;
}
