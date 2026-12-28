// See "Edge clocks" in docs/games/direct.md. "mid" is the rule HOTFOOT uses.
// Two players, a room and two edge clocks on a plane, with uneven one-way
// delays. How often can each clock prove the direct midpoint wrong, and how
// far off (ticks) is the estimate, with the rule phase.js uses?
let s = 12345;
const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
const T = 1000 / 60,
    N = 200000;
const rule = (half, from, to) => {
    if (from > half || to < -half || (from <= 0 && to >= 0)) return 0;
    const c = (from + to) / 2;
    return Math.max(-half, Math.min(half, from > 0 ? Math.min(c, 2 * from) : Math.max(c, 2 * to)));
};
const mid = (half, from, to) => {
    const l = Math.max(-half, from),
        h = Math.min(half, to);
    return l > h ? 0 : (l + h) / 2;
};
const leg = (d, lean) => {
    const base = 2 + d * (1 + 0.5 * r());
    const e = base * lean * r();
    return r() < 0.5 ? [base + e, base] : [base, base + e];
};
for (const [name, span, detour] of [
    ["same region", 12, 0],
    ["across a continent", 50, 0],
    ["far apart", 120, 0],
    ["far apart, poor direct route", 120, 1],
])
    for (const lean of [0.3, 1]) {
        const out = { none: [] };
        const worse = {};
        for (let i = 0; i < N; i++) {
            const p = () => [r() * span, r() * span],
                a = p(),
                b = p(),
                c = p(),
                d = (x, y) => Math.hypot(x[0] - y[0], x[1] - y[1]);
            const [u, v] = leg(d(a, b) * (detour ? 1 + r() : 1), lean),
                err = (u - v) / 2,
                half = (u + v) / 2; // truth relative to the midpoint
            const [au, ad] = leg(d(a, c), lean),
                [bu, bd] = leg(d(b, c), lean);
            const run = (k, ea, eb, wa, wb) => {
                const off = err + ea + eb,
                    w = wa + wb,
                    x = Math.abs(err);
                for (const [n, f] of [
                    ["now", rule],
                    ["mid", mid],
                ]) {
                    const m = f(half, off - w, off + w),
                        key = k + "/" + n,
                        e = Math.abs(err - m);
                    (out[key] ??= []).push(e / T);
                    if (e > x + T / 2) worse[key] = (worse[key] ?? 0) + 1;
                }
            };
            out.none.push(Math.abs(err) / T);
            run("room", (au - ad) / 2, (bd - bu) / 2, (au + ad) / 2, (bu + bd) / 2);
            const near = () => leg(3 + 5 * r(), lean);
            const [eu, ed] = near(),
                [fu, fd] = near();
            for (const sync of [2, 5]) run("edge" + sync, (eu - ed) / 2 + (2 * r() - 1) * sync, (fd - fu) / 2 + (2 * r() - 1) * sync, (eu + ed) / 2 + sync, (fu + fd) / 2 + sync);
        }
        const bad = (x) => ((100 * x.filter((e) => e > 1).length) / N).toFixed(1) + "%";
        const p = (x) =>
            x
                .slice()
                .sort((a, b) => a - b)
                [Math.floor(0.95 * x.length)].toFixed(2);
        console.log("\n" + name, "lean", lean);
        for (const k in out) console.log("  ", k.padEnd(10), "over 1 tick", bad(out[k]).padEnd(7), "p95 ticks", p(out[k]), "clearly worse than before", ((100 * (worse[k] ?? 0)) / N).toFixed(1) + "%");
    }
