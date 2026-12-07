/**
 * Paints a person's pictures for viewers that cannot run the shaders:
 * colour, fine relief and shine, all into one square laid out as the
 * mesh's texture coordinates say. Everything is worked out from the
 * shape and a few numbers, as the shaders do it; nothing is a photo.
 */
import { eyeBall } from "./eyeball";
import type { EyeLook } from "./eyeball";
import type { FaceMaps } from "./face";
import { cells, layered, mix, noise3, smooth } from "./noise";
import { wearer } from "./outfit";
import type { Outfit } from "./outfit";
import type { PersonData } from "./person";
import { skinTone, toSrgb8 } from "./tone";
import type { SkinLook } from "./tone";

export interface BakeLook {
    skin: SkinLook;
    eyes: EyeLook;
    outfit?: Outfit;
    /** Freckles, 0 to 1. */
    freckles?: number;
    /** Whether hair is worn over the scalp (the scalp is then in shade). */
    hair?: boolean;
}

export interface Baked {
    size: number;
    /** Four bytes a texel: colour as a picture stores it, and 255. */
    colour: Uint8Array;
    /** Four bytes a texel: the fine relief as a tangent-space normal. */
    normal: Uint8Array;
    /** Four bytes a texel: 255, roughness, 0 (metal), 255. */
    rough: Uint8Array;
}

const SKIN_GROUP = "M_Face";

export function bakePerson(
    data: PersonData,
    p: Float32Array,
    n: Float32Array,
    maps: FaceMaps,
    look: BakeLook,
    size = 2048
): Baked {
    const texels = size * size;
    const owner = new Int32Array(texels).fill(-1);
    const b1 = new Float32Array(texels);
    const b2 = new Float32Array(texels);
    const { index, src, uv } = data;
    const triangles = index.length / 3;
    const kind = new Uint8Array(triangles); // 0 not drawn, 1 skin, 2 gums, 3 teeth, 4 left eye, 5 right eye
    const kinds: Record<string, number> = {
        [SKIN_GROUP]: 1,
        M_GumsTongue: 2,
        M_Teeth: 3,
        M_ScleraLeft: 4,
        M_ScleraRight: 5,
    };
    for (const group of data.meta.groups) {
        const k = kinds[group.name] ?? 0;
        for (let t = group.start / 3; t < (group.start + group.count) / 3; t++)
            kind[t] = k;
    }
    // Centimetres a texel across and down, a triangle.
    const perU = new Float32Array(triangles);
    const perV = new Float32Array(triangles);
    for (let t = 0; t < triangles; t++) {
        if (!kind[t]) continue;
        const i0 = index[t * 3];
        const i1 = index[t * 3 + 1];
        const i2 = index[t * 3 + 2];
        const x0 = uv[i0 * 2] * size;
        const y0 = uv[i0 * 2 + 1] * size;
        const x1 = uv[i1 * 2] * size;
        const y1 = uv[i1 * 2 + 1] * size;
        const x2 = uv[i2 * 2] * size;
        const y2 = uv[i2 * 2 + 1] * size;
        const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
        if (Math.abs(det) < 1e-9) continue;
        const s0 = src[i0] * 3;
        const s1 = src[i1] * 3;
        const s2 = src[i2] * 3;
        let lu = 0;
        let lv = 0;
        for (let c = 0; c < 3; c++) {
            const e1 = p[s1 + c] - p[s0 + c];
            const e2 = p[s2 + c] - p[s0 + c];
            lu += ((e1 * (y2 - y0) - e2 * (y1 - y0)) / det) ** 2;
            lv += ((e2 * (x1 - x0) - e1 * (x2 - x0)) / det) ** 2;
        }
        perU[t] = Math.sqrt(lu);
        perV[t] = Math.sqrt(lv);
        const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2) - 0.5));
        const maxX = Math.min(size - 1, Math.ceil(Math.max(x0, x1, x2) - 0.5));
        const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2) - 0.5));
        const maxY = Math.min(size - 1, Math.ceil(Math.max(y0, y1, y2) - 0.5));
        for (let y = minY; y <= maxY; y++)
            for (let x = minX; x <= maxX; x++) {
                const px = x + 0.5 - x0;
                const py = y + 0.5 - y0;
                const w1 = (px * (y2 - y0) - (x2 - x0) * py) / det;
                const w2 = ((x1 - x0) * py - px * (y1 - y0)) / det;
                if (w1 < -0.02 || w2 < -0.02 || w1 + w2 > 1.02) continue;
                const at = y * size + x;
                owner[at] = t;
                b1[at] = w1;
                b2[at] = w2;
            }
    }

    const colour = new Float32Array(texels * 3);
    const rough = new Float32Array(texels);
    const height = new Float32Array(texels);

    const count = data.meta.nSrc;
    const region = (name: string) => {
        const k = data.regions.names.indexOf(name);
        return data.regions.values.subarray(k * count, (k + 1) * count);
    };
    const sock = region("mouth_sock");
    const outer = region("skin_exterior");
    const ears = region("ears");
    const balls = [
        eyeBall(p, data.eyes.left[0], data.eyes.left[1]),
        eyeBall(p, data.eyes.right[0], data.eyes.right[1]),
    ];
    // The mouth's front, to shade what lies behind it.
    let mouthFront = -1e9;
    const teeth = region("teeth");
    for (let v = 0; v < data.nHead; v++)
        if (teeth[v]) mouthFront = Math.max(mouthFront, p[v * 3 + 2]);
    const worn = look.outfit ? wearer(data, look.outfit) : null;
    const wrist = Math.abs(
        data.joints.find((j) => j.humanoid === "leftHand")?.at[0] ?? 70
    );
    const skin = look.skin;
    const hair = skin.hair;
    const freckles = look.freckles ?? 0;

    for (let at = 0; at < texels; at++) {
        const t = owner[at];
        if (t < 0) continue;
        const w1 = b1[at];
        const w2 = b2[at];
        const w0 = 1 - w1 - w2;
        const s0 = src[index[t * 3]];
        const s1 = src[index[t * 3 + 1]];
        const s2 = src[index[t * 3 + 2]];
        const lerp = (a: Float32Array, step: number, c: number) =>
            a[s0 * step + c] * w0 +
            a[s1 * step + c] * w1 +
            a[s2 * step + c] * w2;
        const x = lerp(p, 3, 0);
        const y = lerp(p, 3, 1);
        const z = lerp(p, 3, 2);
        const texel = Math.max(perU[t], perV[t]);
        let r = 0;
        let g = 0;
        let b = 0;
        let ro = 0.6;
        let h = 0;
        const k = kind[t];
        if (k === 1) {
            const rx = lerp(data.neutral, 3, 0);
            const ry = lerp(data.neutral, 3, 1);
            const rz = lerp(data.neutral, 3, 2);
            const cloth = s0 >= data.nHead && worn ? worn(rx, ry, rz) : null;
            if (cloth) {
                const outfit = look.outfit!;
                const garment =
                    cloth.piece === "sole"
                        ? outfit.shoes!
                        : outfit[cloth.piece]!;
                const base =
                    cloth.piece === "sole"
                        ? outfit.shoes!.sole
                        : garment.colour;
                const weave = garment.weave ?? 0;
                // Folds: ridges of slow noise, deeper where cloth is loose.
                const fold =
                    1 - Math.abs(layered(rx * 0.16, ry * 0.11, rz * 0.16, 3));
                const ridge = fold * fold * fold;
                // The weave: threads crossing, coarser for denim.
                const thread =
                    texel < 0.12
                        ? noise3(
                              (rx + ry) * 9,
                              (ry - rx) * 9 + rz * 9,
                              rz * 3
                          ) * smooth(0.12, 0.05, texel)
                        : 0;
                const worn2 = layered(rx * 0.35, ry * 0.2, rz * 0.35, 2);
                let shade =
                    0.96 + 0.04 * ridge + thread * (0.03 + 0.09 * weave);
                shade += weave * 0.12 * worn2;
                // Hems and the collar: a doubled edge.
                const hem =
                    cloth.piece === "sole" ? 0 : smooth(1.3, 0.9, cloth.inside);
                shade *= 1 - 0.08 * hem * smooth(0.9, 1.1, cloth.inside + 0.25);
                if (cloth.piece === "shoes" || cloth.piece === "sole") {
                    shade = 0.95 + 0.05 * noise3(rx * 2, ry * 2, rz * 2);
                    ro = cloth.piece === "sole" ? 0.75 : 0.5;
                    h = 0.2;
                } else {
                    ro = 0.82 + 0.1 * weave;
                    h =
                        0.12 +
                        0.05 * hem +
                        0.1 * ridge +
                        thread * 0.01 * (1 + weave);
                }
                r = base[0] * shade;
                g = base[1] * shade;
                b = base[2] * shade;
            } else {
                const zy = lerp(maps.zones, 4, 1);
                const lips = smooth(0.35, 0.75, lerp(maps.zones, 4, 2));
                const crease = lerp(maps.zones, 4, 3);
                const blotch = layered(x * 0.55, y * 0.55, z * 0.55, 3);
                const fine = texel < 0.2 ? layered(x * 9, y * 9, z * 9, 2) : 0;
                // Palms and soles hold little pigment.
                const down = -lerp(n, 3, 1);
                const palm =
                    s0 >= data.nHead && (Math.abs(rx) > wrist - 1 || ry < 3.5)
                        ? smooth(0.1, 0.6, down)
                        : 0;
                const spots =
                    freckles > 0
                        ? smooth(0.34, 0.2, cells(x * 4.6, y * 4.6, z * 4.6)) *
                          smooth(
                              -0.3,
                              0.3,
                              layered(x * 0.7 + 9, y * 0.7, z * 0.7, 2)
                          ) *
                          (s0 < data.nHead ? 0.25 + zy : 0.5)
                        : 0;
                const inside = lerp(sock, 1, 0);
                const blood = Math.max(
                    0,
                    skin.blood * (0.5 + zy) +
                        blotch * 0.05 +
                        fine * 0.04 +
                        crease * 0.25 +
                        lips * (0.75 - skin.melanin * 0.25) +
                        palm * 0.12 +
                        inside * 0.6
                );
                const melanin = Math.max(
                    0,
                    skin.melanin *
                        (1 + blotch * 0.05 + fine * 0.06) *
                        (1 - lips * 0.35) *
                        (1 - palm * 0.6) +
                        lips * 0.04 +
                        spots * freckles * 0.3
                );
                const tone = skinTone(melanin, blood);
                r = tone[0] * mix(1, 0.62, crease * 0.8);
                g = tone[1] * mix(1, 0.42, crease * 0.8);
                b = tone[2] * mix(1, 0.38, crease * 0.8);
                // Inside the mouth little light arrives.
                const dark = 1 - 0.75 * inside;
                r *= dark;
                g *= dark;
                b *= dark;

                // Brows: hairs lying along the brow.
                const along = lerp(maps.hairs, 4, 0);
                const across = lerp(maps.hairs, 4, 1);
                const length = Math.max(0.001, lerp(maps.hairs, 4, 2));
                const s = along / length;
                const thick =
                    mix(0.42, 0.12, smooth(0.35, 1, s)) *
                    mix(0.6, 1, smooth(0, 0.2, s));
                const edge = noise3(along * 9, across * 9, 1.7) * 0.07;
                const inBrow =
                    smooth(
                        thick + edge,
                        thick * 0.45 + edge,
                        Math.abs(across + 0.02)
                    ) *
                    smooth(-0.02, 0.1, s) *
                    smooth(1.02, 0.9, s) *
                    smooth(0.0005, 0.001, length);
                let browHair = 0.8;
                if (inBrow > 0) {
                    // Hairs as wide as the picture can show.
                    const pitch = Math.min(85, 0.3 / Math.max(texel, 1e-4));
                    const lean = mix(1.25, -0.12, smooth(0, 0.55, s));
                    const acrossHair =
                        across * Math.cos(lean) - along * Math.sin(lean);
                    const alongHair =
                        along * Math.cos(lean) + across * Math.sin(lean);
                    const strand =
                        noise3(
                            acrossHair * pitch,
                            alongHair * pitch * 0.07,
                            0
                        ) +
                        0.6 *
                            noise3(
                                acrossHair * pitch * 0.47,
                                alongHair * pitch * 0.04,
                                4.2
                            );
                    browHair = mix(
                        0.8,
                        smooth(-0.25, 0.3, strand),
                        smooth(20, 45, pitch)
                    );
                }
                const brow = inBrow * browHair * skin.brows;
                // The scalp: cropped hair, or the shade under worn hair.
                // Asked of the rule at this very place, so the hairline
                // is a smooth line however coarse the mesh is there.
                const scalp =
                    s0 < data.nHead &&
                    lerp(outer, 1, 0) > 0.5 &&
                    lerp(ears, 1, 0) < 0.5
                        ? maps.scalp(x, y, z)
                        : 0;
                const onScalp =
                    scalp > 0.01
                        ? smooth(
                              0.2,
                              0.85,
                              scalp + noise3(x * 7, y * 7, z * 7) * 0.2
                          )
                        : 0;
                const haired = Math.max(
                    brow,
                    onScalp * (look.hair ? 0.97 : 0.8)
                );
                const shade =
                    1 -
                    inBrow * skin.brows * 0.25 -
                    smooth(0.3, 0.7, scalp) * 0.3;
                const dim = look.hair && onScalp > brow ? 0.75 : 1;
                r = mix(r * shade, hair[0] * dim, haired);
                g = mix(g * shade, hair[1] * dim, haired);
                b = mix(b * shade, hair[2] * dim, haired);

                // Fine relief, no finer than the picture can hold.
                const keepFine = smooth(0.5, 0.15, texel * 28);
                const keepMid = smooth(0.5, 0.15, texel * 11);
                const mid =
                    keepMid > 0
                        ? cells(x * 11 + 7.3, y * 11 + 7.3, z * 11 + 7.3)
                        : 0;
                const pores = keepFine > 0 ? cells(x * 28, y * 28, z * 28) : 0;
                h =
                    (pores * 0.012 * keepFine + mid * 0.02 * keepMid) *
                    skin.relief *
                    (1 - lips * 0.5);
                // Lips: fine lines across them.
                if (lips > 0 && texel < 0.08)
                    h -=
                        lips *
                        0.012 *
                        (1 - Math.abs(noise3(x * 16, y * 2.5, z * 2.5)));
                const oily = skin.oil * (0.25 + 0.75 * zy);
                ro = Math.min(
                    1,
                    Math.max(
                        0.2,
                        0.66 -
                            oily * 0.24 -
                            lips * 0.22 +
                            mid * 0.08 * keepMid +
                            (1 - keepFine) * 0.07 +
                            haired * 0.25 +
                            crease * 0.15
                    )
                );
            }
        } else if (k === 2 || k === 3) {
            const depth = mix(
                0.3,
                1,
                smooth(mouthFront - 4.5, mouthFront - 0.2, z)
            );
            if (k === 3) {
                const tint = 0.94 + 0.06 * noise3(x * 3, y * 3, z * 3);
                r = 0.79 * depth * tint;
                g = 0.74 * depth * tint;
                b = 0.63 * depth * tint;
                ro = 0.22;
            } else {
                const bumps =
                    texel < 0.06 ? cells(x * 14, y * 14, z * 14) : 0.5;
                r = 0.42 * depth * (0.9 + 0.2 * bumps);
                g = 0.105 * depth;
                b = 0.11 * depth;
                ro = 0.32;
                h = bumps * 0.01;
            }
        } else {
            const ball = balls[k - 4];
            const rel = [
                x - ball.centre[0],
                y - ball.centre[1],
                z - ball.centre[2],
            ];
            const up =
                rel[0] * ball.axis[0] +
                rel[1] * ball.axis[1] +
                rel[2] * ball.axis[2];
            const off = rel.map((v, c) => v - ball.axis[c] * up);
            const rho = Math.hypot(off[0], off[1], off[2]);
            const irisRadius = ball.radius * 0.41;
            const limbus = ball.radius * 0.46;
            const q = up > 0 ? rho / irisRadius : 9;
            // A frame across the axis to measure the angle round the iris.
            const side = [ball.axis[2], 0, -ball.axis[0]];
            const sl = Math.hypot(side[0], side[2]) || 1;
            const sx =
                (off[0] * side[0] + off[2] * side[2]) /
                sl /
                Math.max(rho, 1e-5);
            const upv = [
                ball.axis[1] * side[2],
                ball.axis[2] * side[0] - ball.axis[0] * side[2],
                -ball.axis[1] * side[0],
            ];
            const sy =
                (off[0] * upv[0] + off[1] * upv[1] + off[2] * upv[2]) /
                sl /
                Math.max(rho, 1e-5);
            const e = look.eyes;
            const fibres = layered(sx * 9, sy * 9, q * 1.2, 3) * 0.6;
            const fineIris = noise3(sx * 34, sy * 34, q * 2.5);
            const ring =
                smooth(0.62, 0.36, q) * smooth(e.pupil, e.pupil + 0.12, q);
            const collar = noise3(sx * 5, sy * 5, 3.1) * 0.08;
            const toInner = Math.min(1, Math.max(0, ring * 0.85 + collar));
            let lit = Math.max(0.15, 0.75 + fibres * 0.55 + fineIris * 0.22);
            lit *= 1 - smooth(0.25, 0.6, -fibres) * 0.45;
            lit *= 1 - smooth(0.78, 1, q) * 0.8;
            lit *= 1 - smooth(e.pupil + 0.015, e.pupil - 0.015, q);
            // A fixed catch of light in the cornea keeps the eye alive.
            const iris = [0, 1, 2].map(
                (c) => mix(e.iris[c], e.inner[c], toInner) * lit
            );
            const away = smooth(limbus, ball.radius, rho);
            const veinNoise = layered(x * 5, y * 5, z * 5, 3) * 0.6;
            const veins =
                smooth(0.035, 0, Math.abs(veinNoise)) * (away * 0.9 + 0.1);
            let white = [0.7, 0.67, 0.64];
            white = white.map((v, c) =>
                mix(v, [0.8, 0.52, 0.47][c], away * 0.35)
            );
            white = white.map((v, c) =>
                mix(v, [0.62, 0.16, 0.13][c], veins * 0.55)
            );
            const inIris = smooth(1.04, 0.96, q);
            const rim = 1 - smooth(1.25, 1, q) * 0.35;
            const lid = 1 - lerp(maps.zones, 4, 3) * 0.7;
            r = mix(white[0] * rim, iris[0], inIris) * lid;
            g = mix(white[1] * rim, iris[1], inIris) * lid;
            b = mix(white[2] * rim, iris[2], inIris) * lid;
            ro = mix(0.12, 0.2, inIris);
        }
        colour[at * 3] = r;
        colour[at * 3 + 1] = g;
        colour[at * 3 + 2] = b;
        rough[at] = ro;
        height[at] = h;
    }

    const out: Baked = {
        size,
        colour: new Uint8Array(texels * 4),
        normal: new Uint8Array(texels * 4),
        rough: new Uint8Array(texels * 4),
    };
    for (let at = 0; at < texels; at++) {
        const t = owner[at];
        out.colour[at * 4 + 3] = 255;
        out.normal[at * 4 + 3] = 255;
        out.rough[at * 4 + 3] = 255;
        out.rough[at * 4] = 255;
        if (t < 0) continue;
        out.colour[at * 4] = toSrgb8(colour[at * 3]);
        out.colour[at * 4 + 1] = toSrgb8(colour[at * 3 + 1]);
        out.colour[at * 4 + 2] = toSrgb8(colour[at * 3 + 2]);
        out.rough[at * 4 + 1] = Math.round(rough[at] * 255);
        // The relief's slope, from its neighbours in the same patch.
        const x = at % size;
        const y = (at - x) / size;
        const hc = height[at];
        const near = (dx: number, dy: number) => {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= size || yy >= size) return hc;
            const o = owner[yy * size + xx];
            return o >= 0 && kind[o] === kind[t] ? height[yy * size + xx] : hc;
        };
        const su = Math.max(perU[t], 1e-4);
        const sv = Math.max(perV[t], 1e-4);
        const nx = -(near(1, 0) - near(-1, 0)) / (2 * su);
        const ny = (near(0, 1) - near(0, -1)) / (2 * sv);
        const l = Math.hypot(nx, ny, 1);
        out.normal[at * 4] = Math.round((nx / l) * 127.5 + 127.5);
        out.normal[at * 4 + 1] = Math.round((ny / l) * 127.5 + 127.5);
        out.normal[at * 4 + 2] = Math.round((1 / l) * 127.5 + 127.5);
    }
    spread(out, owner, size);
    return out;
}

/** Carries each patch's edge outward so its seams never show the gap. */
function spread(out: Baked, owner: Int32Array, size: number) {
    let filled = new Uint8Array(size * size);
    for (let at = 0; at < filled.length; at++)
        filled[at] = owner[at] >= 0 ? 1 : 0;
    for (let round = 0; round < 8; round++) {
        const next = new Uint8Array(filled);
        for (let y = 0; y < size; y++)
            for (let x = 0; x < size; x++) {
                const at = y * size + x;
                if (filled[at]) continue;
                let from = -1;
                if (x > 0 && filled[at - 1]) from = at - 1;
                else if (x < size - 1 && filled[at + 1]) from = at + 1;
                else if (y > 0 && filled[at - size]) from = at - size;
                else if (y < size - 1 && filled[at + size]) from = at + size;
                if (from < 0) continue;
                for (const map of [out.colour, out.normal, out.rough])
                    for (let c = 0; c < 4; c++)
                        map[at * 4 + c] = map[from * 4 + c];
                next[at] = 1;
            }
        filled = next;
    }
    // What is left takes a flat relief and a middling colour.
    for (let at = 0; at < filled.length; at++) {
        if (filled[at]) continue;
        out.colour.set([128, 100, 90, 255], at * 4);
        out.normal.set([128, 128, 255, 255], at * 4);
        out.rough.set([255, 160, 0, 255], at * 4);
    }
}

/**
 * The picture locks of hair are drawn with: eight different locks side
 * by side, each a bundle of strands that thins toward its tip. Four
 * bytes a texel, the fourth how solid it is.
 */
export function bakeLocks(width = 512, height = 256): Uint8Array {
    const out = new Uint8Array(width * height * 4);
    const cell = width / 9;
    for (let y = 0; y < height; y++) {
        const v = y / (height - 1); // 0 the root, 1 the tip
        for (let x = 0; x < width; x++) {
            const k = Math.min(8, Math.floor(x / cell));
            const u = (x - k * cell) / cell; // across the lock
            const at = (y * width + x) * 4;
            const strand = noise3(u * 26 + k * 37, v * 1.2, k * 9.1);
            const strand2 = noise3(u * 9 + k * 11, v * 0.7, k * 3.3);
            // Lighter and darker strands; the root in shade.
            const shade =
                (0.62 + 0.5 * strand + 0.22 * strand2) *
                mix(0.55, 1, smooth(0, 0.25, v));
            // Solid in the middle near the root; strands part toward the
            // tip and at the lock's sides.
            const middle = 1 - Math.abs(u * 2 - 1);
            const keep =
                smooth(0, 0.35, middle) * 1.3 +
                strand * 0.8 +
                strand2 * 0.5 -
                mix(-0.1, 1.5, v * v * v);
            const grey = toSrgb8(Math.max(0.05, shade));
            out[at] = out[at + 1] = out[at + 2] = grey;
            out[at + 3] = Math.round(255 * smooth(-0.12, 0.12, keep));
        }
    }
    return out;
}

/**
 * The picture short hair is drawn with, made to repeat: hair tips seen
 * from above, each texel's fourth byte how tall the hair there is, so
 * that higher copies of the scalp show only the taller hairs. `curly`
 * gives clumps of curls in place of single hairs.
 */
export function bakeFur(curly = false, size = 256): Uint8Array {
    const out = new Uint8Array(size * size * 4);
    const grid = curly ? 14 : 30;
    const hash = (x: number, y: number, k: number) => {
        const h =
            Math.sin(
                ((x + grid) % grid) * 127.1 +
                    ((y + grid) % grid) * 311.7 +
                    k * 74.7
            ) * 43758.5453;
        return h - Math.floor(h);
    };
    for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
            const gx = (x / size) * grid;
            const gy = (y / size) * grid;
            let best = 9;
            let tall = 0;
            let tone = 0;
            for (let j = -1; j <= 1; j++)
                for (let i = -1; i <= 1; i++) {
                    const cx = Math.floor(gx) + i;
                    const cy = Math.floor(gy) + j;
                    const d = Math.hypot(
                        cx + hash(cx, cy, 1) - gx,
                        cy + hash(cx, cy, 2) - gy
                    );
                    if (d < best) {
                        best = d;
                        tall = 0.62 + 0.38 * hash(cx, cy, 3);
                        tone = hash(cx, cy, 4);
                    }
                }
            const reach = curly ? 0.95 : 0.8;
            const top = Math.max(0, 1 - (best / reach) ** 2);
            const at = (y * size + x) * 4;
            const grey = toSrgb8(
                curly
                    ? 0.35 + 0.65 * top * (0.6 + 0.4 * tone)
                    : 0.55 + 0.45 * tone
            );
            out[at] = out[at + 1] = out[at + 2] = grey;
            out[at + 3] = Math.round(
                255 * Math.min(1, tall * Math.sqrt(top) * 1.15)
            );
        }
    return out;
}
