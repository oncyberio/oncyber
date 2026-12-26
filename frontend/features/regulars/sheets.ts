/**
 * Loads the kit's sheets as textures: the fabric every dyed surface is
 * shaded by, the uniforms' prints, and the figures' painted sheet.
 */
import * as THREE from "three/webgpu";
import { readRegularsSheet, type RegularsSheet } from "./ktx2";
import { REGULARS_KIT_URL, type RegularsKit } from "./kit";

export interface RegularsSheets {
    fabric: THREE.DataTexture;
    prints: THREE.DataTexture;
    paint: THREE.DataTexture;
    /** Bytes the three hold on the graphics card. */
    bytes: number;
    dispose(): void;
}

function sheetTexture(sheet: RegularsSheet, filtered: boolean) {
    const map = new THREE.DataTexture(
        sheet.data,
        sheet.width,
        sheet.height,
        sheet.channels === 1 ? THREE.RedFormat : THREE.RGBAFormat,
        THREE.UnsignedByteType
    );
    map.colorSpace = sheet.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
    map.magFilter = filtered ? THREE.LinearFilter : THREE.NearestFilter;
    // A painted sheet shrinks with distance, as its avatar file's does.
    // The fabric is read as the files read theirs: filtered, never shrunk.
    map.generateMipmaps = filtered && sheet.srgb;
    map.minFilter = !filtered
        ? THREE.NearestFilter
        : sheet.srgb
        ? THREE.LinearMipmapLinearFilter
        : THREE.LinearFilter;
    map.flipY = false;
    map.needsUpdate = true;
    return map;
}

/** Fetch and unpack the sheets the kit names, from beside the kit. */
export async function loadRegularsSheets(
    kit: Pick<RegularsKit, "sheet">,
    options: { signal?: AbortSignal; kitUrl?: string } = {}
): Promise<RegularsSheets> {
    const base = new URL(
        ".",
        new URL(options.kitUrl || REGULARS_KIT_URL, window.location.href)
    );
    const load = async (name: string) => {
        const response = await fetch(new URL(name, base), {
            signal: options.signal,
        });
        if (!response.ok) throw new Error("A Regulars sheet is missing");
        return readRegularsSheet(await response.arrayBuffer());
    };
    const [fabric, prints, paint] = await Promise.all([
        load(kit.sheet.fabric),
        load(kit.sheet.prints),
        load(kit.sheet.paint),
    ]);
    if (
        fabric.channels !== 1 ||
        fabric.width !== kit.sheet.width * kit.sheet.columns ||
        fabric.height !== kit.sheet.height * kit.sheet.rows ||
        prints.channels !== 1 ||
        prints.width !== kit.sheet.width ||
        prints.height % kit.sheet.printHeight ||
        paint.channels !== 4
    )
        throw new Error("The Regulars sheets do not fit this kit");
    const textures = {
        fabric: sheetTexture(fabric, true),
        prints: sheetTexture(prints, false),
        paint: sheetTexture(paint, true),
    };
    return {
        ...textures,
        bytes:
            fabric.data.length +
            prints.data.length +
            Math.ceil((paint.data.length * 4) / 3),
        dispose() {
            textures.fabric.dispose();
            textures.prints.dispose();
            textures.paint.dispose();
        },
    };
}
