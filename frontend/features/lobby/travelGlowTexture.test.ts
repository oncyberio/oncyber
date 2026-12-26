import * as THREE from "three";
import {
    createTravelGlowTexture,
    warmTravelGlowTexture,
} from "./travelGlowTexture";

test("the cold and warm paths share pixels with independent texture lifetimes", () => {
    const first = createTravelGlowTexture(THREE);
    first.dispose();
    warmTravelGlowTexture();
    const next = createTravelGlowTexture(THREE);
    expect(next).not.toBe(first);
    expect(next.image.data === first.image.data).toBe(true);
    expect(next.minFilter).toBe(THREE.LinearFilter);
    next.dispose();
});

test("skipping the invisible tails matches every alpha byte of the original glow", () => {
    const texture = createTravelGlowTexture(THREE);
    const { data, width, height } = texture.image;
    let differences = 0;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const u = ((x + 0.5) / width) * 2 - 1;
            const v = ((y + 0.5) / height) * 2 - 1;
            const d = Math.hypot(u, v) - 0.7925;
            const a = Math.atan2(v, u);
            const gaussian = (t: number) => Math.exp(-0.5 * t ** 2);
            const trail = gaussian(a / (a < 0 ? 0.065 : 0.24));
            const light =
                0.9 * gaussian(d / 0.006) + 0.28 * gaussian(d / 0.022);
            const alpha = Math.round(255 * Math.min(1, trail * light));
            if (data[(y * width + x) * 4 + 3] !== alpha) differences++;
        }
    }
    expect(differences).toBe(0);
    texture.dispose();
});
