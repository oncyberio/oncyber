// A small client for the hosted model queue: submit, wait, download.
//
// Needs FAL_KEY in the environment, and the network allowed to reach
// queue.fal.run and the file hosts (*.fal.media). Local pictures go up as
// data URIs, so no upload step is needed.
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const QUEUE = "https://queue.fal.run";

export class GenerationProblem extends Error {}

function key() {
    const k = process.env.FAL_KEY;
    if (!k)
        throw new GenerationProblem(
            "FAL_KEY is not set: the image models need a key in the environment",
        );
    return k;
}

async function call(url, init = {}) {
    let res;
    try {
        res = await fetch(url, {
            ...init,
            headers: {
                Authorization: `Key ${key()}`,
                "Content-Type": "application/json",
                ...(init.headers || {}),
            },
        });
    } catch (error) {
        throw new GenerationProblem(
            `could not reach ${new URL(url).host} (${
                error.cause?.code || error.message
            }); ` + "is the host allowed on this network?",
        );
    }
    const text = await res.text();
    if (!res.ok)
        throw new GenerationProblem(
            `${new URL(url).pathname} answered ${res.status}: ${text.slice(
                0,
                400,
            )}`,
        );
    return text ? JSON.parse(text) : null;
}

const MIME = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
};

/** A local path or bytes as something a model takes for an image URL. */
export async function imageInput(source, mime = "image/png") {
    if (typeof source === "string" && /^(https?:|data:)/.test(source))
        return source;
    const bytes =
        typeof source === "string"
            ? await readFile(source)
            : Buffer.from(source);
    const type =
        typeof source === "string"
            ? MIME[extname(source).toLowerCase()] || mime
            : mime;
    return `data:${type};base64,${bytes.toString("base64")}`;
}

/**
 * Runs one model and returns its output. Polls the queue every 2 s, up to
 * `timeout` ms (default 6 minutes: high-thinking 4K maps can take several).
 */
export async function run(endpoint, input, { timeout = 360_000, log } = {}) {
    const started = Date.now();
    const job = await call(`${QUEUE}/${endpoint}`, {
        method: "POST",
        body: JSON.stringify(input),
    });
    log?.(`${endpoint} queued (${job.request_id})`);
    for (;;) {
        const status = await call(job.status_url);
        if (status.status === "COMPLETED") break;
        if (status.status === "FAILED" || status.error)
            throw new GenerationProblem(
                `${endpoint} failed: ${JSON.stringify(status).slice(0, 400)}`,
            );
        if (Date.now() - started > timeout)
            throw new GenerationProblem(
                `${endpoint} still running after ${timeout / 1000} s (${
                    job.request_id
                })`,
            );
        await new Promise((r) => setTimeout(r, 2000));
    }
    const out = await call(job.response_url);
    log?.(
        `${endpoint} done in ${((Date.now() - started) / 1000).toFixed(0)} s`,
    );
    return { ...out, requestId: job.request_id };
}

/** Downloads a result file (or decodes a data URI) to bytes. */
export async function download(url) {
    if (url.startsWith("data:")) {
        return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
    }
    let res;
    try {
        res = await fetch(url);
    } catch (error) {
        throw new GenerationProblem(
            `could not download from ${new URL(url).host} (${
                error.cause?.code || error.message
            }); ` + "is the host allowed on this network?",
        );
    }
    if (!res.ok)
        throw new GenerationProblem(`download ${url} answered ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
}
