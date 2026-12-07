/**
 * Draws a groom as strands of hair: each strand a ribbon turned to the
 * camera, made on the graphics card from the strand's places, which are
 * kept in float textures. One small ribbon is the whole mesh; every
 * strand is an instance of it, so a head of hair is one draw however
 * many strands it has.
 *
 * - Thin strands. A strand is drawn at least `minPixels` wide, so it
 *   never breaks up into dots; where it should be thinner than that it is
 *   drawn that wide or not at all, each strand by a draw of its own, so
 *   the hair covers as much as thinner strands would and stays opaque:
 *   nothing to sort, and alike on WebGPU and WebGL 2.
 * - Fewer strands further off. The strands are in no order of place, so
 *   the first `k` are an even thinning of the whole: far off, fewer are
 *   drawn and each is drawn wider. Strands are also drawn with fewer
 *   places along them once a stretch between two is a few pixels long.
 * - Light. A hair is lit along its length, not across a surface: a white
 *   sheen shifted toward the root, a tinted one toward the tip, a glow
 *   where light comes through from behind, and what is left spread
 *   softly. Each light is dimmed by the hair between a place and the
 *   open air on the light's side (see `lightGroom`), so the hair shades
 *   itself as a volume.
 */
import * as THREE from "three/webgpu";
import {
    Fn,
    attribute,
    cameraPosition,
    cameraViewMatrix,
    cross,
    dot,
    float,
    hash,
    instanceIndex,
    int,
    ivec2,
    length,
    max,
    mix,
    modelViewMatrix,
    modelWorldMatrix,
    modelWorldMatrixInverse,
    normalize,
    positionView,
    pow,
    saturate,
    smoothstep,
    sqrt,
    textureLoad,
    uniform,
    varying,
    vec3,
    vec4,
} from "three/tsl";
import { LIGHT_SIDES } from "./groom";
import type { Groom } from "./groom";

export interface StrandLook {
    /** The hair's colour, linear: what a lock of it sends back. */
    colour: [number, number, number];
    /** How wide a strand is drawn when all of them are (centimetres). */
    width: number;
    /** How much wider it is at its root, to hide the scalp. */
    rootWidth: number;
    /** How much narrower its tip is than its root (0 to 1). */
    tipWidth: number;
    /** The narrowest a strand is drawn, in pixels. */
    minPixels: number;
    /** How strong the sheen is. */
    sheen: number;
    /**
     * How wide a strand is in the shadow it casts (centimetres): wide
     * enough that the hair's shadow is whole, not a strand's width of
     * stripes.
     */
    shadowWidth: number;
}

export const STRAND_LOOK: StrandLook = {
    colour: [0.06, 0.038, 0.024],
    width: 0.012,
    rootWidth: 1.5,
    tipWidth: 0.4,
    minPixels: 1,
    sheen: 1,
    shadowWidth: 0.1,
};

/** A light as the scene has it: where it comes from, and how bright. */
export interface StrandLight {
    direction: [number, number, number];
    colour: [number, number, number];
}

/** How far apart along a strand its drawn places are, nearest first. */
const STRIDES = [1, 3, 5];

/** Texels across the textures of places. */
const TEXTURE_WIDTH = 2048;

export interface StrandHair {
    mesh: THREE.Mesh;
    /**
     * Draw as much as a camera, looking at a picture `height` pixels
     * high, can show of the hair. Says what is then drawn.
     */
    setView(
        camera: THREE.PerspectiveCamera,
        height: number
    ): { strands: number; points: number; triangles: number };
    /** Up to three lights, and the light from all round. */
    setLights(lights: StrandLight[], ambient: [number, number, number]): void;
    dispose(): void;
}

/** Strand hair from a groom, in the space the groom's places are in. */
export function createStrandHair(
    groom: Groom,
    look: Partial<StrandLook> = {}
): StrandHair {
    const L = { ...STRAND_LOOK, ...look };
    const P = groom.points;
    const N = groom.count;
    // The places in one texture, and how much light reaches each from
    // every side in two more, a byte a side.
    const total = N * P;
    const rows = Math.max(1, Math.ceil(total / TEXTURE_WIDTH));
    const where = new Float32Array(TEXTURE_WIDTH * rows * 4);
    const lit = [0, 1].map(() => new Uint8Array(TEXTURE_WIDTH * rows * 4));
    const sideCount = LIGHT_SIDES.length;
    for (let i = 0; i < total; i++) {
        where[i * 4] = groom.position[i * 3];
        where[i * 4 + 1] = groom.position[i * 3 + 1];
        where[i * 4 + 2] = groom.position[i * 3 + 2];
        for (let side = 0; side < sideCount; side++)
            lit[side >> 2][i * 4 + (side & 3)] = Math.round(
                groom.light[i * sideCount + side] * 255
            );
    }
    const texture = (data: Float32Array | Uint8Array) => {
        const made = new THREE.DataTexture(
            data,
            TEXTURE_WIDTH,
            rows,
            THREE.RGBAFormat,
            data instanceof Uint8Array
                ? THREE.UnsignedByteType
                : THREE.FloatType
        );
        made.needsUpdate = true;
        return made;
    };
    const places = texture(where);
    const sides = lit.map(texture);

    const shade = new THREE.InstancedBufferAttribute(groom.shade, 1);
    // One ribbon per stride: two vertices at each drawn place.
    const ribbons = STRIDES.filter((s) => (P - 1) % s === 0).map((stride) => {
        const at: number[] = [];
        for (let k = 0; k < P; k += stride) at.push(k);
        const point = new Float32Array(at.length * 2);
        const before = new Float32Array(at.length * 2);
        const after = new Float32Array(at.length * 2);
        const side = new Float32Array(at.length * 2);
        at.forEach((k, j) => {
            for (let s = 0; s < 2; s++) {
                point[j * 2 + s] = k;
                before[j * 2 + s] = at[Math.max(0, j - 1)];
                after[j * 2 + s] = at[Math.min(at.length - 1, j + 1)];
                side[j * 2 + s] = s ? 1 : -1;
            }
        });
        const index: number[] = [];
        for (let j = 0; j + 1 < at.length; j++) {
            const a = j * 2;
            index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        const geometry = new THREE.InstancedBufferGeometry();
        // Three wants a position; the real one is made in the shader.
        geometry.setAttribute(
            "position",
            new THREE.BufferAttribute(new Float32Array(at.length * 6), 3)
        );
        geometry.setAttribute(
            "strandPoint",
            new THREE.BufferAttribute(point, 1)
        );
        geometry.setAttribute(
            "strandBefore",
            new THREE.BufferAttribute(before, 1)
        );
        geometry.setAttribute(
            "strandAfter",
            new THREE.BufferAttribute(after, 1)
        );
        geometry.setAttribute("strandSide", new THREE.BufferAttribute(side, 1));
        geometry.setAttribute("strandShade", shade);
        geometry.setIndex(index);
        geometry.instanceCount = N;
        geometry.boundingSphere = new THREE.Sphere(
            new THREE.Vector3(...groom.centre),
            100
        );
        return { stride, geometry, segments: at.length - 1 };
    });

    const widthScale = uniform(1);
    const pixelAngle = uniform(0.001);
    const colour = uniform(new THREE.Color(...L.colour));
    const ambient = uniform(new THREE.Color(0.3, 0.3, 0.32));
    const lightDirs = [0, 1, 2].map(() => uniform(new THREE.Vector3(0, 1, 0)));
    const lightColours = [0, 1, 2].map(() => uniform(new THREE.Color(0, 0, 0)));
    const middle = uniform(new THREE.Vector3(...groom.centre));

    const point = attribute("strandPoint", "float");
    const first = int(instanceIndex).mul(P);
    const texel = (k: ReturnType<typeof int>) => {
        const i = first.add(k);
        return ivec2(i.mod(TEXTURE_WIDTH), i.div(TEXTURE_WIDTH));
    };
    const here = textureLoad(places, texel(int(point)));
    const litA = textureLoad(sides[0], texel(int(point)));
    const litB = textureLoad(sides[1], texel(int(point)));
    /** The light that reaches this place from each of the sides. */
    const reached = [
        litA.x,
        litA.y,
        litA.z,
        litA.w,
        litB.x,
        litB.y,
        litB.z,
        litB.w,
    ];
    const before = textureLoad(
        places,
        texel(int(attribute("strandBefore", "float")))
    );
    const after = textureLoad(
        places,
        texel(int(attribute("strandAfter", "float")))
    );
    const tangent = normalize(after.xyz.sub(before.xyz));
    const along = point.div(P - 1);
    const camera = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
    const toCamera = camera.sub(here.xyz);
    // How big the mesh's space is in the world's.
    const scale = length(modelWorldMatrix.element(int(0)).xyz);
    const pixel = length(toCamera).mul(scale).mul(pixelAngle);
    const wanted = float(L.width)
        .mul(scale)
        .mul(widthScale)
        .mul(mix(float(1), float(L.tipWidth), pow(along, 1.5)))
        // Thicker at the root, where the hair has to hide the scalp.
        .mul(mix(float(L.rootWidth), float(1), smoothstep(0, 0.25, along)));
    const drawn = max(wanted, pixel.mul(L.minPixels));
    const coverage = varying(saturate(wanted.div(drawn)));
    const across = normalize(cross(tangent, toCamera));

    const material = new THREE.MeshBasicNodeMaterial();
    material.name = "StrandHair";
    material.side = THREE.DoubleSide;
    material.positionNode = Fn(() =>
        here.xyz.add(
            across.mul(
                attribute("strandSide", "float").mul(drawn.div(scale).mul(0.5))
            )
        )
    )();
    (material as any).castShadowPositionNode = Fn(() =>
        here.xyz.add(
            across.mul(
                attribute("strandSide", "float").mul(
                    max(drawn.div(scale), float(L.shadowWidth)).mul(0.5)
                )
            )
        )
    )();

    // What reaches this place from each light: the hair's own shadow.
    // A light's side is a mix of the sides the groom was lit from, the
    // nearest most; light from below gets what little the sides let
    // through.
    const below = reached[1]
        .add(reached[2])
        .add(reached[3])
        .add(reached[4])
        .mul(0.1);
    const reaching = (direction: (typeof lightDirs)[number]) => {
        const d = normalize(
            modelWorldMatrixInverse.mul(vec4(direction, 0)).xyz
        );
        const near = (side: [number, number, number]) => {
            const l = Math.hypot(...side);
            return pow(
                max(dot(d, vec3(side[0] / l, side[1] / l, side[2] / l)), 0),
                6
            );
        };
        const under = near([0, -1, 0]);
        let sum: any = below.mul(under);
        let weight: any = under;
        LIGHT_SIDES.forEach((side, i) => {
            const w = near(side);
            sum = sum.add(reached[i].mul(w));
            weight = weight.add(w);
        });
        return sum.div(weight.max(1e-4));
    };
    const shadows = varying(
        vec3(
            reaching(lightDirs[0]),
            reaching(lightDirs[1]),
            reaching(lightDirs[2])
        )
    );
    const open = varying(
        reached[0]
            .mul(2)
            .add(reached[1])
            .add(reached[2])
            .add(reached[3])
            .add(reached[4])
            .add(reached[5])
            .add(reached[6])
            .add(reached[7])
            .div(9)
    );
    // Along the hair, which way the hair's volume faces, and which strand.
    const tangentView = varying(
        normalize(modelViewMatrix.mul(vec4(tangent, 0)).xyz)
    );
    const facingView = varying(
        normalize(modelViewMatrix.mul(vec4(here.xyz.sub(middle), 0)).xyz)
    );
    const t = varying(along);
    const strand = varying(attribute("strandShade", "float"));
    const strandCut = varying(hash(float(instanceIndex).add(0.5)).mul(0.98));
    material.colorNode = Fn(() => {
        const T = normalize(tangentView);
        const N = normalize(facingView);
        const V = normalize(positionView.negate());
        // Each strand its own shade; darker at the root, lighter worn tips.
        const base = colour
            .mul(strand.mul(0.5).add(0.75))
            .mul(mix(float(0.7), float(1.15), pow(t, 0.6)));
        // What a second pass through the hair leaves of white light.
        const tinted = pow(base, vec3(0.45));
        const result = vec3(
            base.mul(ambient).mul(open.mul(0.85).add(0.15))
        ).toVar();
        for (let i = 0; i < 3; i++) {
            const Ld = normalize(
                cameraViewMatrix.mul(vec4(lightDirs[i], 0)).xyz
            );
            const reach = [shadows.x, shadows.y, shadows.z][i];
            const tl = dot(T, Ld);
            const sin = sqrt(saturate(float(1).sub(tl.mul(tl))));
            // Spread light: partly as a ribbon is lit, partly as the
            // volume faces the light.
            const volume = saturate(dot(N, Ld).mul(0.6).add(0.4));
            const spread = mix(sin, volume, 0.5).mul(0.55);
            const H = normalize(Ld.add(V));
            const sheen = (shift: number, power: number) => {
                const Ts = normalize(T.add(N.mul(shift)));
                const th = dot(Ts, H);
                return pow(sqrt(saturate(float(1).sub(th.mul(th)))), power);
            };
            const facing = smoothstep(-0.25, 0.35, dot(N, Ld));
            // Off the surface, white and narrow, toward the root; through
            // and back out, tinted and broad, toward the tip, sparkling.
            const white = sheen(-0.07, 110).mul(0.26);
            const second = sheen(0.11, 34)
                .mul(0.5)
                .mul(strand.mul(0.8).add(0.6))
                .mul(tinted);
            // Straight through, where light is behind the hair.
            const through = pow(saturate(dot(V, Ld).negate()), 5)
                .mul(sin)
                .mul(0.9)
                .mul(tinted);
            result.addAssign(
                lightColours[i]
                    .mul(reach)
                    .mul(
                        base
                            .mul(spread)
                            .add(
                                vec3(white).add(second).mul(facing).mul(L.sheen)
                            )
                            .add(through)
                    )
            );
        }
        return result;
    })();
    // Where a strand would be thinner than it is drawn, it is drawn there
    // or not at all, by a draw of its own: on average the hair covers what
    // thinner strands would, and stays opaque, so needs no sorting.
    material.opacityNode = coverage;
    material.alphaTestNode = strandCut;

    const mesh = new THREE.Mesh(ribbons[0].geometry, material);
    mesh.name = "StrandHair";
    mesh.frustumCulled = false;
    mesh.castShadow = true;

    const use = (count: number, ribbon: (typeof ribbons)[number]) => {
        ribbon.geometry.instanceCount = count;
        mesh.geometry = ribbon.geometry;
        widthScale.value = N / count;
        return {
            strands: count,
            points: ribbon.segments + 1,
            triangles: count * ribbon.segments * 2,
        };
    };
    // How long a stretch between places is, on average, in the mesh.
    let segment = 0;
    const sampled = Math.min(N, 500);
    for (let s = 0; s < sampled; s++)
        for (let k = 1; k < P; k++) {
            const a = (s * P + k) * 3;
            const p = groom.position;
            segment += Math.hypot(
                p[a] - p[a - 3],
                p[a + 1] - p[a - 2],
                p[a + 2] - p[a - 1]
            );
        }
    segment /= sampled * (P - 1);
    const centreWorld = new THREE.Vector3();

    return {
        mesh,
        setView(camera, height) {
            const angle =
                (2 * Math.tan((camera.fov * Math.PI) / 360)) /
                (height * camera.zoom);
            pixelAngle.value = angle;
            mesh.updateWorldMatrix(true, false);
            centreWorld.set(...groom.centre).applyMatrix4(mesh.matrixWorld);
            const size = new THREE.Vector3()
                .setFromMatrixColumn(mesh.matrixWorld, 0)
                .length();
            const pixel =
                centreWorld.distanceTo(
                    camera.getWorldPosition(new THREE.Vector3())
                ) * angle;
            // As many strands as can each be at least the narrowest
            // drawn, together covering what all of them would.
            const thin = Math.max(1, (pixel * L.minPixels) / (L.width * size));
            const count = Math.max(
                Math.min(N, 200),
                Math.min(N, Math.ceil(N / thin))
            );
            // Places along a strand a few pixels apart at most.
            const segmentPixels = (segment * size) / pixel;
            let ribbon = ribbons[0];
            for (const r of ribbons)
                if (segmentPixels * r.stride <= 4) ribbon = r;
            return use(count, ribbon);
        },
        setLights(lights, around) {
            for (let i = 0; i < 3; i++) {
                const light = lights[i];
                if (light)
                    lightDirs[i].value.set(...light.direction).normalize();
                const [r, g, b] = light ? light.colour : [0, 0, 0];
                lightColours[i].value.setRGB(r, g, b);
            }
            ambient.value.setRGB(...around);
        },
        dispose() {
            places.dispose();
            for (const side of sides) side.dispose();
            material.dispose();
            for (const r of ribbons) r.geometry.dispose();
        },
    };
}
