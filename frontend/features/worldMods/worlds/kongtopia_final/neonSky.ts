import {
    BackSide,
    Mesh,
    NodeMaterial,
    SphereGeometry,
    type Camera,
    type Material,
    type Object3D,
} from "three/webgpu";
import {
    abs,
    acos,
    asin,
    clamp,
    color,
    dot,
    exp,
    float as tslFloat,
    floor,
    fract,
    max,
    mix,
    mx_fractal_noise_float,
    mx_noise_float,
    mx_worley_noise_float,
    normalize,
    positionLocal,
    sin,
    smoothstep,
    uniform,
    vec3,
} from "three/tsl";
import { skyClipPosition } from "@components/_3DExhibit-v2/three/factory/background/materials/skyPosition";
import { RenderDemand } from "@components/_3DExhibit-v2/three/utils/renderDemand";

/**
 * Kongtopia's night sky, drawn by a shader instead of its 2048 px image:
 * black overhead, a purple haze toward the horizon, clustered stars and a
 * pink nebula with a small blue cluster beside it. Colours and heights were
 * measured on the image. The image's painted skyline is gone: the city is
 * built for real on the far shore (neonCity.ts), and at the horizon the sky
 * is the colour the world's fog fades to, so far things melt into it.
 * It is sharp at any zoom and its stars twinkle.
 */

/** What the sky is at the horizon, and what the fog fades to (display). */
export const HAZE = 0x3a1650;

const DEGREES = 180 / Math.PI;

/** A direction for a point of the sky image (u across, elevation up). */
export function skyImageDirection(u: number, elevationDegrees: number) {
    const azimuth = u * 2 * Math.PI;
    const elevation = elevationDegrees / DEGREES;
    // the engine's sky sphere: x = -cos, z = -sin (its scale.z is -1)
    return [
        -Math.cos(azimuth) * Math.cos(elevation),
        Math.sin(elevation),
        -Math.sin(azimuth) * Math.cos(elevation),
    ] as const;
}

/** Where the image has its nebula and the blue cluster next to it. */
const NEBULA = skyImageDirection(0.275, 47);
const CLUSTER = skyImageDirection(0.406, 55);

const squared = (n: any) => n.mul(n);

const hash = (n: any, seed: number) =>
    fract(sin(n.mul(127.1).add(seed * 311.7)).mul(43758.5453));

/** Angle between the view direction and a fixed one (radians). */
const angleTo = (direction: any, target: readonly [number, number, number]) =>
    acos(clamp(dot(direction, vec3(...target)), -1, 1));

export function createNeonSkyMaterial(): NodeMaterial & {
    skyTime: { value: number };
} {
    const time = uniform(0);
    const direction = normalize(positionLocal);
    const elevation = asin(clamp(direction.y, -1, 1)).mul(DEGREES);

    // black overhead and underfoot, purple between
    const body = smoothstep(72, 22, elevation).mul(
        smoothstep(-62, -6, elevation)
    );
    const purple = color(0x260a3c).mul(body);
    const haze = color(0x0d0518).mul(smoothstep(16, 1, abs(elevation)));

    // stars: points scattered in space, gathered into loose clusters
    const starPoint = direction.mul(38);
    const near = mx_worley_noise_float(starPoint);
    const cluster = smoothstep(-0.25, 0.4, mx_noise_float(direction.mul(2.6)));
    const band = smoothstep(4, 16, elevation).mul(
        smoothstep(78, 52, elevation)
    );
    const cell = floor(starPoint);
    const starId = cell.x.add(cell.y.mul(57)).add(cell.z.mul(113));
    const twinkle = sin(time.mul(hash(starId, 1).mul(2).add(0.6)).add(starId))
        .mul(0.3)
        .add(0.7);
    const starTint = mix(color(0xffd0f0), color(0xd8e4ff), hash(starId, 2));
    const stars = starTint
        .mul(smoothstep(0.11, 0.02, near))
        .mul(hash(starId, 3).mul(0.7).add(0.3))
        .mul(cluster)
        .mul(band)
        .mul(twinkle)
        .mul(2.6);

    // the nebula: a soft cloud with a bright core, and its blue neighbour
    const toNebula = angleTo(direction, NEBULA);
    const cloud = mx_fractal_noise_float(direction.mul(7), 4, 2, 0.55)
        .mul(0.5)
        .add(0.5);
    const nebula = mix(color(0x6a1a8a), color(0xff7ad0), cloud)
        .mul(smoothstep(0.27, 0.02, toNebula))
        .mul(cloud.mul(cloud).mul(1.5))
        .add(
            color(0xffe0f4)
                .mul(exp(squared(toNebula.div(0.045)).negate()))
                .mul(0.9)
        );
    const toCluster = angleTo(direction, CLUSTER);
    const blue = color(0x6a80ff)
        .mul(smoothstep(0.09, 0.0, toCluster))
        .mul(cloud.add(0.4))
        .mul(0.6);

    // toward the horizon everything fades into the haze, and a little
    // of the city's light hangs above it
    const haziness = smoothstep(11, 0.5, elevation);
    const cityGlow = color(0x6a2f6e).mul(
        exp(squared(max(elevation, 0).div(5)).negate()).mul(0.35)
    );
    const sky = mix(
        purple.add(haze).add(stars).add(nebula).add(blue).add(cityGlow),
        color(HAZE),
        haziness
    );
    const material = new NodeMaterial() as NodeMaterial & {
        skyTime: { value: number };
    };
    material.name = "NeonSkyMaterial";
    material.side = BackSide;
    material.fog = false;
    // as the painted sky: drawn with the transparent objects, behind them all
    material.transparent = true;
    material.depthWrite = false;
    material.vertexNode = skyClipPosition();
    material.colorNode = sky;
    material.skyTime = time;
    return material;
}

/**
 * Draws the neon sky in place of the world's sky image. `background` is what
 * BackgroundFactory.get returned: only the sharp sky sphere is replaced, and
 * the image still lights the world and colours its fog. The dome becomes the
 * sphere's child, so it follows it into mirrors and into disposal. Returns
 * whether the sky is now drawn in code.
 */
export function drawNeonSky(background: Object3D | null): boolean {
    const sphere = background as Mesh | null;
    const image = sphere?.material as Material | undefined;
    if (!sphere || image?.name !== "BackgroundSharpMaterial") return false;
    const material = createNeonSkyMaterial();
    const dome = new Mesh(new SphereGeometry(1, 48, 32), material);
    dome.name = "neonSky";
    dome.geometry.deleteAttribute("normal");
    dome.geometry.deleteAttribute("uv");
    dome.frustumCulled = false;
    dome.matrixAutoUpdate = false;
    dome.matrixWorldAutoUpdate = false;
    dome.renderOrder = sphere.renderOrder;
    const started = performance.now();
    dome.onBeforeRender = (_renderer, _scene, camera: Camera) => {
        dome.matrixWorld.copyPosition(camera.matrixWorld);
        material.skyTime.value = (performance.now() - started) / 1000;
    };
    sphere.add(dome);
    // the sphere stays (mirrors, disposal and pipeline passes see it); only
    // its own draw stops
    image.visible = false;
    RenderDemand.invalidate();
    return true;
}
