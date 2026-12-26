import sharp from "sharp";
import { createHash } from "crypto";
import { validCid, type Offer } from "./postcard";

export async function pinFile(
    jwt: string,
    bytes: Buffer,
    type: string,
    name: string
) {
    const form = new FormData();
    form.set("network", "public");
    form.set("file", new Blob([new Uint8Array(bytes)], { type }), name);
    const reply = await fetch("https://uploads.pinata.cloud/v3/files", {
        method: "POST",
        headers: { Authorization: "Bearer " + jwt },
        body: form,
        redirect: "error",
        signal: AbortSignal.timeout(15000),
    });
    if (!reply.ok) throw Error("Pin failed");
    const { data } = await reply.json();
    if (!validCid(data?.cid)) throw Error("Missing CID");
    return data.cid as string;
}

export async function publishPrint(
    png: string,
    offer: Offer,
    pin: (data: Buffer, type: string, name: string) => Promise<string>
) {
    if (
        png.length > 4_000_000 ||
        !png.startsWith("iVBORw0KGgo") ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(png)
    )
        throw Error("Bad print");
    const picture = sharp(Buffer.from(png, "base64"), {
        limitInputPixels: 1064 * 1064,
        failOn: "warning",
    });
    const info = await picture.metadata();
    if (
        info.format !== "png" ||
        info.width !== 1064 ||
        info.height !== 1064 ||
        (info.pages ?? 1) !== 1 ||
        info.depth !== "uchar"
    )
        throw Error("Invalid print size");
    // Re-encode, strip metadata and flatten hidden alpha. Never pin arbitrary uploads.
    const bytes = await picture
        .flatten({ background: "white" })
        .png()
        .toBuffer();
    const photo = "0x" + createHash("sha256").update(bytes).digest("hex");
    const image = await pin(bytes, "image/png", "postcard.png");
    if (!validCid(image)) throw Error("Invalid image CID");
    const metadata = Buffer.from(
        JSON.stringify({
            name: "Luna Luna · Schießbude · " + offer.score,
            description:
                "A souvenir from the Oncyber gallery. Game-reported results, for display only.",
            image: "ipfs://" + image,
            image_sha256: photo,
            attributes: [
                { trait_type: "Score", value: offer.score },
                { trait_type: "Hits", value: offer.cans },
            ],
        })
    );
    const cid = await pin(metadata, "application/json", "moment.json");
    if (!validCid(cid)) throw Error("Invalid metadata CID");
    return { photo, uri: "ipfs://" + cid };
}
