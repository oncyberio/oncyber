// Building blocks for the scene: every visible piece is a "part" (a
// geometry in world metres plus the name of its material), every solid
// thing the visitor bumps into is a collider box. The scene file only
// places parts; bake.mjs lights them and glb.mjs writes them out.
import * as THREE from "three";

/** A seeded random source, so every build places the same plants. */
export function random(seed = 1) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Smooth value noise in 2D, roughly -1..1. */
export function noise2(seed = 7) {
    const rand = random(seed);
    const table = Array.from({ length: 256 }, () => rand() * 2 - 1);
    const perm = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [perm[i], perm[j]] = [perm[j], perm[i]];
    }
    const at = (x, z) => table[perm[(perm[x & 255] + z) & 255]];
    const fade = (t) => t * t * (3 - 2 * t);
    return (x, z) => {
        const x0 = Math.floor(x);
        const z0 = Math.floor(z);
        const fx = fade(x - x0);
        const fz = fade(z - z0);
        const a = at(x0, z0) + (at(x0 + 1, z0) - at(x0, z0)) * fx;
        const b = at(x0, z0 + 1) + (at(x0 + 1, z0 + 1) - at(x0, z0 + 1)) * fx;
        return a + (b - a) * fz;
    };
}

export class Builder {
    constructor() {
        /** @type {{ material: string, geometry: THREE.BufferGeometry, uv: string, tile: number, color?: number[], occluder: boolean, floor: boolean, card?: boolean }[]} */
        this.parts = [];
        /** @type {{ center: number[], size: number[], yaw: number }[]} */
        this.colliders = [];
        /** Shapes that only shade the bake (tree crowns). */
        this.shades = [];
        /** Warm lights the bake adds (fire, lantern). */
        this.lamps = [];
    }

    /**
     * Adds a geometry. `uv` is "box" (world-projected, `tile` metres a
     * repeat), "own" (the geometry's UVs, scaled by 1 / tile), or "none".
     */
    add(geometry, material, options = {}) {
        const g = geometry.index ? geometry.toNonIndexed() : geometry;
        this.parts.push({
            material,
            geometry: g,
            uv: options.uv ?? "box",
            tile: options.tile ?? null,
            color: options.color,
            collide: Boolean(options.collide),
            mud: Boolean(options.mud),
            groundY: options.groundY ?? 0,
            backdrop: Boolean(options.backdrop),
            occluder: options.occluder ?? true,
            floor: Boolean(options.floor),
            card: Boolean(options.card),
            subdivide: options.subdivide ?? 0.6,
        });
        return g;
    }

    /** An axis-aligned box (then turned by yaw about its centre). */
    box(center, size, material, options = {}) {
        const g = new THREE.BoxGeometry(...size);
        const m = new THREE.Matrix4().compose(
            new THREE.Vector3(...center),
            new THREE.Quaternion().setFromAxisAngle(
                new THREE.Vector3(0, 1, 0),
                options.yaw ?? 0
            ),
            new THREE.Vector3(1, 1, 1)
        );
        if (options.matrix) m.premultiply(options.matrix);
        g.applyMatrix4(m);
        if (material) this.add(g, material, options);
        return g;
    }

    /** A collider box the visitor cannot walk through. */
    collide(center, size, yaw = 0, matrix = null) {
        if (matrix) {
            const p = new THREE.Vector3(...center).applyMatrix4(matrix);
            const e = new THREE.Euler().setFromRotationMatrix(matrix);
            this.colliders.push({ center: p.toArray(), size, yaw: yaw + e.y });
            return;
        }
        this.colliders.push({ center, size, yaw });
    }

    /** Places a geometry built at the origin, then adds it. */
    place(geometry, position, material, options = {}) {
        const m = new THREE.Matrix4().compose(
            new THREE.Vector3(...position),
            new THREE.Quaternion().setFromEuler(
                new THREE.Euler(
                    options.rx ?? 0,
                    options.ry ?? 0,
                    options.rz ?? 0,
                    "YXZ"
                )
            ),
            new THREE.Vector3(...(options.scale ?? [1, 1, 1]))
        );
        if (options.matrix) m.premultiply(options.matrix);
        geometry.applyMatrix4(m);
        return this.add(geometry, material, options);
    }

    /**
     * Crossed upright quads wearing a cut-out picture (plants, trees).
     * `base` is where the picture's bottom centre stands.
     */
    card(material, base, width, height, options = {}) {
        const planes = options.planes ?? 2;
        const yaw = options.yaw ?? 0;
        const g = [];
        for (let i = 0; i < planes; i++) {
            const a = yaw + (i * Math.PI) / planes;
            const p = new THREE.PlaneGeometry(width, height);
            p.translate(0, height / 2, 0);
            if (options.lean) p.rotateX(options.lean);
            p.rotateY(a);
            p.translate(...base);
            g.push(p);
        }
        for (const p of g)
            this.add(p, material, {
                uv: "own",
                occluder: false,
                card: true,
                subdivide: options.subdivide ?? 0,
            });
    }
}

/** A tapered cylinder from a to b (tree trunks, poles, logs, wires). */
export function rod(a, b, r0, r1 = r0, segments = 10, caps = true) {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const length = va.distanceTo(vb);
    const g = new THREE.CylinderGeometry(r1, r0, length, segments, 1, !caps);
    g.translate(0, length / 2, 0);
    const dir = vb.clone().sub(va).normalize();
    g.applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            dir
        )
    );
    g.translate(va.x, va.y, va.z);
    return g;
}

/** A sagging wire between two points, as a thin tube. */
export function wire(a, b, sag, radius = 0.012) {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const points = [];
    for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const p = va.clone().lerp(vb, t);
        p.y -= sag * 4 * t * (1 - t);
        points.push(p);
    }
    return new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(points),
        48,
        radius,
        4,
        false
    );
}

/** A gable: the triangle of wall above the eaves, `depth` thick along x. */
export function gable(x, depth, width, eave, ridge) {
    const shape = new THREE.Shape();
    shape.moveTo(-width / 2, 0);
    shape.lineTo(width / 2, 0);
    shape.lineTo(0, ridge - eave);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    // Shape in the x-y plane, extruded along z: turn it to face along x.
    g.translate(0, 0, -depth / 2);
    g.rotateY(Math.PI / 2);
    g.translate(x, eave, 0);
    return g;
}
