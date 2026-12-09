// Reading and writing pictures (sharp).
import sharp from "sharp";

/** Any image file or bytes to raw 8-bit pixels: { data, width, height, channels }. */
export async function readPixels(input, { width, height, fit = "fill" } = {}) {
    let s = sharp(input);
    if (width || height)
        s = s.resize(width, height, { fit, kernel: "nearest" });
    const { data, info } = await s.raw().toBuffer({ resolveWithObject: true });
    return {
        data,
        width: info.width,
        height: info.height,
        channels: info.channels,
    };
}

/** Raw pixels to PNG bytes. */
export async function pngBytes({ data, width, height, channels }) {
    return sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), {
        raw: { width, height, channels },
    })
        .png()
        .toBuffer();
}

/** Re-encodes an image to fit `max` pixels on its long side. */
export async function resized(input, max, format = "jpeg", quality = 88) {
    const s = sharp(input).resize(max, max, {
        fit: "inside",
        withoutEnlargement: true,
    });
    return format === "png"
        ? s.png().toBuffer()
        : format === "webp"
        ? s.webp({ quality }).toBuffer()
        : s.jpeg({ quality, mozjpeg: true }).toBuffer();
}

/** Box blur on a float field (separable, `r` pixels, edges clamped). */
export function blur(field, width, height, r) {
    const tmp = new Float32Array(field.length);
    const out = new Float32Array(field.length);
    const pass = (src, dst, w, h, stepIn, stepOut) => {
        for (let line = 0; line < h; line++) {
            let sum = 0;
            const at = (k) =>
                src[line * stepOut + Math.min(w - 1, Math.max(0, k)) * stepIn];
            for (let k = -r; k <= r; k++) sum += at(k);
            for (let k = 0; k < w; k++) {
                dst[line * stepOut + k * stepIn] = sum / (2 * r + 1);
                sum += at(k + r + 1) - at(k - r);
            }
        }
    };
    pass(field, tmp, width, height, 1, width);
    pass(tmp, out, height, width, width, 1);
    return out;
}
