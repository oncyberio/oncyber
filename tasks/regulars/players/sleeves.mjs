// The legs below the trousers, and what is worn tight on arms and legs:
// sleeves and socks, with a small logo on them. Measures are units of the
// avatar files for the tall build, as in body.mjs.
import { goesWith } from "./figure.mjs";
import { ARM, ARM_SIDES, armRing } from "./body.mjs";
import { studio } from "./bake.mjs";
import { logo } from "./logo.mjs";
import { curve, mix, smooth } from "./maths.mjs";

/** Where the small logo is on the sheet. */
const SMALL = { x: 712, y: 842, width: 66, height: 46 };
/** A small logo on cloth, which is dark, or `pale`. */
export const paintSmall =
    ({ dye: cloth = "skin", pale, logo: colour = "sock" } = {}) =>
    ({ x, y, dye }) => {
        const half = SMALL.width / 2;
        const u = (x + 0.5 - SMALL.x) / half - 1;
        const v = (y + 0.5 - SMALL.y - SMALL.height / 2) / half;
        const mask = smooth(0.03, -0.03, logo(u * 1.08, v * 1.08));
        const [under, over] = [
            dye(cloth, pale ? 0.96 : 0.74),
            dye(colour, 0.9),
        ];
        return under.map((c, i) => mix(c, over[i], mask));
    };

/** Cloth stretched round a limb: light along its edges, if it is dark. */
const TIGHT = {
    pale: studio({
        base: 0.8,
        key: 0.2,
        edge: 0.08,
        up: 0.08,
        down: 0.16,
        sharp: 2.4,
    }),
    legs: studio({
        base: 0.36,
        key: 0.62,
        edge: 0.74,
        up: 0,
        down: 0,
        sharp: 3,
    }),
    // Arms hang: what is up when they are held out is their outer side.
    arms: studio({
        base: 0.42,
        key: 0.5,
        edge: 0.6,
        up: 0.2,
        down: 0.14,
        sharp: 3,
    }),
};
/** Rings that belong together, sewn into one tube. */
function tube(mesh, rings) {
    const from = mesh.tris.length;
    rings.reduce((a, b) => (mesh.strip(a, b, { closed: true }), b));
    mesh.face(from);
}
/**
 * The small logo, on a patch that lies on the cloth: `rows` has the places
 * along its top and along its foot, `across` how far to the right each of
 * them is, from -1 to 1.
 */
function print(mesh, rows, across, way, bones) {
    const from = mesh.tris.length;
    const [top, low] = rows.map((places, row) =>
        places.map((p, i) =>
            mesh.vertex(p, way, bones, {
                at: [
                    SMALL.x + ((across[i] + 1) / 2) * SMALL.width,
                    SMALL.y + row * SMALL.height,
                ],
            })
        )
    );
    mesh.strip(top, low, { part: "small" });
    mesh.face(from);
}

// ---------------------------------------------------------------- arms

/**
 * A sleeve on one arm (`side` 1 is the right one). `rows` say how far from
 * the shoulder joint and how far off the skin it is, from the top down;
 * `print` is where the small logo sits, on its outer side.
 */
export function buildSleeve(
    mesh,
    skeleton,
    { side, rows, dye, pale, print: at }
) {
    const ring = (s, out, paint, turned) =>
        armRing(mesh, skeleton, side, s, out, paint, turned);
    const paint = { dye, light: pale ? TIGHT.pale : TIGHT.arms, deep: 0.5 };
    tube(
        mesh,
        rows.map(([s, out]) => ring(s, out, paint))
    );
    // Its edges are turned in, steeply, for a clean line on the skin.
    const edge = ([s, out], way, light) => {
        const lit = { dye, light: () => light, deep: 0 };
        tube(mesh, [
            ring(s, out, lit, way * 2),
            ring(s + way * 0.0007, -0.004, lit, way * 2),
        ]);
    };
    edge(rows[0], -1, 1.05);
    edge(rows[rows.length - 1], 1, pale ? 0.7 : 0.4);
    if (!at) return;
    // The logo is upright while the arm hangs, and goes round it a little.
    const [x, y, z] = skeleton.at("rightUpperArm");
    const next = rows.findIndex(([s]) => s > at);
    const [a, b] = [rows[next - 1], rows[next]];
    const thick = (s) =>
        mix(ARM(a[0]) + a[1], ARM(b[0]) + b[1], (s - a[0]) / (b[0] - a[0]));
    const half = 0.0125;
    const high = (half * SMALL.height) / SMALL.width;
    const turn = Math.PI / ARM_SIDES;
    const flat = (thick(at) * Math.sin(turn)) / half;
    const across = [-1, -flat, flat, 1];
    print(
        mesh,
        [at - high, at + high].map((s) => {
            const r = thick(s);
            return across.map((u) => {
                // Along the flat side on top, then down the next one.
                const past = Math.max(0, Math.abs(u) - flat) * half;
                const [out, up] = [
                    r * Math.sin(turn) + past * Math.cos(2 * turn),
                    r * Math.cos(turn) - past * Math.sin(2 * turn),
                ];
                const off = 1 + 0.0009 / r;
                return [
                    side * (x + s),
                    y + up * off,
                    z - side * Math.sign(u) * out * off,
                ];
            });
        }),
        across,
        [0, 1, 0],
        [[(side > 0 ? "right" : "left") + "LowerArm", 1]]
    );
}

// ---------------------------------------------------------------- legs

/** Legs end down here, in the shoes. */
const SHOE = 0.11;
const SHIN = curve([
    [0.1, 0.0262],
    [0.3, 0.0282],
    [0.5, 0.0306],
    [0.75, 0.034],
]);
const SHIN_LIGHT = studio({
    base: 0.83,
    key: 0.24,
    edge: 0.05,
    up: 0,
    down: 0,
});
/**
 * The legs below the trousers, and what is `worn` on them, from the top
 * down: sleeves and socks. Each has rows of a height and how thick it is
 * there, a dye, and maybe a small logo on its outer side, at `print`. Skin
 * shows where there is nothing on it. The trousers end at `hem`.
 */
export function buildShins(mesh, skeleton, worn = [], hem = 1) {
    const AROUND = 8;
    const bare = { dye: "skin", light: SHIN_LIGHT };
    for (const side of [-1, 1]) {
        const which = side < 0 ? "left" : "right";
        const [hip, knee, foot] = ["UpperLeg", "LowerLeg", "Foot"].map((name) =>
            skeleton.at(which + name)
        );
        /** The middle of a leg at a height, and the bones it goes with. */
        const middle = (y) => {
            const above = y > knee[1];
            const [a, b] = above ? [hip, knee] : [knee, foot];
            const t = (y - a[1]) / (b[1] - a[1]);
            const bend = smooth(knee[1] + 0.07, knee[1] - 0.07, y);
            return [
                a.map((v, i) => mix(v, b[i], t)),
                goesWith(
                    [which + "UpperLeg", 1 - bend],
                    [which + "LowerLeg", bend]
                ),
            ];
        };
        const ring = (y, out, paint, lean = 0) => {
            const [mid, bones] = middle(y);
            const r = SHIN(y) + out;
            return Array.from({ length: AROUND }, (_, k) => {
                const w = ((k + 0.5) / AROUND) * Math.PI * 2;
                const [u, v] = [Math.sin(w), Math.cos(w)];
                return mesh.vertex(
                    [mid[0] + u * r, y, mid[2] - v * r],
                    [u, lean, -v],
                    bones,
                    paint
                );
            });
        };
        /** On the side that looks outwards; its right is ahead there. */
        const small = (at, out) => {
            const [mid, bones] = middle(at);
            const r = (SHIN(at) + out) * Math.cos(Math.PI / AROUND) + 0.0008;
            const half = 0.0106;
            const high = (half * SMALL.height) / SMALL.width;
            print(
                mesh,
                [1, -1].map((v) =>
                    [-1, 1].map((u) => [
                        mid[0] + side * r,
                        at + v * high,
                        mid[2] - side * u * half,
                    ])
                ),
                [-1, 1],
                [side, 0, 0],
                bones
            );
        };
        if (!worn.length)
            tube(
                mesh,
                // From well under the trousers down, over the knee if need be.
                (hem < 0.5
                    ? [hem + 0.08, 0.36, SHOE]
                    : [0.74, 0.6, 0.5, SHOE]
                ).map((y) => ring(y, 0, bare))
            );
        worn.forEach(({ rows, dye: cloth, pale, print: at }, i) => {
            const paint = {
                dye: cloth,
                light: pale ? TIGHT.pale : TIGHT.legs,
                deep: 0.5,
            };
            tube(
                mesh,
                rows.map(([y, out]) => ring(y, out, paint))
            );
            if (at) small(at, rows[0][1]);
            // Its edges are turned in, and between two of them there is skin.
            const edge = ([y, out], lean, light) => {
                const lit = { dye: cloth, light: () => light, deep: 0 };
                tube(mesh, [
                    ring(y, out, lit, lean),
                    ring(y + lean * 0.0012, -0.001, lit, lean),
                ]);
            };
            const [first, last] = [rows[0], rows[rows.length - 1]];
            if (i) edge(first, 2, 1.05);
            if (last[0] <= SHOE) return;
            edge(last, -2, pale ? 0.62 : 0.3);
            const skin = { ...bare, deep: 0.25 };
            tube(
                mesh,
                [last[0], worn[i + 1]?.rows[0][0] ?? SHOE].map((y) =>
                    ring(y, 0, skin)
                )
            );
        });
    }
}
