// Server only. Checks a visitor's print and keeps it, with its description,
// on IPFS. Both are there before anybody pays.
import sharp, { type Region } from "sharp";
import type { Round } from "./photo";

export type Pin = (data: Buffer, type: string, name: string) => Promise<string>;

const cid = (value: unknown): value is string =>
    typeof value === "string" &&
    /^(?:Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{58})$/.test(value);
const park = "https://www.oncyber.com/games/luna-luna-1987";

export function pinata(jwt: string): Pin {
    return async (data, type, name) => {
        const form = new FormData();
        form.set("network", "public");
        form.set("file", new Blob([new Uint8Array(data)], { type }), name);
        const reply = await fetch("https://uploads.pinata.cloud/v3/files", {
            method: "POST",
            headers: { Authorization: "Bearer " + jwt },
            body: form,
            redirect: "error",
            signal: AbortSignal.timeout(20_000),
        });
        if (!reply.ok) throw Error("storage");
        const { data: file } = await reply.json();
        if (!cid(file?.cid)) throw Error("storage");
        return file.cid;
    };
}

// The card the park prints (games/runtime/src/momentPrint.ts): paper all
// around, and the photo itself in the upper part.
const side = 1064;
const margin = 32;
const paper = [252, 251, 245];
const picture = { left: margin, top: margin, width: 1000, height: 800 };

/** The print as it will be kept: only its pixels, without anything hidden. */
export async function readPrint(png: string): Promise<Buffer> {
    const refuse = () => Error("print");
    if (
        png.length > 4_000_000 ||
        !png.startsWith("iVBORw0KGgo") ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(png)
    )
        throw refuse();
    const card = sharp(Buffer.from(png, "base64"), {
        limitInputPixels: side * side,
        failOn: "warning",
    });
    const info = await card.metadata().catch(() => undefined);
    if (
        info?.format !== "png" ||
        info.width !== side ||
        info.height !== side ||
        (info.pages ?? 1) !== 1 ||
        info.depth !== "uchar"
    )
        throw refuse();
    const { data } = await card
        .flatten({ background: "white" })
        .toColourspace("srgb")
        .raw()
        .toBuffer({ resolveWithObject: true })
        .catch(() => {
            throw refuse();
        });
    const plain = () =>
        sharp(data, { raw: { width: side, height: side, channels: 3 } });
    // sharp measures its input, so the part to measure is cut out first.
    const measure = async (area: Region) =>
        sharp(await plain().extract(area).raw().toBuffer(), {
            raw: { width: area.width, height: area.height, channels: 3 },
        }).stats();
    // Some browsers hand out noise or nothing at all when a page reads a
    // picture back. That must never be sold as somebody's photo.
    const [border, photo] = await Promise.all([
        measure({ left: 0, top: 0, width: side, height: margin }),
        measure(picture),
    ]);
    if (
        border.channels.some(
            ({ mean, stdev }, i) => Math.abs(mean - paper[i]) > 6 || stdev > 6
        ) ||
        photo.channels.every(({ stdev }) => stdev < 4)
    )
        throw refuse();
    return plain().png().toBuffer();
}

const points = (score: number) =>
    score.toLocaleString("en-US") + (score === 1 ? " point" : " points");

/** What wallets show beside the picture. */
export const describe = (
    { score, cans }: Round,
    image: string,
    at: number
) => ({
    name: "Luna Luna ’87, " + points(score),
    description:
        "A photo from the shooting gallery in Luna Luna, an art park to walk around in on Oncyber.",
    image: "ipfs://" + image,
    external_url: park,
    attributes: [
        { trait_type: "Points", value: score },
        { trait_type: "Hits", value: cans },
        {
            trait_type: "Taken",
            display_type: "date",
            value: Math.floor(at / 1000),
        },
    ],
});

export async function keepPrint(
    pin: Pin,
    png: string,
    round: Round,
    at: number
) {
    const image = await pin(await readPrint(png), "image/png", "photo.png");
    const file = await pin(
        Buffer.from(JSON.stringify(describe(round, image, at))),
        "application/json",
        "photo.json"
    );
    return { image, file };
}

/** The collection's own page on marketplaces. */
export async function keepCollection(pin: Pin) {
    const file = await pin(
        Buffer.from(
            JSON.stringify({
                name: "Luna Luna Photos",
                description:
                    "Photos from the shooting gallery in Luna Luna, an art park to walk around in on Oncyber. Everyone here played a round and kept the picture.",
                external_link: park,
            })
        ),
        "application/json",
        "collection.json"
    );
    return "ipfs://" + file;
}
