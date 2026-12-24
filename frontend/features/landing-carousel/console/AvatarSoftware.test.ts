/** @jest-environment node */
import { Blob } from "buffer";
import { readFileSync } from "fs";
import { join } from "path";
import sharp from "sharp";
import { avatarStill, shirts, stageDefault } from "./AvatarLooks";
import { createAvatarRenderer } from "./AvatarRenderer";

// Jest 27's resolver cannot load sharp's conditional native export.
jest.mock("sharp", () =>
    (process as any).getBuiltinModule("module").createRequire(__filename)(
        "sharp"
    )
);

const regular = stageDefault;
const asset = (url: string) => join(__dirname, "../../../public", url);
const canvas = { width: 300, height: 150 };
let image: ImageData;
const context = {
    canvas,
    createImageData: (width: number, height: number) => ({
        width,
        height,
        data: new Uint8ClampedArray(width * height * 4),
    }),
    putImageData: (frame: ImageData) => {
        image = frame;
    },
};

// Decode the real VRM texture and capture Canvas2D output in memory.
// GLTFLoader, the skeleton, shader math and rasterization all run as shipped.
beforeAll(() => {
    let blob: Blob, texture: ImageData;
    const events = { addEventListener() {}, removeEventListener() {} };
    Object.assign(globalThis, {
        Blob,
        innerWidth: 1024,
        innerHeight: 900,
        cancelAnimationFrame() {},
        window: { ...events, matchMedia: () => ({ ...events, matches: true }) },
        document: {
            ...events,
            createElement: () => ({
                getContext: () => ({
                    drawImage(source: ImageData) {
                        texture = source;
                    },
                    getImageData: () => texture,
                }),
            }),
        },
        self: {
            URL: {
                createObjectURL(source: Blob) {
                    blob = source;
                    return "blob:texture";
                },
                revokeObjectURL() {},
            },
        },
        fetch: async (url: string) =>
            url === regular.urlCompressed
                ? {
                      ok: true,
                      arrayBuffer: async () =>
                          new Uint8Array(readFileSync(asset(url))).buffer,
                  }
                : { blob: async () => blob },
        createImageBitmap: async (source: Blob) => {
            const { data, info } = await sharp(
                Buffer.from(await source.arrayBuffer())
            )
                .ensureAlpha()
                .raw()
                .toBuffer({ resolveWithObject: true });
            return { ...info, data };
        },
    });
    Object.assign(canvas, events, {
        dataset: {},
        getContext: (kind: string) => (kind === "2d" ? context : null),
    });
});

async function matchesStill(back: boolean) {
    const { data, width, height } = image;
    const reference = await sharp(asset(avatarStill(regular, back)))
        .resize(width, height)
        .raw()
        .toBuffer();
    let shared = 0,
        total = 0,
        error = 0,
        top = height,
        bottom = 0;
    for (let i = 0; i < data.length; i += 4) {
        const drawn = data[i + 3] > 127,
            expected = reference[i + 3] > 127;
        if (drawn) {
            const y = Math.floor(i / 4 / width);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
        }
        if (drawn || expected) total++;
        if (!drawn || !expected) continue;
        shared++;
        for (let j = i; j < i + 3; j++)
            error += Math.abs(data[j] - reference[j]);
    }
    expect(top).toBeGreaterThan(0);
    expect(bottom).toBeLessThan(height - 1);
    expect(bottom - top).toBeGreaterThan(0.86 * height);
    expect(shared / total).toBeGreaterThan(0.97);
    expect(error / (3 * shared)).toBeLessThan(12);
}

test("without WebGL the compact GLB matches both poses, turns and recolors the shirt", async () => {
    const visible = jest.fn();
    const renderer = createAvatarRenderer(canvas as HTMLCanvasElement, visible);
    try {
        await renderer.change(regular);
        expect(visible).toHaveBeenCalledWith(regular.id);
        expect(image.height).toBeLessThanOrEqual(540);
        await matchesStill(false);
        const front = image.data.slice();
        renderer.paint(shirts[2].paint);
        let blue = 0;
        image.data.forEach((value, i) => {
            if (
                i % 4 === 0 &&
                front[i] - value > 50 &&
                image.data[i + 2] > value + 100
            )
                blue++;
        });
        expect(blue).toBeGreaterThan(2500);
        renderer.paint("");
        renderer.turn(Math.PI / 2, true);
        let changed = 0;
        image.data.forEach((value, i) => {
            if (i % 4 === 3 && front[i] !== value) changed++;
        });
        expect(changed).toBeGreaterThan(5000);
        renderer.turnToLobby(true);
        await matchesStill(true);
    } finally {
        renderer.dispose();
    }
});
