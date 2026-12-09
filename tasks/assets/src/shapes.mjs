// Modular pieces written as code: polygons in metres, glTF frame (y up),
// centred on the origin. Kept to flat faces, which is what hotspot
// texturing wants: every flat face gets a rectangle of the atlas.

/** Polygons to a flat triangle list (fan per polygon; polygons are convex). */
export function triangulate(polygons) {
    const positions = [];
    for (const poly of polygons) {
        for (let i = 1; i + 1 < poly.length; i++) {
            positions.push(...poly[0], ...poly[i], ...poly[i + 1]);
        }
    }
    return { positions: Float32Array.from(positions) };
}

/** Turns a convex polygon to face away from `centre` (default the origin). */
function outward(poly, centre = [0, 0, 0]) {
    const [a, b, c] = poly;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
    ];
    const m = [0, 1, 2].map(
        (k) => poly.reduce((s, p) => s + p[k], 0) / poly.length - centre[k],
    );
    return n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0
        ? poly.slice().reverse()
        : poly;
}

/** Orders four points of a planar quad around its centre. */
function ring(points, normal) {
    const c = [0, 1, 2].map(
        (k) => points.reduce((s, p) => s + p[k], 0) / points.length,
    );
    // A basis in the plane.
    const ref = Math.abs(normal[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = [
        ref[1] * normal[2] - ref[2] * normal[1],
        ref[2] * normal[0] - ref[0] * normal[2],
        ref[0] * normal[1] - ref[1] * normal[0],
    ];
    const v = [
        normal[1] * u[2] - normal[2] * u[1],
        normal[2] * u[0] - normal[0] * u[2],
        normal[0] * u[1] - normal[1] * u[0],
    ];
    const angle = (p) => {
        const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
        return Math.atan2(
            d[0] * v[0] + d[1] * v[1] + d[2] * v[2],
            d[0] * u[0] + d[1] * u[1] + d[2] * u[2],
        );
    };
    return points.slice().sort((a, b) => angle(a) - angle(b));
}

/**
 * A box of size [x, y, z] with its edges chamfered by `bevel` metres (0 for
 * sharp). 6 faces, 12 edge strips, 8 corner triangles.
 */
export function bevelBox([sx, sy, sz], bevel = 0) {
    const h = [sx / 2, sy / 2, sz / 2];
    const b = Math.min(bevel, ...h.map((v) => v * 0.45));
    const polys = [];
    const point = (spec) => spec;
    if (b <= 0) {
        for (let a = 0; a < 3; a++) {
            for (const s of [-1, 1]) {
                const [c, e] = [0, 1, 2].filter((k) => k !== a);
                const pts = [];
                for (const sc of [-1, 1])
                    for (const se of [-1, 1]) {
                        const p = [0, 0, 0];
                        p[a] = s * h[a];
                        p[c] = sc * h[c];
                        p[e] = se * h[e];
                        pts.push(p);
                    }
                const n = [0, 0, 0];
                n[a] = s;
                polys.push(outward(ring(pts, n)));
            }
        }
        return polys;
    }
    for (let a = 0; a < 3; a++) {
        const [c, e] = [0, 1, 2].filter((k) => k !== a);
        for (const s of [-1, 1]) {
            const pts = [];
            for (const sc of [-1, 1])
                for (const se of [-1, 1]) {
                    const p = [0, 0, 0];
                    p[a] = s * h[a];
                    p[c] = sc * (h[c] - b);
                    p[e] = se * (h[e] - b);
                    pts.push(point(p));
                }
            const n = [0, 0, 0];
            n[a] = s;
            polys.push(outward(ring(pts, n)));
        }
    }
    for (let a = 0; a < 3; a++) {
        for (let c = a + 1; c < 3; c++) {
            const e = 3 - a - c;
            for (const sa of [-1, 1])
                for (const sc of [-1, 1]) {
                    const pts = [];
                    for (const se of [-1, 1]) {
                        const p = [0, 0, 0];
                        p[a] = sa * h[a];
                        p[c] = sc * (h[c] - b);
                        p[e] = se * (h[e] - b);
                        const q = [0, 0, 0];
                        q[a] = sa * (h[a] - b);
                        q[c] = sc * h[c];
                        q[e] = se * (h[e] - b);
                        pts.push(p, q);
                    }
                    const n = [0, 0, 0];
                    n[a] = sa;
                    n[c] = sc;
                    const l = Math.hypot(...n);
                    polys.push(
                        outward(
                            ring(
                                pts,
                                n.map((v) => v / l),
                            ),
                        ),
                    );
                }
        }
    }
    for (const sx_ of [-1, 1])
        for (const sy_ of [-1, 1])
            for (const sz_ of [-1, 1]) {
                const s = [sx_, sy_, sz_];
                const tri = [0, 1, 2].map((a) => {
                    const p = [0, 1, 2].map((k) => s[k] * (h[k] - b));
                    p[a] = s[a] * h[a];
                    return p;
                });
                polys.push(outward(tri));
            }
    return polys;
}

/** Moves polygons by an offset. */
export function moved(polygons, [x, y, z]) {
    return polygons.map((p) => p.map((v) => [v[0] + x, v[1] + y, v[2] + z]));
}

/**
 * A piece from its spec: `box` [x, y, z] with optional `bevel`, or `parts`,
 * a list of { box, bevel, at } boxes joined into one piece (a panel with a
 * frame, a bench on legs).
 */
export function pieceGeometry(spec) {
    if (spec.box) return triangulate(bevelBox(spec.box, spec.bevel ?? 0));
    if (spec.parts) {
        const all = [];
        for (const part of spec.parts)
            all.push(
                ...moved(
                    bevelBox(part.box, part.bevel ?? 0),
                    part.at ?? [0, 0, 0],
                ),
            );
        return triangulate(all);
    }
    throw new Error(`piece ${spec.id}: give box, parts, or glb`);
}
