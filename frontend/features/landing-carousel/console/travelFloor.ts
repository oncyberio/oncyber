import {
    Color,
    DataTexture,
    BufferAttribute,
    LinearMipmapLinearFilter,
    LinearFilter,
    Mesh,
    MeshBasicMaterial,
    PlaneGeometry,
    RepeatWrapping,
    SRGBColorSpace,
} from "three";

// One repeat of the dark brushed floor. Filtering the seams in a mipmap
// avoids a row of flickering pixels at the horizon on a moving phone.
const size = 256;
const extent = 44;
let data: Uint8Array, colors: Float32Array;
export function warmTravelFloor() {
    if (data) return;
    const n = size;
    data = new Uint8Array(n * n * 4);
    let seed = 87;
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            seed = Math.imul(1664525, seed) + 1013904223;
            const grain = (seed >>> 30) - 1;
            // A bevel catches a little light on the far edge of each slab.
            const edge = Math.min(x, y);
            const light = edge < 2 ? 38 : edge < 4 ? 255 : 183 + grain * 6;
            const i = (y * n + x) * 4;
            data[i] = data[i + 1] = data[i + 2] = light;
            data[i + 3] = 255;
        }
    }
    // PlaneGeometry's rows after the quarter-turn run from -Z to +Z.
    const stride = extent + 1;
    colors = new Float32Array(stride * stride * 4);
    const color = new Color();
    for (let i = 0; i < stride * stride; i++) {
        const x = (i % stride) - extent / 2,
            z = Math.floor(i / stride) - extent / 2;
        const radius = Math.hypot(x * 0.86, z * 1.25);
        const pool = Math.exp(-0.085 * radius * radius);
        const rim = Math.exp(-0.38 * (z + 4) ** 2 - 0.036 * x * x);
        const key = Math.exp(
            -1.05 * (z + x * 0.7 + 0.38) ** 2 - 0.09 * (x + 2) ** 2
        );
        const beam = Math.exp(
            -0.46 * (x + 2.9 + z * 0.32) ** 2 - 0.04 * (z + 3) ** 2
        );
        const spill = Math.exp(
            -0.6 * (x - 2.2 - z * 0.3) ** 2 - 0.06 * (z + 1) ** 2
        );
        color
            .setRGB(
                (12 +
                    46 * pool +
                    18 * rim +
                    27 * key +
                    52 * beam +
                    42 * spill) /
                    255,
                (12 +
                    46 * pool +
                    26 * rim +
                    30 * key +
                    66 * beam +
                    23 * spill) /
                    255,
                (20 +
                    53 * pool +
                    52 * rim +
                    33 * key +
                    107 * beam +
                    33 * spill) /
                    255,
                SRGBColorSpace
            )
            .toArray(colors, i * 4);
        colors[i * 4 + 3] = Math.max(0, Math.min(1, (18 - radius) / 6));
    }
}

function tile() {
    warmTravelFloor();
    const map = new DataTexture(data, size, size);
    map.colorSpace = SRGBColorSpace;
    map.wrapS = map.wrapT = RepeatWrapping;
    map.repeat.set(32, 32);
    map.offset.set(0.5, 0.44);
    map.anisotropy = 4;
    map.generateMipmaps = true;
    map.magFilter = LinearFilter;
    map.minFilter = LinearMipmapLinearFilter;
    map.needsUpdate = true;
    return map;
}

/** The wall texture already contains its blurred mirror below the bottom
 * rail. Let it shine through this floor, then let the floor carry the light
 * by itself when the wall breaks up. No reflection render or readback. */
export function travelFloor() {
    const map = tile();
    const plane = new PlaneGeometry(extent, extent, extent, extent);
    plane.rotateX(-Math.PI / 2);
    plane.setAttribute("color", new BufferAttribute(colors, 4));
    const material = new MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        vertexColors: true,
        map,
    });
    const ground = new Mesh(plane, material);
    ground.name = "home-travel-floor";
    ground.position.y = -0.003;
    ground.renderOrder = -100;
    return {
        ground,
        dispose() {
            ground.removeFromParent();
            plane.dispose();
            material.dispose();
            map.dispose();
        },
    };
}
