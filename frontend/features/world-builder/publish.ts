import { md5 } from "@noble/hashes/legacy";
import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";
import api from "@api/gamePublish/_api";
import type { PublishBegin } from "@features/games/publish/publishedGames";
import { checkArrival } from "./arrival";
import { type Plan, validatePlan } from "./plan";

type Shell = Pick<PublishBegin, "entry" | "manifest" | "files">;
type Begin = Awaited<ReturnType<typeof api.begin>>;

function describe(path: string, data: ArrayBuffer) {
    const bytes = new Uint8Array(data);
    return {
        path,
        bytes: bytes.length,
        sha256: bytesToHex(sha256(bytes)),
        // The storage service expects Content-MD5 in addition to the
        // SHA-256 verified by the registry.
        md5: bytesToHex(md5(bytes)),
    };
}

async function load(path: string) {
    const res = await fetch("/world-builder/" + path, {
        mode: "same-origin",
        redirect: "error",
        cache: "no-store",
    });
    if (!res.ok) throw new Error("Could not load the world files. Try again.");
    return res;
}

/** Only release assets and the validated plan travel to the registry. */
async function prepare(id: string, plan: Plan) {
    const shell: Shell = await (await load("release.json")).json();
    const paths = new Set(["plan.json"]);
    const data = new Map<string, ArrayBuffer>();
    const json = Uint8Array.from(
        new TextEncoder().encode(JSON.stringify(plan))
    ).buffer;
    data.set("plan.json", json);
    let total = json.byteLength;
    if (!Array.isArray(shell.files) || shell.files.length >= 400)
        throw new Error("Invalid release file list.");
    for (const { path, bytes } of shell.files) {
        if (
            typeof path !== "string" ||
            path.length > 200 ||
            path
                .split("/")
                .some(
                    (part) =>
                        !/^[A-Za-z0-9_][A-Za-z0-9._@+~-]*$/.test(part) ||
                        part.endsWith(".")
                ) ||
            paths.has(path.toLowerCase()) ||
            !Number.isSafeInteger(bytes) ||
            bytes < 0
        )
            throw new Error("Invalid release file.");
        paths.add(path.toLowerCase());
        total += bytes;
    }
    if (!paths.has("index.html") || total > 30 * 1024 * 1024)
        throw new Error("Invalid world release.");
    await Promise.all(
        shell.files.map(async (file) => {
            const bytes = await (
                await load("release/" + file.path)
            ).arrayBuffer();
            const checked = describe(file.path, bytes);
            if (
                checked.bytes !== file.bytes ||
                checked.sha256 !== file.sha256 ||
                checked.md5 !== file.md5
            )
                throw new Error(
                    "The world files changed. Reload before publishing."
                );
            data.set(file.path, bytes);
        })
    );
    const files = [...shell.files, describe("plan.json", json)].sort((a, b) =>
        a.path < b.path ? -1 : a.path > b.path ? 1 : 0
    );
    const lines = files.map((file) => file.path + ":" + file.sha256).join("\n");
    const release = bytesToHex(sha256(lines)).slice(0, 16);
    const manifest = { ...shell.manifest, name: plan.title };
    const entry = {
        ...shell.entry,
        id,
        title: plan.title,
        thumbnail: `/game-builds/${id}/thumbnail.jpg`,
    };
    return { data, files, release, manifest, entry };
}

function uploads(
    { uploadId, upload }: Begin,
    data: Map<string, ArrayBuffer>,
    token: string
) {
    if (upload.mode === "site") {
        // Construct the only address allowed to receive the account token.
        // No upload follows redirects or sends browser cookies.
        const base = new URL(
            `/api/games/uploads/${uploadId}/`,
            window.location.origin
        );
        if (!token || new URL(upload.url, base.origin).href !== base.href)
            throw new Error("Invalid upload address or missing session.");
        return [...data].map(([path, body]) => ({
            url: new URL(path, base).href,
            headers: {
                Authorization: "Bearer " + token,
                "Content-Type": "application/octet-stream",
            },
            body,
        }));
    }
    if (upload.mode !== "storage")
        throw new Error(
            "This site does not support publishing from the builder."
        );
    const targets = new Map(upload.files.map((part) => [part.path, part]));
    return [...data].map(([path, body]) => {
        const part = targets.get(path);
        if (!part) throw new Error("Missing storage upload address.");
        const url = new URL(part.url);
        const local = (host: string) =>
            ["localhost", "127.0.0.1", "[::1]"].includes(host);
        const emulator =
            url.protocol === "http:" &&
            local(url.hostname) &&
            local(window.location.hostname);
        const bucket =
            url.protocol === "https:" &&
            /(^|\.)storage\.googleapis\.com$/.test(url.hostname);
        if (
            (!emulator && !bucket) ||
            url.username ||
            url.password ||
            Object.keys(part.headers).some(
                (name) =>
                    ![
                        "content-type",
                        "content-md5",
                        "x-goog-content-length-range",
                        "x-goog-if-generation-match",
                    ].includes(name.toLowerCase())
            )
        )
            throw new Error("Invalid storage upload address or headers.");
        return { url: url.href, headers: part.headers, body };
    });
}

/** Called only after the creator confirms the release. Run the checked
 * SDK shell with this plan in an isolated frame before registering anything. */
export async function publishWorld(
    raw: Plan,
    id: string,
    token: string,
    photo?: Pick<Blob, "type" | "size" | "arrayBuffer"> | null
): Promise<string> {
    if (!/^[a-z][a-z0-9-]{2,31}$/.test(id) || /--|-$|-party(-|$)/.test(id))
        throw new Error("Choose a valid Oncyber project id.");
    const plan = validatePlan(raw);
    const { data, files, release, manifest, entry } = await prepare(id, plan);
    await checkArrival(plan);
    const begun = await api.begin({
        id,
        manifest,
        entry,
        files,
        check: {
            status: "passed",
            checkedAt: new Date().toISOString(),
            release,
        },
    });
    if (
        begun.release !== release ||
        !/^[A-Za-z0-9_-]{20,40}$/.test(begun.uploadId)
    )
        throw new Error("The upload did not match the checked release.");
    if (!begun.stored) {
        // Like the CLI, send the optional card alongside the release, never
        // in its hash or its executable file list.
        if (
            photo?.type === "image/jpeg" &&
            photo.size > 0 &&
            photo.size <= 512 * 1024
        )
            data.set("thumbnail.jpg", await photo.arrayBuffer());
        const pending = uploads(begun, data, token);
        // Match the CLI's storage concurrency. Never register a partial upload.
        for (let offset = 0; offset < pending.length; offset += 4) {
            await Promise.all(
                pending
                    .slice(offset, offset + 4)
                    .map(async ({ url, headers, body }) => {
                        const sent = await fetch(url, {
                            method: "PUT",
                            headers,
                            body,
                            credentials: "omit",
                            redirect: "error",
                            referrerPolicy: "no-referrer",
                        });
                        if (!sent.ok)
                            throw new Error(
                                "A world file failed to upload. Try publishing again."
                            );
                    })
            );
        }
    }
    const finished = await api.finish({ uploadId: begun.uploadId });
    if (finished.id !== id || finished.release !== release)
        throw new Error("Could not confirm this release.");
    return "/games/" + id;
}
