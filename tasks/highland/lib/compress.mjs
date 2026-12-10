// Shrinks the scene for the web the way the site's own room uploads are:
// Draco geometry and KTX2 textures (ETC1S, mipmapped), the cut-out
// plant cards and the backdrop at their own sizes.
import { draco, textureCompress } from "@gltf-transform/functions";
import { KHRDracoMeshCompression } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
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

/** Every texture to a power of two (KTX2 wants it), at most `max` px. */
async function powerOfTwo(doc, max) {
    const pow2 = (n) => 2 ** Math.round(Math.log2(Math.max(4, n)));
    for (const tex of doc.getRoot().listTextures()) {
        const image = tex.getImage();
        const meta = await sharp(image).metadata();
        const w = Math.min(max, pow2(meta.width));
        const h = Math.min(max, pow2(meta.height));
        if (w === meta.width && h === meta.height) continue;
        tex.setImage(
            new Uint8Array(
                await sharp(image)
                    .resize(w, h, { fit: "fill" })
                    .png()
                    .toBuffer()
            )
        ).setMimeType("image/png");
    }
}

export async function compress(doc, { textures = true, maxSize = 2048 } = {}) {
    const io = {
        "draco3d.encoder": await draco3d.createEncoderModule(),
        "draco3d.decoder": await draco3d.createDecoderModule(),
    };
    void io;
    if (textures) {
        await powerOfTwo(doc, maxSize);
        await doc.transform(
            ktx2({
                isUASTC: false,
                qualityLevel: 230,
                generateMipmap: true,
                imageDecoder,
            })
        );
    }
    doc.createExtension(KHRDracoMeshCompression).setRequired(true);
    await doc.transform(
        draco({
            method: "edgebreaker",
            quantizePosition: 14,
            quantizeTexcoord: 12,
            quantizeColor: 8,
            quantizeNormal: 8,
        })
    );
    return io;
}
