/** @jest-environment node */
import sharp, { type Color, type Sharp } from "sharp";
import {
    describe as caption,
    keepCollection,
    keepPrint,
    readPrint,
} from "./print";
// Resolve the real native addon with Node (Jest cannot resolve sharp's
// conditional .node export).
jest.mock("sharp", () =>
    (process as any).getBuiltinModule("module").createRequire(__filename)(
        "sharp"
    )
);

const cid = (letter: string) => "bafkrei" + letter.repeat(52);
const paper = { r: 252, g: 251, b: 245 };
const at = Date.UTC(2026, 11, 26, 12);

/** Something with edges, as a photo has. */
function scene(width = 1000, height = 800) {
    const pixels = Buffer.alloc(width * height * 3);
    for (let i = 0; i < width * height; i++) {
        const [x, y] = [i % width, Math.floor(i / width)];
        pixels[i * 3] = (x * 255) / width;
        pixels[i * 3 + 1] = (y * 255) / height;
        pixels[i * 3 + 2] = (x >> 5) % 2 ? 40 : 200;
    }
    return sharp(pixels, { raw: { width, height, channels: 3 } })
        .png()
        .toBuffer();
}
async function card({
    side = 1064,
    background = paper as Color,
    photo = undefined as Buffer | undefined,
    keep = (image: Sharp) => image,
} = {}) {
    const image = sharp({
        create: { width: side, height: side, channels: 4, background },
    }).composite([{ input: photo ?? (await scene()), left: 32, top: 32 }]);
    return (await keep(image).png().toBuffer()).toString("base64");
}

test("a print is kept as its pixels alone", async () => {
    const png = await card({
        keep: (image) =>
            image.withMetadata({
                exif: { IFD0: { Copyright: "something hidden" } },
            }),
    });
    expect(Buffer.from(png, "base64").includes("something hidden")).toBe(true);
    const kept = await readPrint(png);
    expect(kept.includes("something hidden")).toBe(false);
    const info = await sharp(kept).metadata();
    expect(info).toMatchObject({
        format: "png",
        width: 1064,
        height: 1064,
        channels: 3,
        hasAlpha: false,
    });
    const same = async (image: Buffer | string) =>
        sharp(typeof image === "string" ? Buffer.from(image, "base64") : image)
            .removeAlpha()
            .raw()
            .toBuffer();
    expect((await same(kept)).equals(await same(png))).toBe(true);
});

test("an empty, garbled or foreign picture is never sold as a photo", async () => {
    const blank = await sharp({
        create: { width: 1000, height: 800, channels: 3, background: "black" },
    })
        .png()
        .toBuffer();
    // What a browser that hides its pictures from pages hands out.
    const noise = Buffer.from(
        Array.from({ length: 1064 * 1064 * 3 }, (_, i) => (i * 7919) % 256)
    );
    const refused = [
        await card({ photo: blank }),
        await card({ background: "black" }),
        await card({ side: 1200 }),
        (
            await sharp(noise, {
                raw: { width: 1064, height: 1064, channels: 3 },
            })
                .png()
                .toBuffer()
        ).toString("base64"),
        (await card()).slice(0, 4000),
        "iVBORw0KGgo" + "A".repeat(200),
        "/9j/" + "A".repeat(200),
        "not base64 at all!",
        "",
    ];
    for (const png of refused)
        await expect(readPrint(png)).rejects.toThrow("print");
});

test("wallets show the round beside the picture", async () => {
    const pin = jest
        .fn()
        .mockResolvedValueOnce(cid("a"))
        .mockResolvedValueOnce(cid("b"));
    expect(
        await keepPrint(pin, await card(), { score: 1230, cans: 19 }, at)
    ).toEqual({ image: cid("a"), file: cid("b") });
    const [[picture, type], [description, kind]] = pin.mock.calls;
    expect([type, kind]).toEqual(["image/png", "application/json"]);
    expect((await sharp(picture).metadata()).width).toBe(1064);
    expect(JSON.parse(description)).toEqual({
        name: "Luna Luna ’87, 1,230 points",
        description: expect.stringContaining("shooting gallery"),
        image: "ipfs://" + cid("a"),
        external_url: "https://www.oncyber.com/games/luna-luna-1987",
        attributes: [
            { trait_type: "Points", value: 1230 },
            { trait_type: "Hits", value: 19 },
            {
                trait_type: "Taken",
                display_type: "date",
                value: Math.floor(at / 1000),
            },
        ],
    });
    expect(caption({ score: 1, cans: 1 }, cid("a"), at).name).toBe(
        "Luna Luna ’87, 1 point"
    );
});

test("nothing is written down before its picture is safe", async () => {
    const pin = jest.fn().mockRejectedValue(Error("storage"));
    await expect(
        keepPrint(pin, await card(), { score: 1, cans: 1 }, at)
    ).rejects.toThrow("storage");
    expect(pin).toHaveBeenCalledTimes(1);
});

test("the collection says what it is", async () => {
    const pin = jest.fn().mockResolvedValue(cid("c"));
    expect(await keepCollection(pin)).toBe("ipfs://" + cid("c"));
    expect(JSON.parse(pin.mock.calls[0][0])).toMatchObject({
        name: "Luna Luna Photos",
        external_link: "https://www.oncyber.com/games/luna-luna-1987",
    });
});
