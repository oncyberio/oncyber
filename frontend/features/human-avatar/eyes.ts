/**
 * The eye: one closed surface (white and clear cornea in one), on which
 * the iris is found by bending the line of sight at the cornea and
 * following it to the iris's plane; the iris itself is drawn from
 * numbers (no picture).
 */
import * as THREE from "three/webgpu";
import {
    Fn,
    atan,
    attribute,
    varying,
    cameraPosition,
    cos,
    float,
    fract,
    floor,
    hash,
    length,
    mix,
    mx_fractal_noise_float,
    mx_noise_float,
    normalGeometry,
    normalLocal,
    normalize,
    positionGeometry,
    positionWorld,
    pow,
    refract,
    sin,
    smoothstep,
    transformNormalToView,
    uniform,
    uv,
    vec2,
    vec3,
    abs,
    max,
    min,
} from "three/tsl";

export interface EyeFrame {
    centre: THREE.Vector3;
    axis: THREE.Vector3;
    /** The eyeball's radius away from the cornea. */
    radius: number;
    /** How far along the axis the cornea's top is from the centre. */
    apex: number;
}

/** Reads an eyeball's centre, axis and size off its vertices. */
export function eyeFrame(p: Float32Array, from: number, to: number): EyeFrame {
    // Least-squares ball.
    const n = to - from;
    const ata = new Float64Array(16);
    const atb = new Float64Array(4);
    for (let i = from; i < to; i++) {
        const row = [2 * p[i * 3], 2 * p[i * 3 + 1], 2 * p[i * 3 + 2], 1];
        const b = p[i * 3] ** 2 + p[i * 3 + 1] ** 2 + p[i * 3 + 2] ** 2;
        for (let r = 0; r < 4; r++) {
            atb[r] += row[r] * b;
            for (let c = 0; c < 4; c++) ata[r * 4 + c] += row[r] * row[c];
        }
    }
    // Gauss.
    const a = Array.from({ length: 4 }, (_, r) => [
        ...ata.slice(r * 4, r * 4 + 4),
        atb[r],
    ]);
    for (let c = 0; c < 4; c++) {
        let best = c;
        for (let r = c + 1; r < 4; r++)
            if (Math.abs(a[r][c]) > Math.abs(a[best][c])) best = r;
        [a[c], a[best]] = [a[best], a[c]];
        for (let r = 0; r < 4; r++) {
            if (r === c) continue;
            const f = a[r][c] / a[c][c];
            for (let k = c; k < 5; k++) a[r][k] -= f * a[c][k];
        }
    }
    const s = a.map((row, i) => row[4] / row[i]);
    const centre = new THREE.Vector3(s[0], s[1], s[2]);
    let far = 0;
    const axis = new THREE.Vector3();
    const dists: number[] = [];
    for (let i = from; i < to; i++) {
        const d = Math.hypot(
            p[i * 3] - s[0],
            p[i * 3 + 1] - s[1],
            p[i * 3 + 2] - s[2]
        );
        dists.push(d);
        if (d > far) {
            far = d;
            axis.set(p[i * 3] - s[0], p[i * 3 + 1] - s[1], p[i * 3 + 2] - s[2]);
        }
    }
    axis.normalize();
    dists.sort((x, y) => x - y);
    void n;
    return { centre, axis, radius: dists[dists.length >> 1], apex: far };
}

export interface EyeLook {
    /** The iris's colour, linear. */
    iris: [number, number, number];
    /** The colour nearer the pupil. */
    inner: [number, number, number];
    /** The pupil's radius as a part of the iris's. */
    pupil: number;
}

export const EYE_BROWN: EyeLook = {
    iris: [0.19, 0.085, 0.03],
    inner: [0.33, 0.17, 0.06],
    pupil: 0.3,
};
export const EYE_BLUE: EyeLook = {
    iris: [0.12, 0.22, 0.34],
    inner: [0.42, 0.36, 0.22],
    pupil: 0.3,
};
export const EYE_GREEN: EyeLook = {
    iris: [0.16, 0.24, 0.12],
    inner: [0.42, 0.3, 0.1],
    pupil: 0.3,
};

export function eyeMaterial(frame: EyeFrame, look: EyeLook = EYE_BROWN) {
    const material = new THREE.MeshPhysicalNodeMaterial();
    const uCentre = uniform(frame.centre);
    const uAxis = uniform(frame.axis);
    const uRadius = uniform(frame.radius);
    const uIris = uniform(new THREE.Color(...look.iris));
    const uInner = uniform(new THREE.Color(...look.inner));
    const uPupil = uniform(look.pupil);

    // Sizes as parts of the eyeball's radius.
    const irisRadius = uRadius.mul(0.41);
    const limbus = uRadius.mul(0.46);
    const planeDepth = uRadius.mul(0.86);

    const p = positionGeometry;
    const rel = p.sub(uCentre);
    const h = rel.dot(uAxis);
    const across = rel.sub(uAxis.mul(h));
    const rho = length(across);

    // The line of sight, bent at the cornea, followed to the iris.
    const view = normalize(positionWorld.sub(cameraPosition));
    const n = normalize(normalGeometry);
    const bent = refract(view, n, float(1 / 1.376));
    const down = bent.dot(uAxis).min(-0.05);
    const t = planeDepth.sub(h).div(down);
    const hit = rel.add(bent.mul(t.max(0)));
    const hitAcross = hit.sub(uAxis.mul(hit.dot(uAxis)));
    // Under the cornea the bent line is used; outside it the surface itself.
    const cornea = smoothstep(limbus.mul(1.02), limbus.mul(0.9), rho);
    const at = mix(across, hitAcross, cornea);
    const r = length(at).div(irisRadius);

    // A frame across the axis to measure the angle round the iris in.
    const side = normalize(vec3(0, 1, 0).cross(uAxis));
    const up = uAxis.cross(side);
    const dir = vec2(at.dot(side), at.dot(up)).div(length(at).max(1e-5));

    // Iris: fibres running out from the pupil, a paler ring round it, a
    // dark rim.
    const fibres = mx_fractal_noise_float(
        vec3(dir.mul(9.0), r.mul(1.2)),
        3,
        2.2,
        0.55
    );
    const fine = mx_noise_float(vec3(dir.mul(34.0), r.mul(2.5)));
    const ring = smoothstep(0.62, 0.36, r).mul(
        smoothstep(uPupil, uPupil.add(0.12), r)
    );
    const collar = mx_noise_float(vec3(dir.mul(5.0), 3.1)).mul(0.08);
    let iris: any = mix(uIris, uInner, ring.mul(0.85).add(collar).clamp(0, 1));
    iris = iris.mul(
        float(0.75).add(fibres.mul(0.55)).add(fine.mul(0.22)).max(0.15)
    );
    // Crypts: darker pits.
    iris = iris.mul(
        float(1).sub(smoothstep(0.25, 0.6, fibres.negate()).mul(0.45))
    );
    const rim = smoothstep(0.78, 1.0, r);
    iris = iris.mul(float(1).sub(rim.mul(0.8)));
    const pupil = smoothstep(uPupil.add(0.015), uPupil.sub(0.015), r);
    iris = iris.mul(float(1).sub(pupil));

    // White: a little yellow and pink, veins toward the corners.
    const away = smoothstep(limbus, uRadius, rho);
    const veinNoise = mx_fractal_noise_float(p.mul(5.0), 3, 2.3, 0.6);
    const veins = smoothstep(0.035, 0.0, abs(veinNoise)).mul(
        away.mul(0.9).add(0.1)
    );
    let white: any = vec3(0.86, 0.83, 0.79);
    white = mix(white, vec3(0.8, 0.52, 0.47), away.mul(0.35));
    white = mix(white, vec3(0.62, 0.16, 0.13), veins.mul(0.55));

    const inIris = smoothstep(1.04, 0.96, r).mul(
        cornea
            .add(smoothstep(limbus.mul(1.05), limbus.mul(0.95), rho))
            .clamp(0, 1)
    );
    // A soft dark ring where white meets iris.
    const colour = mix(
        white.mul(float(1).sub(smoothstep(1.25, 1.0, r).mul(0.35))),
        iris,
        inIris
    );
    // The lids' shadow, given per vertex.
    const lid = varying(attribute("zones", "vec4")).w;
    material.colorNode = colour.mul(float(1).sub(lid.mul(0.75)));

    // The iris sits in a hollow: light it as a dish facing the axis,
    // tilted away from the centre, and the white as the ball.
    const dish = normalize(
        uAxis.sub(
            normalize(at.add(uAxis.mul(1e-4))).mul(r.clamp(0, 1).mul(0.35))
        )
    );
    const base = normalize(mix(normalLocal, dish, inIris));
    material.normalNode = transformNormalToView(base);
    material.roughnessNode = mix(float(0.35), float(0.5), inIris);
    material.specularIntensityNode = mix(float(0.6), float(0.25), inIris);
    // The wet outside: one sharp layer over all of it.
    material.clearcoatNode = float(1).sub(lid.mul(0.6));
    material.clearcoatRoughnessNode = float(0.03);
    return {
        material,
        uniforms: {
            centre: uCentre,
            axis: uAxis,
            radius: uRadius,
            iris: uIris,
            inner: uInner,
            pupil: uPupil,
        },
    };
}

/**
 * Lashes: each strip of the model's lash mesh carries hairs, drawn here
 * across it. `tile` is which way a strip's hairs run in its uv.
 */
