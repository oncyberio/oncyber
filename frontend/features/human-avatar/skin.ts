/**
 * Skin: light that enters, scatters under the surface and leaves
 * elsewhere, looked up from a small table made here (no file), over two
 * layers of shine; colour from how much melanin and blood the skin
 * holds; fine relief from noise.
 */
import * as THREE from "three/webgpu";
import {
    BRDF_GGX,
    BRDF_Lambert,
    Fn,
    attribute,
    cross,
    dFdx,
    dFdy,
    diffuseColor,
    exp,
    abs,
    cos,
    faceDirection,
    float,
    floor,
    fract,
    hash,
    length,
    mx_noise_float,
    sin,
    mix,
    mx_fractal_noise_float,
    mx_worley_noise_float,
    normalView,
    normalViewGeometry,
    positionGeometry,
    positionView,
    roughness,
    smoothstep,
    specularColor,
    specularF90,
    texture,
    uniform,
    varying,
    vec2,
    vec3,
} from "three/tsl";
import { ABSORB, SKIN_DEFAULT } from "./tone";
import type { SkinLook } from "./tone";

export { SKIN_DEFAULT };
export type { SkinLook };

/** d'Eon and Luebke's six-Gaussian fit of skin's diffusion (mm). */
const PROFILE: [number, [number, number, number]][] = [
    [0.0064, [0.233, 0.455, 0.649]],
    [0.0484, [0.1, 0.336, 0.344]],
    [0.187, [0.118, 0.198, 0.0]],
    [0.567, [0.113, 0.007, 0.007]],
    [1.99, [0.358, 0.004, 0.0]],
    [7.41, [0.078, 0.0, 0.0]],
];

/**
 * The table of scattered light: across, the cosine between the surface
 * and the light (-1 to 1); up, how sharply the surface bends (0 to
 * `maxCurvature` in 1/mm). Stored as square roots.
 */
export function scatterTable(width = 64, height = 32, maxCurvature = 0.5) {
    const data = new Uint8Array(width * height * 4);
    const steps = 256;
    for (let y = 0; y < height; y++) {
        const curvature = Math.max(1e-3, ((y + 0.5) / height) * maxCurvature);
        const radius = 1 / curvature; // mm
        for (let x = 0; x < width; x++) {
            const cos = (x / (width - 1)) * 2 - 1;
            const theta = Math.acos(cos);
            const total = [0, 0, 0];
            const weight = [0, 0, 0];
            for (let s = 0; s < steps; s++) {
                const a = -Math.PI + ((s + 0.5) / steps) * 2 * Math.PI;
                const d = Math.abs(2 * radius * Math.sin(a / 2));
                const light = Math.max(0, Math.cos(theta + a));
                for (let c = 0; c < 3; c++) {
                    let r = 0;
                    for (const [v, w] of PROFILE)
                        r +=
                            (w[c] * Math.exp((-d * d) / (2 * v))) /
                            (2 * Math.PI * v);
                    total[c] += light * r;
                    weight[c] += r;
                }
            }
            const at = (y * width + x) * 4;
            for (let c = 0; c < 3; c++)
                data[at + c] = Math.round(
                    255 * Math.sqrt(Math.min(1, total[c] / weight[c]))
                );
            data[at + 3] = 255;
        }
    }
    const table = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
    table.minFilter = table.magFilter = THREE.LinearFilter;
    table.wrapS = table.wrapT = THREE.ClampToEdgeWrapping;
    table.colorSpace = THREE.NoColorSpace;
    table.needsUpdate = true;
    return { table, maxCurvature };
}

class SkinLightingModel extends (THREE as any).PhysicalLightingModel {
    skin: any;
    constructor(skin: any) {
        super(false, true, false, false, false, false);
        this.skin = skin;
    }
    direct(input: any, builder: any) {
        super.direct(input, builder);
        const { lightDirection, lightColor, reflectedLight } = input;
        const { table, curvature, maxCurvature, smoothNormal, scatter } =
            this.skin;
        // Red travels furthest, so it sees a smoother surface.
        const cosFine = normalView.dot(lightDirection);
        const cosSmooth = smoothNormal.dot(lightDirection);
        const v = curvature.div(maxCurvature).clamp(0.02, 0.98);
        const look = (cos: any) => {
            const s = texture(table, vec2(cos.mul(0.5).add(0.5), v)).rgb;
            return s.mul(s);
        };
        const red = look(mix(cosFine, cosSmooth, 0.75)).r;
        const rest = look(mix(cosFine, cosSmooth, 0.35));
        const scattered = vec3(red, rest.g, rest.b);
        const lambert = cosFine.clamp();
        reflectedLight.directDiffuse.addAssign(
            lightColor
                .mul(scattered.sub(lambert).mul(scatter))
                .mul(BRDF_Lambert({ diffuseColor: diffuseColor.rgb }))
        );
        // A second, tighter layer of shine: the oil on the skin.
        const tight = BRDF_GGX({
            lightDirection,
            f0: specularColor,
            f90: specularF90,
            roughness: roughness.mul(0.55),
        });
        const broad = BRDF_GGX({
            lightDirection,
            f0: specularColor,
            f90: specularF90,
            roughness,
        });
        reflectedLight.directSpecular.addAssign(
            lightColor
                .mul(lambert)
                .mul(tight.sub(broad))
                .mul(this.skin.tightShare)
        );
    }
}

/** Skin's colour from what it holds. Linear. */
export const skinColour = Fn(([melanin, blood]: any[]) => {
    // Absorption per channel: melanin browns (most in blue), blood reddens
    // (most in green). Fitted by eye to fair and dark skin.
    const base = vec3(...ABSORB.base);
    const mel = vec3(...ABSORB.melanin);
    const hem = vec3(...ABSORB.blood);
    return exp(base.add(mel.mul(melanin)).add(hem.mul(blood)).negate());
});

/**
 * `scalpPaint` is how strongly cropped hair is painted on the scalp: 1
 * where the paint is all the hair there is, less under hair of strands,
 * where skin should show between them.
 */
export function skinMaterial(look: Partial<SkinLook> = {}, scalpPaint = 1) {
    const l = { ...SKIN_DEFAULT, ...look };
    const material = new THREE.MeshPhysicalNodeMaterial();
    const { table, maxCurvature } = scatterTable();
    const uMelanin = uniform(l.melanin);
    const uBlood = uniform(l.blood);
    const uRelief = uniform(l.relief);
    const uOil = uniform(l.oil);
    const uScatter = uniform(1);
    const uHair = uniform(new THREE.Color(...l.hair));
    const uBrows = uniform(l.brows);

    // Per vertex: x how sharply the skin bends, y blood nearer the
    // surface, z lips, w a crease.
    const zones = varying(attribute("zones", "vec4"));
    // x along the brow, y across it, z the brow's length (0 off it), w scalp.
    const hairs = varying(attribute("hairs", "vec4"));
    const p = positionGeometry; // centimetres
    const pixel = length(dFdx(p)).max(length(dFdy(p))); // cm a pixel

    // Blood and pigment are never even.
    const blotch = mx_fractal_noise_float(p.mul(0.55), 3, 2.0, 0.5);
    const fine = mx_fractal_noise_float(p.mul(9.0), 2, 2.0, 0.5);
    const lips = smoothstep(0.35, 0.75, zones.z);
    const crease = zones.w;
    const blood = uBlood
        .mul(float(0.5).add(zones.y.mul(1.0)))
        .add(blotch.mul(0.05))
        .add(fine.mul(0.04))
        .add(crease.mul(0.25))
        .add(lips.mul(float(0.75).sub(uMelanin.mul(0.25))))
        .max(0);
    const melanin = uMelanin
        .mul(float(1).add(blotch.mul(0.05)).add(fine.mul(0.06)))
        .mul(float(1).sub(lips.mul(0.35)))
        .add(lips.mul(0.04))
        .max(0);
    let colour: any = skinColour(melanin, blood);
    // Creases hold less light, and what comes back is redder.
    colour = colour.mul(mix(vec3(1), vec3(0.62, 0.42, 0.38), crease.mul(0.8)));

    // Brows: hairs lying along the brow, upright by the nose and laid
    // flat toward the temple.
    const along = hairs.x;
    const across = hairs.y;
    const browLength = hairs.z.max(0.001);
    const s = along.div(browLength); // 0 by the nose, 1 the tail
    const thick = mix(float(0.42), float(0.12), smoothstep(0.35, 1.0, s)).mul(
        mix(float(0.6), float(1.0), smoothstep(0.0, 0.2, s))
    );
    const edge = mx_noise_float(vec3(along.mul(9.0), across.mul(9.0), 1.7)).mul(
        0.07
    );
    const inBrow = smoothstep(
        thick.add(edge),
        thick.mul(0.45).add(edge),
        abs(across.add(0.02))
    )
        .mul(smoothstep(-0.02, 0.1, s))
        .mul(smoothstep(1.02, 0.9, s))
        .mul(smoothstep(0.0005, 0.001, hairs.z));
    const lean = mix(float(1.25), float(-0.12), smoothstep(0.0, 0.55, s));
    const acrossHair = across.mul(cos(lean)).sub(along.mul(sin(lean)));
    const alongHair = along.mul(cos(lean)).add(across.mul(sin(lean)));
    const strand = mx_noise_float(
        vec3(acrossHair.mul(85.0), alongHair.mul(6.0), 0.0)
    );
    const strand2 = mx_noise_float(
        vec3(acrossHair.mul(40.0), alongHair.mul(3.5), 4.2)
    );
    const hairKeep = smoothstep(0.45, 0.12, pixel.mul(85.0));
    const browHair = mix(
        float(0.8),
        smoothstep(-0.25, 0.3, strand.add(strand2.mul(0.6))),
        hairKeep
    );
    const brow = inBrow.mul(browHair).mul(uBrows);

    // Scalp: cropped hair, seen as a field of short hairs over skin.
    const scalp = hairs.w;
    const stubbleCells = mx_worley_noise_float(p.mul(42.0), 1.0);
    const stubbleKeep = smoothstep(0.5, 0.15, pixel.mul(42.0));
    const stubble = mix(
        float(0.9),
        smoothstep(0.55, 0.2, stubbleCells),
        stubbleKeep
    );
    const scalpEdge = mx_noise_float(p.mul(3.0)).mul(0.25);
    const onScalp = smoothstep(0.35, 0.65, scalp.add(scalpEdge)).mul(stubble);

    const haired = brow.max(onScalp.mul(0.92 * scalpPaint));
    // Hair shadows the skin under it a little as well.
    colour = colour.mul(
        float(1)
            .sub(inBrow.mul(uBrows).mul(0.25))
            .sub(smoothstep(0.3, 0.7, scalp).mul(0.3))
    );
    material.colorNode = mix(colour, uHair, haired);

    // Fine relief: cells (pores and the lines between them) at two
    // sizes. Relief finer than a pixel is not drawn: it would only glitter.
    const cells = mx_worley_noise_float(p.mul(28.0), 1.0);
    const cells2 = mx_worley_noise_float(p.mul(11.0).add(7.3), 1.0);
    const keepFine = smoothstep(0.5, 0.15, pixel.mul(28.0));
    const keepMid = smoothstep(0.5, 0.15, pixel.mul(11.0));
    // Lips: fine lines that run across them, top to bottom.
    const lipLines = abs(
        mx_noise_float(vec3(p.x.mul(38.0), p.y.mul(5.0), p.z.mul(5.0)))
    ).mul(smoothstep(0.5, 0.15, pixel.mul(38.0)));
    const height = cells
        .mul(0.01)
        .mul(keepFine)
        .add(cells2.mul(0.008).mul(keepMid))
        .mul(uRelief)
        .mul(float(1).sub(lips.mul(0.7)))
        .add(lipLines.mul(lips).mul(0.014))
        .add(stubble.mul(onScalp.sign()).mul(0.01).mul(stubbleKeep));
    const sigmaX = dFdx(positionView);
    const sigmaY = dFdy(positionView);
    const nGeo = normalViewGeometry.normalize();
    const r1 = cross(sigmaY, nGeo);
    const r2 = cross(nGeo, sigmaX);
    const det = sigmaX.dot(r1);
    const grad = r1
        .mul(dFdx(height))
        .add(r2.mul(dFdy(height)))
        .mul(det.sign());
    const bumped = nGeo.mul(det.abs()).sub(grad).normalize();
    material.normalNode = bumped.mul(faceDirection);

    // Shine: broad everywhere, tighter where skin is oily (the middle of
    // the face, lips most), none in creases or under hair.
    const oily = uOil.mul(float(0.25).add(zones.y.mul(0.75)));
    material.roughnessNode = float(0.66)
        .sub(oily.mul(0.24))
        .sub(lips.mul(0.22))
        .add(cells2.mul(0.08).mul(keepMid))
        .add(keepFine.oneMinus().mul(0.07))
        .add(haired.mul(0.25))
        .clamp(0.2, 1);
    material.specularIntensityNode = float(1)
        .sub(crease.mul(0.85))
        .sub(haired.mul(0.6))
        .clamp(0.05, 1);
    // Down on the skin: a faint sheen at grazing angles.
    material.sheenNode = vec3(0.06, 0.055, 0.05).mul(float(1).sub(lips));
    material.sheenRoughnessNode = float(0.6);
    material.metalness = 0;
    (material as any).setupLightingModel = () =>
        new SkinLightingModel({
            table,
            maxCurvature: float(maxCurvature),
            curvature: zones.x,
            smoothNormal: nGeo,
            scatter: uScatter,
            tightShare: float(0.12).add(oily.mul(0.6)),
        });
    return {
        material,
        uniforms: {
            melanin: uMelanin,
            blood: uBlood,
            relief: uRelief,
            oil: uOil,
            scatter: uScatter,
            hair: uHair,
            brows: uBrows,
        },
    };
}
void [floor, fract, hash];
