// Branch-only preview of a game that lives outside this repo. Keep the
// registry, its immutable release URLs and every other site unchanged.
import { gunzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const frontend = resolve(here, "../..");
const config = join(frontend, "features/games/commerce/moments/preview.json");
const manifest = join(here, "files.json");
const delta = join(here, "changes.patch.gz");
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const json = async (file) => JSON.parse(await readFile(file, "utf8"));
const prefix = Buffer.from([0]); // git must treat minified JS as binary.
const readBlob = async (path, expected) => {
    const bytes = await readFile(path);
    if (digest(bytes) !== expected)
        throw new Error("Unexpected content: " + path);
    return bytes;
};

export async function prepare(output, get) {
    const { base, folder } = await json(config);
    const { files, patch, network } = await json(manifest);
    const scratch = await mkdtemp(join(tmpdir(), "park-moment-"));
    try {
        for (const { name, before, from } of files) {
            const src = await get(base, from);
            if (digest(src) !== before)
                throw Error("Unexpected park file: " + from);
            await writeFile(join(scratch, name), Buffer.concat([prefix, src]));
        }
        // No checkout or index. Apply only the tracked delta, never game input.
        execFileSync("git", ["apply", "--no-index", "--binary", "-"], {
            input: gunzipSync(await readBlob(delta, patch), {
                maxOutputLength: 5000000,
            }),
            cwd: scratch,
        });
        const assets = [];
        for (const { name, after, to } of files) {
            const bytes = (await readFile(join(scratch, name))).subarray(1);
            if (digest(bytes) !== after)
                throw Error("Unexpected result: " + to);
            assets.push([to, bytes]);
        }
        const policy = await get(base, "network.json");
        if (digest(policy) !== network) throw Error("Unexpected game policy");
        const dir = join(output, folder);
        await mkdir(join(dir, "assets"), { recursive: true });
        await writeFile(join(dir, "network.json"), policy);
        for (const [path, bytes] of assets)
            await writeFile(join(dir, path), bytes);
        console.log("Verified Luna Luna commerce preview", folder);
    } finally {
        await rm(scratch, { recursive: true, force: true });
    }
}

async function hostedFile(base, name) {
    const root =
        "https://oncyber-git-dev-oncyber.vercel.app/api/games/releases/luna-luna-1987/";
    const url = root + base + "/" + name;
    const response = await fetch(url, {
        redirect: "error",
        credentials: "omit",
        headers: { "Sec-Fetch-Dest": "iframe" },
        signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) throw Error(name + " returned " + response.status);
    return Buffer.from(await response.arrayBuffer());
}

if (
    process.argv[1] === fileURLToPath(import.meta.url) &&
    process.env.VERCEL_ENV === "preview" &&
    process.env.VERCEL_GIT_COMMIT_REF === "dev-commerce"
) {
    // Temporary Vercel-only preflight for the named commit. No network,
    // transaction, private key logging, file output or client bundle.
    if (
        process.env.VERCEL === "1" &&
        process.env.VERCEL_GIT_REPO_OWNER === "oncyberio" &&
        process.env.VERCEL_GIT_REPO_SLUG === "oncyber" &&
        process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim() ===
            "Check public Sepolia deployer address in dev-commerce build only"
    ) {
        const { createECDH } = await import("node:crypto");
        const { utils } = await import("ethers");
        let bytes;
        let publicAddress = "unavailable";
        try {
            const value = process.env.GOERLI_MANAGER_PRIVATE_KEY?.trim();
            if (value && /^(0x)?[a-f0-9]{64}$/i.test(value)) {
                bytes = Buffer.from(value.replace(/^0x/i, ""), "hex");
                const curve = createECDH("secp256k1");
                curve.setPrivateKey(bytes);
                const result = utils.computeAddress(curve.getPublicKey());
                if (/^0x[0-9a-fA-F]{40}$/.test(result))
                    publicAddress = result;
            }
        } catch {
            // Cryptographic exceptions can contain input data.
        } finally {
            bytes?.fill(0);
        }
        console.log("Sepolia preflight public address", publicAddress);
    }
    await prepare(join(frontend, "public/game-builds"), hostedFile);
}
