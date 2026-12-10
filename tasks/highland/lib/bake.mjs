// Light baked into the vertices: an overcast sky (brighter overhead, a
// soft glow where the hidden sun is), what each point can see of it past
// the cottage, the trees' crowns and the ground, a little bounce light,
// and the warm fire and lantern indoors. The scene is drawn unlit, so this
// is all the light it has, and it costs nothing to draw.
import * as THREE from "three";
import {
    mergeGeometries,
    mergeVertices,
} from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { MeshBVH } from "three-mesh-bvh";
import { random } from "./parts.mjs";

const SUN = new THREE.Vector3(-0.55, 0.62, 0.45).normalize();

/** Radiance of the overcast sky in a direction (y up). */
export function sky(d) {
    const up = Math.max(0, d.y);
    const glow = Math.pow(Math.max(0, d.dot(SUN)), 6);
    return 0.62 + 0.5 * up + 0.45 * glow;
}

/** Splits triangles until no edge is longer than `max` (non-indexed in, out). */
export function subdivide(geometry, max) {
    const names = Object.keys(geometry.attributes);
    const src = names.map((n) => geometry.attributes[n]);
    const out = names.map(() => []);
    const corner = (i) =>
        src.map((a) =>
            Array.from(
                { length: a.itemSize },
                (_, k) => a.array[i * a.itemSize + k]
            )
        );
    const lerp = (p, q) =>
        p.map((attr, ai) => attr.map((v, k) => (v + q[ai][k]) / 2));
    const pos = (c) => new THREE.Vector3(...c[0]);
    const posIndex = names.indexOf("position");
    const emit = (c) => c.forEach((attr, ai) => out[ai].push(...attr));
    const split = (a, b, c, depth) => {
        const pa = new THREE.Vector3(...a[posIndex]);
        const pb = new THREE.Vector3(...b[posIndex]);
        const pc = new THREE.Vector3(...c[posIndex]);
        const ab = pa.distanceTo(pb);
        const bc = pb.distanceTo(pc);
        const ca = pc.distanceTo(pa);
        const longest = Math.max(ab, bc, ca);
        if (longest <= max || depth > 14) {
            emit(a);
            emit(b);
            emit(c);
            return;
        }
        if (longest === ab) {
            const m = lerp(a, b);
            split(a, m, c, depth + 1);
            split(m, b, c, depth + 1);
        } else if (longest === bc) {
            const m = lerp(b, c);
            split(a, b, m, depth + 1);
            split(a, m, c, depth + 1);
        } else {
            const m = lerp(c, a);
            split(a, b, m, depth + 1);
            split(m, b, c, depth + 1);
        }
    };
    void pos;
    const count = geometry.attributes.position.count;
    for (let i = 0; i < count; i += 3)
        split(corner(i), corner(i + 1), corner(i + 2), 0);
    const g = new THREE.BufferGeometry();
    names.forEach((n, ai) =>
        g.setAttribute(
            n,
            new THREE.Float32BufferAttribute(out[ai], src[ai].itemSize)
        )
    );
    return g;
}

/** World-projected UVs, chosen per triangle by which way it faces. */
export function boxUv(geometry, tile) {
    const p = geometry.attributes.position;
    const uv = new Float32Array(p.count * 2);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 3) {
        a.fromBufferAttribute(p, i);
        b.fromBufferAttribute(p, i + 1);
        c.fromBufferAttribute(p, i + 2);
        n.subVectors(c, b).cross(a.clone().sub(b)).normalize();
        const ax = Math.abs(n.x);
        const ay = Math.abs(n.y);
        const az = Math.abs(n.z);
        for (let k = 0; k < 3; k++) {
            const v = [a, b, c][k];
            let u;
            let w;
            if (ay >= ax && ay >= az) {
                u = v.x;
                w = -v.z;
            } else if (ax >= az) {
                u = n.x > 0 ? -v.z : v.z;
                w = v.y;
            } else {
                u = n.z > 0 ? v.x : -v.x;
                w = v.y;
            }
            uv[(i + k) * 2] = u / tile;
            uv[(i + k) * 2 + 1] = w / tile;
        }
    }
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

/** A BVH over everything that blocks light. */
export function occluders(parts, shades) {
    const list = [];
    for (const part of parts) {
        if (!part.occluder) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", part.geometry.attributes.position.clone());
        list.push(g.index ? g.toNonIndexed() : g);
    }
    for (const s of shades) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", s.attributes.position.clone());
        if (s.index) g.setIndex(s.index.clone());
        list.push(g.index ? g.toNonIndexed() : g);
    }
    const merged = mergeGeometries(list, false);
    return new MeshBVH(merged);
}

/**
 * Lights one part in place: adds a `color` attribute (rgba, linear 0..1).
 * `rays` sky samples a vertex.
 */
export function lightPart(part, bvh, lamps, { rays = 32 } = {}) {
    const g = part.geometry;
    const p = g.attributes.position;
    const nrm = g.attributes.normal;
    const alpha = g.attributes.alpha;
    const rand = random(p.count * 7 + 3);
    const colors = new Float32Array(p.count * 4);
    const base = part.color ?? [1, 1, 1];
    const ray = new THREE.Ray();
    const pos = new THREE.Vector3();
    const n = new THREE.Vector3();
    const t1 = new THREE.Vector3();
    const t2 = new THREE.Vector3();
    const d = new THREE.Vector3();
    const count = part.card ? Math.max(8, rays >> 1) : rays;
    for (let i = 0; i < p.count; i++) {
        pos.fromBufferAttribute(p, i);
        if (part.card) n.set(0, 1, 0);
        else n.fromBufferAttribute(nrm, i).normalize();
        // A tangent frame around the normal.
        t1.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0)
            .cross(n)
            .normalize();
        t2.crossVectors(n, t1);
        const origin = pos.clone().addScaledVector(n, part.card ? 0.15 : 0.03);
        let sum = 0;
        for (let k = 0; k < count; k++) {
            // Cosine-weighted direction.
            const r1 = (k + rand()) / count;
            const r2 = rand() * Math.PI * 2;
            const r = Math.sqrt(r1);
            d.copy(n)
                .multiplyScalar(Math.sqrt(1 - r1))
                .addScaledVector(t1, r * Math.cos(r2))
                .addScaledVector(t2, r * Math.sin(r2))
                .normalize();
            ray.set(origin, d);
            const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, 80);
            if (!hit) sum += d.y < 0 ? 0.28 : sky(d);
            else sum += hit.distance < 1.2 ? 0.1 : 0.2; // bounce off walls, ground, crowns
        }
        let light = sum / count;
        let warm = [0, 0, 0];
        for (const lamp of lamps) {
            const lp = new THREE.Vector3(...lamp.position);
            const to = lp.clone().sub(pos);
            const dist = to.length();
            if (dist > lamp.range) continue;
            to.normalize();
            const facing = part.card ? 1 : Math.max(0, to.dot(n));
            if (facing <= 0) continue;
            ray.set(pos.clone().addScaledVector(n, 0.03), to);
            const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, dist - 0.15);
            if (hit) continue;
            const fall =
                Math.pow(1 - dist / lamp.range, 2) / (1 + dist * dist * 0.35);
            warm = warm.map(
                (w, c) => w + lamp.color[c] * lamp.power * facing * fall
            );
        }
        // Overcast light is a touch cool; shade gets cooler still.
        const cool = Math.min(1, light);
        let rgb = [
            light * (0.95 + 0.04 * cool),
            light * (0.985 + 0.01 * cool),
            light * 1.03,
        ];
        rgb = rgb.map((v, c) => (v + warm[c]) * base[c]);
        if (part.mud) {
            // Mud splashed up the sides of the vehicle, thick near the ground.
            const above = pos.y - part.groundY;
            const mud =
                Math.max(0, Math.min(1, (0.95 - above) / 0.7)) *
                (0.55 + 0.45 * rand());
            const mudColor = [0.2, 0.15, 0.1];
            rgb = rgb.map((v, c) => v * (1 - mud) + mudColor[c] * light * mud);
        }
        colors.set([...rgb, alpha ? alpha.getX(i) : 1], i * 4);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 4));
}

/** Prepares a part for baking: subdivides it and gives it UVs and normals. */
export function preparePart(part, tile) {
    let g = part.geometry;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (part.uv === "box") {
        if (g.index) g = g.toNonIndexed();
        boxUv(g, tile);
    } else if (part.uv === "own" && g.attributes.uv && tile !== 1) {
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++)
            uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile);
    } else if (part.uv === "none") {
        g.deleteAttribute("uv");
    }
    if (part.subdivide > 0 && !g.index) g = subdivide(g, part.subdivide);
    if (!g.index) g = mergeVertices(g, 1e-4);
    part.geometry = g;
}
