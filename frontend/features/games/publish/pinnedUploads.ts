/**
 * Upload mode `pinata` of publishing from outside the repository
 * (docs/games/publishing.md): the creator's command sends the release
 * straight to the site's Pinata account through a short-lived signed
 * address, and the site reads every file back through its gateway before
 * it registers anything.
 *
 * A signed URL accepts one CAR with a single directory root: the checked
 * release files, and the card's picture (`thumbnail.jpg`) beside them. The
 * server verifies the returned CID through its own gateway before making a
 * game playable. Anyone can read that folder, so a private version of a
 * game never goes there.
 */
import { createHash } from "crypto";
import { PINATA_GATEWAY } from "@utils/pinataUpload";
import { pinnedGatewayBase } from "./gameRelease";
import { gatewayGet, type GatewayResponse } from "./pinnedGateway";
import {
    PUBLISH_THUMBNAIL,
    PUBLISH_THUMBNAIL_MAX,
    type PublishFile,
} from "./publishedGames";

export interface PinnedUploadSigner {
    /** A short-lived address the command may send one upload to. */
    sign(request: {
        /** A name for the upload in the storage account. */
        name: string;
        maxBytes: number;
        expiresSeconds: number;
    }): Promise<string>;
}

export interface PinnedUploads {
    signer: PinnedUploadSigner;
    /** The gateway origin releases are read through, with no trailing slash. */
    gateway: string;
}

/**
 * Pinata's signed upload URLs: `POST /v3/files/sign` with the account's
 * key answers `{ data: "<url>" }`. Only the request named in Pinata's
 * documentation is made; the key never leaves this server.
 */
export function pinataSigner(options: {
    jwt: string;
    fetch?: typeof fetch;
    api?: string;
}): PinnedUploadSigner {
    const { jwt, api = "https://uploads.pinata.cloud" } = options;
    const request = options.fetch ?? globalThis.fetch;
    return {
        async sign({ name, maxBytes, expiresSeconds }) {
            const response = await request(`${api}/v3/files/sign`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${jwt}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    network: "public",
                    // Pinata counts `expires` from here and lists the date
                    // among what a request must have.
                    date: Math.floor(Date.now() / 1000),
                    expires: expiresSeconds,
                    filename: name,
                    max_file_size: maxBytes,
                }),
            });
            if (!response.ok)
                throw new Error(`storage answered ${response.status}`);
            const url = (await response.json())?.data;
            let parsed: URL | null = null;
            try {
                parsed = new URL(url);
            } catch {
                // Not an address.
            }
            if (typeof url !== "string" || parsed?.protocol !== "https:")
                throw new Error("storage returned no upload address");
            return url;
        },
    };
}

/**
 * Public releases use Pinata by default on hosts with its key: the account
 * gallery uploads already go to, read through the same gateway as those
 * unless `GAMES_RELEASES_GATEWAY` names another.
 */
export function pinnedUploadsConfig(
    env: Record<string, string | undefined> = process.env
): PinnedUploads | null {
    const mode = env.GAMES_PUBLISHING_PINATA?.trim();
    if (mode && mode !== "car") return null;
    const gateway = (env.GAMES_RELEASES_GATEWAY?.trim() || PINATA_GATEWAY)
        .replace(/\/+$/, "")
        .replace(/\/ipfs$/, "");
    if (!env.PINATA_JWT_KEY?.trim()) return null;
    try {
        const url = new URL(gateway);
        if (url.protocol !== "https:" || url.origin !== gateway) return null;
    } catch {
        return null;
    }
    return { signer: pinataSigner({ jwt: env.PINATA_JWT_KEY }), gateway };
}

/** The gateway folder of a CID, if the releases route would serve it. */
export function pinnedReleaseBase(
    gateway: string,
    address: unknown
): string | null {
    return typeof address === "string"
        ? pinnedGatewayBase({
              backend: "pinata",
              address,
              base: `${gateway}/ipfs/${address}/`,
          })
        : null;
}

type Get = (url: URL) => Promise<GatewayResponse>;

async function readBack(get: Get, base: string, file: PublishFile) {
    const url = new URL(
        file.path.split("/").map(encodeURIComponent).join("/"),
        base
    );
    if (!url.href.startsWith(base)) return "bad path";
    const { status, body } = await get(url);
    if (status !== 200) {
        body.destroy();
        return `gateway answered ${status}`;
    }
    const hash = createHash("sha256");
    let bytes = 0;
    for await (const chunk of body) {
        bytes += chunk.length;
        // Never read more than the file was said to hold.
        if (bytes > file.bytes) {
            body.destroy();
            return `longer than ${file.bytes} bytes`;
        }
        hash.update(chunk);
    }
    if (bytes !== file.bytes) return `${bytes} bytes, not ${file.bytes}`;
    return hash.digest("hex") === file.sha256 ? null : "SHA-256 differs";
}

/**
 * Reads every file of a release back from its gateway folder and compares
 * it with the list `begin` took. Returns the problems; none means the
 * stored release is the one that was checked.
 */
export async function verifyPinnedRelease(
    base: string,
    files: ReadonlyArray<PublishFile>,
    { get = gatewayGet as Get, concurrency = 6 } = {}
): Promise<Array<{ path: string; problem: string }>> {
    const problems: Array<{ path: string; problem: string }> = [];
    let next = 0;
    const worker = async () => {
        while (next < files.length && problems.length < 5) {
            const file = files[next++];
            const problem = await readBack(get, base, file).catch((error) =>
                String(error?.message ?? error)
            );
            if (problem) problems.push({ path: file.path, problem });
        }
    };
    await Promise.all(
        Array.from({ length: Math.min(concurrency, files.length) }, worker)
    );
    return problems;
}

/**
 * Whether the folder of a verified release holds the card's picture: a JPEG
 * of a fair size at `thumbnail.jpg`, as the other upload modes ask of one.
 * Commands before 0.3.3 send none, and a game is published without one, so
 * nothing here fails a publish. A gateway that did not answer is asked once
 * more.
 */
export async function pinnedPicture(
    base: string,
    { get = gatewayGet as Get, tries = 2 } = {}
): Promise<boolean> {
    const url = new URL(PUBLISH_THUMBNAIL, base);
    for (let attempt = 0; attempt < tries; attempt++) {
        try {
            const { status, body } = await get(url);
            if (status !== 200) {
                body.destroy();
                if (status === 404) return false;
                continue;
            }
            // The first bytes, to tell a JPEG.
            const head: number[] = [];
            let bytes = 0;
            for await (const chunk of body) {
                bytes += chunk.length;
                if (bytes > PUBLISH_THUMBNAIL_MAX) {
                    body.destroy();
                    return false;
                }
                for (let at = 0; head.length < 3 && at < chunk.length; at++)
                    head.push(chunk[at]);
            }
            return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
        } catch {
            // The gateway dropped the connection or stayed silent.
        }
    }
    return false;
}
