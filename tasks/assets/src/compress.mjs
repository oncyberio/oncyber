// KTX2 textures, the way the site's own upload step makes them: power of
// two, colour and occlusion/roughness in ETC1S (small), normal maps in
// UASTC (ETC1S smears them), mipmapped. Pure WebAssembly, no outside binary.
import { textureCompress } from "@gltf-transform/functions";
import { ktx2 } from "ktx2-encoder/gltf-transform";
import sharp from "sharp";

const imageDecoder = async (buffer) => {
    const { data, info } = await sharp(buffer)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    return {
        data: new Uint8Array(data),
        width: info.width,
        height: info.height,
    };
};

const pow2 = (n) => 2 ** Math.round(Math.log2(Math.max(4, n)));

/** Resizes every texture to a power of two, at most `size`. */
async function powerOfTwo(doc, size) {
    for (const tex of doc.getRoot().listTextures()) {
        const image = tex.getImage();
        if (!image || tex.getMimeType() === "image/ktx2") continue;
        const meta = await sharp(image).metadata();
        const w = Math.min(size, pow2(meta.width));
        const h = Math.min(size, pow2(meta.height));
        if (w === meta.width && h === meta.height) continue;
        tex.setImage(
            new Uint8Array(
                await sharp(image)
                    .resize(w, h, { fit: "fill" })
                    .png()
                    .toBuffer(),
            ),
        ).setMimeType("image/png");
    }
}

/** Every texture to KTX2 (at most `size` px), in place. */
export async function toKtx2(doc, { size = 2048 } = {}) {
    await powerOfTwo(doc, size);
    await doc.transform(
        ktx2({
            isUASTC: false,
            qualityLevel: 230,
            generateMipmap: true,
            imageDecoder,
            slots: /^(?!normalTexture).*/,
        }),
        ktx2({
            isUASTC: true,
            isNormalMap: true,
            needSupercompression: true,
            generateMipmap: true,
            imageDecoder,
            slots: /^normalTexture$/,
        }),
    );
}

/** Every texture to WebP (a smaller fallback where KTX2 is not wanted). */
export async function toWebp(doc, { size = 2048 } = {}) {
    await doc.transform(
        textureCompress({
            encoder: sharp,
            targetFormat: "webp",
            resize: [size, size],
        }),
    );
}
