/**
 * Reads the kit's sheets: KTX2 files holding one level of plain 8-bit
 * texels (one channel or four), packed with Zstandard. That is all
 * `tasks/regulars` writes, so this stays a few lines and needs no renderer:
 * the texels are numbers the shader computes with (a shade, a dye index),
 * not pictures to hand to a transcoder.
 */
import {
    read,
    KHR_SUPERCOMPRESSION_NONE,
    KHR_SUPERCOMPRESSION_ZSTD,
    VK_FORMAT_R8_UNORM,
    VK_FORMAT_R8G8B8A8_SRGB,
    VK_FORMAT_R8G8B8A8_UNORM,
} from "three/examples/jsm/libs/ktx-parse.module.js";
import { ZSTDDecoder } from "three/examples/jsm/libs/zstddec.module.js";

export interface RegularsSheet {
    width: number;
    height: number;
    /** 1 (numbers) or 4 (colour). */
    channels: number;
    /** Whether the texels are sRGB colours. */
    srgb: boolean;
    /** Rows from the top, as the avatar files' own pictures are. */
    data: Uint8Array;
}

let decoder: Promise<ZSTDDecoder> | undefined;

export async function readRegularsSheet(
    file: ArrayBuffer | Uint8Array
): Promise<RegularsSheet> {
    const container = read(
        file instanceof Uint8Array ? file : new Uint8Array(file)
    );
    const channels = {
        [VK_FORMAT_R8_UNORM]: 1,
        [VK_FORMAT_R8G8B8A8_UNORM]: 4,
        [VK_FORMAT_R8G8B8A8_SRGB]: 4,
    }[container.vkFormat];
    const level = container.levels[0];
    if (!channels || !level || container.layerCount || container.faceCount > 1)
        throw new Error("Not a sheet of the Regulars kit");
    const size = container.pixelWidth * container.pixelHeight * channels;
    let data: Uint8Array = level.levelData;
    if (container.supercompressionScheme === KHR_SUPERCOMPRESSION_ZSTD) {
        decoder ||= (async () => {
            const zstd = new ZSTDDecoder();
            await zstd.init();
            return zstd;
        })();
        data = (await decoder).decode(level.levelData, size);
    } else if (container.supercompressionScheme !== KHR_SUPERCOMPRESSION_NONE)
        throw new Error("Not a sheet of the Regulars kit");
    if (data.length !== size) throw new Error("The sheet is cut short");
    return {
        width: container.pixelWidth,
        height: container.pixelHeight,
        channels,
        srgb: container.vkFormat === VK_FORMAT_R8G8B8A8_SRGB,
        data,
    };
}
