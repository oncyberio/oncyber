import type * as Three from "three";

const size = 256;
let pixels: Uint8Array;

/** CPU only. The lobby and Home can share these bytes across renderer lifetimes. */
export function warmTravelGlowTexture() {
    if (pixels) return;
    pixels = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        const v = ((y + 0.5) / size) * 2 - 1;
        for (let x = 0; x < size; x++) {
            const index = (y * size + x) * 4;
            pixels[index] = pixels[index + 1] = pixels[index + 2] = 255;
            const u = ((x + 0.5) / size) * 2 - 1;
            // Beyond four standard deviations even the brightest pixel's
            // alpha rounds to zero. Leave transparent white for filtering.
            if (u <= 0) continue;
            const distance = Math.hypot(u, v) - 0.7925;
            if (Math.abs(distance) > 4 * 0.022) continue;
            const angle = Math.atan2(v, u);
            // A tight leading edge and a longer fading trail, with a soft bloom.
            const angularWidth = angle < 0 ? 0.065 : 0.24;
            if (Math.abs(angle) > 4 * angularWidth) continue;
            const trail = Math.exp(-0.5 * (angle / angularWidth) ** 2);
            const core = Math.exp(-0.5 * (distance / 0.006) ** 2);
            const bloom = Math.exp(-0.5 * (distance / 0.022) ** 2);
            pixels[index + 3] = Math.round(
                255 * Math.min(1, trail * (core * 0.9 + bloom * 0.28))
            );
        }
    }
}

/** Each renderer owns and disposes its own texture. */
export function createTravelGlowTexture(
    THREE: Pick<typeof Three, "DataTexture" | "RGBAFormat" | "LinearFilter">
) {
    warmTravelGlowTexture();
    const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
}

/** One smooth speed cycle per revolution keeps the slow point fixed on the ring. */
export function sampleTravelGlowAngle(elapsedMs: number) {
    const turns = Math.max(0, elapsedMs) / 1000;
    const tau = Math.PI * 2;
    // Integrating this pulse keeps forward speed between 40% and 160%.
    return -turns * tau - 0.6 * Math.sin((turns % 1) * tau);
}

/** Its speed at the same moment, against the average: 0.4 to 1.6. */
export const sampleTravelGlowSpeed = (elapsedMs: number) =>
    1 + 0.6 * Math.cos(((Math.max(0, elapsedMs) / 1000) % 1) * Math.PI * 2);
