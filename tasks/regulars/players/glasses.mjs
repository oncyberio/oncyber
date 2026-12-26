// Black glasses for a round head.
import { AHEAD, SKULL } from "./head.mjs";
import { add, cross, dot, smooth, sub, unit } from "./maths.mjs";

const HALF = Math.PI / 2;
/** The glasses: the middle of a pane, half its size, how round its corners. */
export const PANES = {
    x: 0.1156,
    t: 0.2325,
    half: [0.0985, 0.0742],
    corner: [0.041, 0.056],
};

/** Black glasses: two thick panes with soft corners, a bridge, two arms. */
export function buildGlasses(
    mesh,
    place,
    { x: MIDDLE, t: HEIGHT, half, corner }
) {
    const TURN = 0.44;
    const THICK = 0.026;
    const BEVEL = 0.0075;
    const [c, s] = [Math.cos(TURN), Math.sin(TURN)];
    const [HIGH, WIDE] = [half[1], half[0] / c];
    /** From the middle of a pane, out and down on it, and out of it. */
    const at = ([a, b], by) => {
        const far = by + 0.009 * (1 - (a / WIDE) ** 2);
        return [
            MIDDLE + a * c - far * s,
            HEIGHT + b,
            AHEAD - 0.1795 + a * s - far * c,
        ];
    };
    const OUT = [-s, 0, -c];
    // Round one corner after the other; the sides between them are straight.
    const STEPS = 4;
    const [rx, ry] = [corner[0] / c, corner[1]];
    const outline = [
        [1, 1, 0],
        [-1, 1, 1],
        [-1, -1, 2],
        [1, -1, 3],
    ].flatMap(([u, v, quarter]) =>
        Array.from({ length: STEPS + 1 }, (_, i) => {
            const angle = (quarter + i / STEPS) * HALF;
            const way = [Math.cos(angle), Math.sin(angle)];
            const q = [
                u * (WIDE - rx) + way[0] * rx,
                v * (HIGH - ry) + way[1] * ry,
            ];
            return { q, way: unit([way[0] * ry, way[1] * rx, 0]) };
        })
    );
    const black = (light) => ({ dye: "frame", light: () => light, deep: 0.3 });
    // Light lies along the upper edge.
    const edge = (n) => 0.72 + 1.25 * smooth(0.15, 0.9, -n[1]);
    const wall = (n) => 0.55 + 0.7 * smooth(0.2, 1, -n[1]);
    for (const side of [1, -1]) {
        let start = mesh.tris.length;
        const ring = (inward, by, face, light) =>
            outline.map(({ q, way }) => {
                const spot = [q[0] - way[0] * inward, q[1] - way[1] * inward];
                const rim = [way[0] * c, way[1], way[0] * s];
                const n = unit(
                    add(
                        rim.map((v) => v * (1 - face)),
                        OUT,
                        face
                    )
                );
                return place(at(spot, by), n, side, black(light(n)));
            });
        const back = ring(0, -THICK / 2, 0, wall);
        const rim = ring(0, THICK / 2 - BEVEL, 0.1, edge);
        const lip = ring(BEVEL, THICK / 2, 0.8, edge);
        mesh.strip(back, rim, { closed: true });
        mesh.strip(rim, lip, { closed: true });
        const pane = (q) =>
            place(at(q, THICK / 2), OUT, side, {
                dye: "glass",
                light: () => 0.8 - 0.22 * (q[1] / HIGH) + 0.1 * (q[0] / WIDE),
                deep: 0,
            });
        mesh.fan(
            pane([0, 0]),
            outline.map(({ q, way }) =>
                pane([q[0] - way[0] * BEVEL, q[1] - way[1] * BEVEL])
            )
        );
        mesh.face(start);
        // The side that looks at the face.
        start = mesh.tris.length;
        const inner = ring(0, -THICK / 2, 0, () => 0.4);
        for (let i = 1; i < inner.length - 1; i++)
            mesh.tri(inner[0], inner[i], inner[i + 1]);
        turned(mesh, start, [s * side, 0, c]);
    }
    /**
     * A square bar: places on its way, half its width and height, which way is
     * across it. The side that lies on the skull can stay `open`.
     */
    const bar = (side, list, [wide, high], across, light, open = false) => {
        const start = mesh.tris.length;
        const rings = list.map((p, i) => {
            const out = typeof across === "function" ? across(i) : across;
            return [
                [-1, -1],
                [1, -1],
                [1, 1],
                [-1, 1],
            ].map(([a, b]) =>
                place(
                    add(add(p, out, a * wide), [0, 1, 0], b * high),
                    add(
                        out.map((v) => v * a),
                        [0, b, 0]
                    ),
                    side,
                    black(b < 0 ? light : light * 0.55)
                )
            );
        });
        rings.reduce((a, b) => (mesh.strip(a, b, { closed: !open }), b));
        mesh.face(start);
    };
    const nose = at([-WIDE * 0.985, 0], -0.002);
    bar(
        1,
        [
            [nose[0], HEIGHT, nose[2]],
            [0, HEIGHT, nose[2] - 0.006],
            [-nose[0], HEIGHT, nose[2]],
        ],
        [0.0085, 0.0135],
        [0, 0, -1],
        1.35
    );
    // The arms lie along the skull and go into it by the ear.
    const hinge = at([WIDE * 0.95, 0], -0.004);
    const along = [
        [-0.045, 0.0035],
        [0.036, 0.004],
        [0.047, -0.008],
    ].map(([z, out]) => {
        const r = Math.sqrt(SKULL ** 2 - (z - AHEAD) ** 2);
        return [r + out, HEIGHT - 0.02 + z * 0.12, z];
    });
    const arm = [[hinge[0], HEIGHT - 0.03, hinge[2]], ...along];
    for (const side of [1, -1])
        bar(
            side,
            arm,
            [0.0034, 0.0118],
            (i) => {
                const [a, b] = [
                    arm[Math.max(i - 1, 0)],
                    arm[Math.min(i + 1, 3)],
                ];
                return unit([b[2] - a[2], 0, a[0] - b[0]]);
            },
            1.2,
            true
        );
}

/** Turns the triangles from `from` on so that they face this way. */
function turned(mesh, from, [x, y, z]) {
    for (let t = from; t < mesh.tris.length; t++) {
        const [a, b, c] = mesh.tris[t];
        const [p, q, r] = [a, b, c].map((v) => mesh.p[v]);
        if (dot(cross(sub(q, p), sub(r, p)), [x, y, z]) < 0)
            mesh.tris[t] = [a, c, b];
        for (const v of [a, b, c]) mesh.n[v] = [x, y, z];
    }
}
