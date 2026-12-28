// A gold crown for a round head.
import { texel } from "./head.mjs";
import { add, cross, curve, dot, mix, smooth, sub, unit } from "./maths.mjs";

/** How bright polished gold is on its way round, from behind to behind. */
const SHINE = curve([
    [-Math.PI, 0.5],
    [-2.6, 0.95],
    [-2.0, 0.2],
    [-1.4, 1],
    [-1.05, 0.5],
    [-0.86, 0.18],
    [-0.7, 0.3],
    [-0.47, 0.88],
    [-0.33, 1],
    [-0.2, 0.92],
    [0, 0.64],
    [0.22, 0.22],
    [0.45, 0.05],
    [0.6, 0.1],
    [0.75, 0.26],
    [1.05, 0.75],
    [1.35, 1],
    [2.0, 0.25],
    [2.6, 0.8],
    [Math.PI, 0.5],
]);
/** Gold from its deepest (0) to a highlight (1), and further to white. */
const gold = (dye, k) => {
    const [deep, plain, light] = ["leaf2", "metal", "button"].map((name) =>
        dye(name, 1)
    );
    return deep.map((v, i) => {
        const some = mix(v, plain[i], smooth(0, 0.55, k));
        const much = mix(some, light[i], smooth(0.45, 1, k));
        return mix(much, 252 - 26 * i, smooth(1, 1.6, k));
    });
};

/**
 * A crown that floats over the head, tipped back and to one side: a round
 * rim, a wall that opens upward, and a ball on every point. `at` is the
 * middle of its rim, `lean` how far it tips to the left and back, `turn`
 * where its first point is. From below it is closed, just under the points.
 */
export function buildCrown(mesh, place, top, look) {
    const { at, lean, radius, points, turn } = look;
    const [left, back] = lean;
    const [RIM, LOW, HIGH, THICK] = [0.0078, 0.062, 0.141, 0.006];
    const up = unit([
        -Math.sin(left) * Math.cos(back),
        -Math.cos(left) * Math.cos(back),
        Math.sin(back),
    ]);
    const ahead = unit(cross(cross(up, [0, 0, -1]), up));
    const aside = cross(ahead, up);
    /** A place by the angle round it, how far out and how high; its way out. */
    const spot = (angle, r, h) => {
        const way = add(
            ahead.map((v) => v * Math.cos(angle)),
            aside,
            Math.sin(angle)
        );
        return [add(add(at, way, r), up, h), way];
    };
    /** And back: where on the crown a place is. */
    const whereIs = (p) => {
        const d = sub([p[0], top - p[1], p[2]], at);
        return [
            Math.atan2(dot(d, aside), dot(d, ahead)),
            Math.hypot(dot(d, aside), dot(d, ahead)),
            dot(d, up),
        ];
    };
    const wide = (h) => radius + 0.075 * h;
    const PART = (Math.PI * 2) / points;
    /** The upper edge: straight from every low place to the next point. */
    const edge = (angle) => {
        const k =
            Math.abs((((((angle - turn) / PART) % 1) + 1.5) % 1) - 0.5) * 2;
        return mix(HIGH, LOW, k);
    };

    /** A closed row of places, `count` of them, on the sheet or in a dye. */
    const ring = (count, r, h, tilt, band, v, light) =>
        Array.from({ length: count + (band ? 1 : 0) }, (_, i) => {
            const angle = turn + (i / count) * Math.PI * 2;
            const high = typeof h === "function" ? h(angle) : h;
            const [p, way] = spot(angle, r(high), high);
            const n = unit(
                add(
                    way.map((x) => x * tilt[0]),
                    up,
                    tilt[1]
                )
            );
            return place(
                p,
                n,
                1,
                band
                    ? { at: texel(band, i / count, v(high)) }
                    : { dye: "metal", light: () => light, deep: 0 }
            );
        });
    const wall = (rows, options) => {
        const start = mesh.tris.length;
        rows.reduce((a, b) => (mesh.strip(a, b, options), b));
        mesh.face(start);
    };
    const ROUND = points * 4;
    const onRim = (r, h, tilt, v) =>
        ring(
            ROUND,
            () => r,
            h,
            tilt,
            "rim",
            () => v
        );
    wall(
        [
            onRim(radius, RIM * 2, [0.5, 0.85], 0),
            onRim(radius + RIM, RIM * 0.8, [1, 0], 0.45),
            onRim(radius - RIM * 1.25, -RIM * 0.2, [-0.35, -0.9], 1),
        ],
        { part: "rim" }
    );
    const side = (band, thin, h, tilt) =>
        ring(
            points * 2,
            (high) => wide(high) - thin,
            h,
            tilt,
            band,
            (high) => (band === "wall" ? 1 - high / HIGH : high / HIGH)
        );
    wall([side("wall", 0, RIM * 1.4, [1, 0]), side("wall", 0, edge, [1, 0])], {
        part: "wall",
    });
    wall(
        [
            side("inside", THICK * 0.4, RIM * 0.2, [-1, 0]),
            side("inside", 0, edge, [-1, 0]),
        ],
        { part: "inside" }
    );
    // Seen from below it is closed.
    const start = mesh.tris.length;
    const lid = (angle, r) => {
        const [p] = spot(angle, r, LOW * 0.96);
        // Darker at the front, where the wall is over it.
        const light =
            0.34 + 0.07 * smooth(-radius, radius, r * -Math.cos(angle));
        return place(
            p,
            up.map((v) => -v),
            1,
            {
                dye: "leaf2",
                light: () => light,
                deep: 0,
            }
        );
    };
    mesh.fan(
        lid(0, 0),
        Array.from({ length: points * 2 }, (_, i) =>
            lid(turn + (i / points) * Math.PI, wide(LOW) - THICK * 0.45)
        )
    );
    mesh.face(start);
    // The balls, all on one small round picture of a ball, which is the same
    // from ahead and from behind.
    const SIZE = 0.0172;
    const BALL = { x: 440, y: 866, radius: 21 };
    for (let k = 0; k < points; k++) {
        const from = mesh.tris.length;
        const [middle] = spot(turn + k * PART, wide(HIGH), HIGH + 0.005);
        const on = (down, angle) => {
            const [a, b, c] = [
                Math.sin(down) * Math.cos(angle),
                Math.cos(down),
                Math.sin(down) * Math.sin(angle),
            ];
            const n = add(
                add(
                    ahead.map((v) => v * a),
                    up,
                    b
                ),
                aside,
                c
            );
            return place(add(middle, n, SIZE), n, 1, {
                at: [BALL.x + c * BALL.radius, BALL.y - b * BALL.radius],
            });
        };
        const five = (down, first) =>
            Array.from({ length: 5 }, (_, i) =>
                on(down, first + (i / 5) * Math.PI * 2)
            );
        const part = "ball";
        const rings = [0.78, 1.57, 2.36].map((down, i) =>
            five(down, (i * Math.PI) / 5)
        );
        mesh.fan(on(0, 0), rings[0], { part });
        for (const [row, a] of rings.slice(0, -1).entries()) {
            // Each ring is turned half a step from the one over it.
            const b = rings[row + 1];
            for (let i = 0; i < 5; i++) {
                const j = (i + 1) % 5;
                mesh.tri(a[i], b[i], a[j], part);
                mesh.tri(a[j], b[i], b[j], part);
            }
        }
        const [a, b, c, d, e] = rings[2];
        for (const [u, v] of [
            [b, c],
            [c, d],
            [d, e],
        ])
            mesh.tri(a, u, v, part);
        mesh.face(from);
    }

    const painted = (paint) => {
        const f = ({ p, dye, x, y }) => paint(whereIs(p), dye, x, y);
        f.fine = true;
        return f;
    };
    return {
        wall: painted(([angle, , h], dye) => {
            // Bright along the edges of its points, dark over the rim.
            const under = (edge(angle) - h) * 0.7;
            const k =
                SHINE(angle) -
                0.35 * smooth(RIM * 3.4, RIM * 1.6, h) +
                0.12 * smooth(0.05, 0.13, h);
            return gold(dye, mix(1.45, k, smooth(0.001, 0.0052, under)));
        }),
        rim: painted(([angle, r, h], dye) => {
            const round = Math.atan2(h - RIM * 0.8, r - radius);
            const over = smooth(-1.1, 1.0, round);
            return gold(dye, SHINE(angle) * over + 0.35 * over - 0.05);
        }),
        // Lit by the head under it, dark further up, and over the lid, where
        // it can only be seen from above, bright again.
        inside: painted(([angle, , h], dye) => {
            const shine = SHINE(-angle);
            if (h > LOW * 1.1)
                return dye(
                    "metal",
                    mix(0.62, 0.95, shine) - 0.9 * (LOW - h + 0.03)
                );
            const deep = smooth(0, LOW * 0.96, h);
            return dye("leaf2", mix(mix(0.6, 1.02, shine), 0.4, deep));
        }),
        ball: painted((_, dye, x, y) => {
            const [u, v] = [
                (x + 0.5 - BALL.x) / BALL.radius,
                (y + 0.5 - BALL.y) / BALL.radius,
            ];
            const lamp = Math.hypot(u + 0.32, v + 0.3);
            const far = Math.hypot(u, v);
            return gold(
                dye,
                0.42 +
                    0.62 * smooth(0.62, 0.05, lamp) +
                    0.5 * smooth(0.72, 1, far) * (0.55 - 0.45 * v) -
                    0.28 * smooth(0.1, 0.8, v) * smooth(1, 0.6, far)
            );
        }),
    };
}
