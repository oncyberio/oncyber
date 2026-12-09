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
