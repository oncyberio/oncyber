/** @jest-environment node */
import fs from "fs";
import path from "path";
import * as THREE from "three/webgpu";
import { readGlb, REGULARS_FOLDER } from "./avatarFiles.jest";
import { REGULARS_KIT_URL, type RegularsKit } from "./kit";
import { loadRegularsSheets } from "./sheets";

const kit: RegularsKit =
    readGlb("kit.glb").json.meshes[0].primitives[0].extras.regulars;
const world = globalThis as { window?: unknown; fetch?: unknown };
const before = { window: world.window, fetch: world.fetch };
let asked: Array<{ url: string; signal?: AbortSignal }>;
let missing: string;

beforeEach(() => {
    asked = [];
    missing = "";
    world.window = { location: { href: "https://oncyber.test/lobby?x=1" } };
    const served = (bytes: Buffer) => ({
        ok: true,
        arrayBuffer: async () =>
            bytes.buffer.slice(
                bytes.byteOffset,
                bytes.byteOffset + bytes.byteLength
            ),
    });
    // The site's own files, as the page would be served them.
    world.fetch = jest.fn(
        async (address: URL | string, init?: { signal?: AbortSignal }) => {
            const url = new URL(address);
            // The unpacker starts its own code from a data address.
            if (url.protocol === "data:")
                return served(
                    Buffer.from(String(address).split(",")[1], "base64")
                );
            asked.push({ url: url.href, signal: init?.signal });
            const name = path.basename(url.pathname);
            if (name === missing) return { ok: false };
            return served(fs.readFileSync(path.join(REGULARS_FOLDER, name)));
        }
    );
});
afterEach(() => {
    world.window = before.window;
    world.fetch = before.fetch;
});

test("the three sheets come from beside the kit, each read the way its texels are meant", async () => {
    const stop = new AbortController();
    const sheets = await loadRegularsSheets(kit, { signal: stop.signal });
    const folder = new URL(
        ".",
        new URL(REGULARS_KIT_URL, "https://oncyber.test")
    );
    expect(asked.map((request) => request.url).sort()).toEqual(
        ["fabric.ktx2", "paint.ktx2", "prints.ktx2"].map(
            (name) => new URL(name, folder).href
        )
    );
    // Calling the load off reaches every request.
    expect(asked.map((request) => request.signal)).toEqual([
        stop.signal,
        stop.signal,
        stop.signal,
    ]);
    // Fabric: one grey channel, smoothed between texels and never shrunk,
    // as an avatar file's own sheet is read.
    expect(sheets.fabric.image).toMatchObject({ width: 2048, height: 1792 });
    expect(sheets.fabric).toMatchObject({
        format: THREE.RedFormat,
        colorSpace: THREE.NoColorSpace,
        magFilter: THREE.LinearFilter,
        minFilter: THREE.LinearFilter,
        generateMipmaps: false,
        flipY: false,
        wrapS: THREE.ClampToEdgeWrapping,
        wrapT: THREE.ClampToEdgeWrapping,
    });
    // Prints: each texel names a dye, and two dyes' numbers never blend.
    expect(sheets.prints.image).toMatchObject({ width: 1024, height: 1200 });
    expect(sheets.prints).toMatchObject({
        format: THREE.RedFormat,
        colorSpace: THREE.NoColorSpace,
        magFilter: THREE.NearestFilter,
        minFilter: THREE.NearestFilter,
        generateMipmaps: false,
        flipY: false,
    });
    // Paint: a picture in colour, shrunk with distance like any other.
    expect(sheets.paint.image).toMatchObject({ width: 512, height: 512 });
    expect(sheets.paint).toMatchObject({
        format: THREE.RGBAFormat,
        colorSpace: THREE.SRGBColorSpace,
        magFilter: THREE.LinearFilter,
        minFilter: THREE.LinearMipmapLinearFilter,
        generateMipmaps: true,
        flipY: false,
    });
    expect(sheets.bytes).toBe(
        2048 * 1792 + 1024 * 1200 + Math.ceil((512 * 512 * 4 * 4) / 3)
    );
    const released = [sheets.fabric, sheets.prints, sheets.paint].map((sheet) =>
        jest.spyOn(sheet, "dispose")
    );
    sheets.dispose();
    released.forEach((dispose) => expect(dispose).toHaveBeenCalledTimes(1));
});

test("a kit kept somewhere else brings its sheets from there", async () => {
    await loadRegularsSheets(kit, {
        kitUrl: "https://files.oncyber.test/regulars/v2/kit.glb",
    });
    expect(asked.map((request) => request.url).sort()).toEqual([
        "https://files.oncyber.test/regulars/v2/fabric.ktx2",
        "https://files.oncyber.test/regulars/v2/paint.ktx2",
        "https://files.oncyber.test/regulars/v2/prints.ktx2",
    ]);
});

test("a missing sheet, or sheets made for another kit, load nothing", async () => {
    missing = "prints.ktx2";
    await expect(loadRegularsSheets(kit)).rejects.toThrow(
        "A Regulars sheet is missing"
    );
    missing = "";
    for (const sheet of [
        { ...kit.sheet, width: 512 },
        { ...kit.sheet, rows: 3 },
        { ...kit.sheet, printHeight: 512 },
        // The painted sheet where the fabric should be.
        { ...kit.sheet, fabric: kit.sheet.paint },
        { ...kit.sheet, paint: kit.sheet.prints },
    ])
        await expect(loadRegularsSheets({ sheet })).rejects.toThrow(
            "The Regulars sheets do not fit this kit"
        );
});
