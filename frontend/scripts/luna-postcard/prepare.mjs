// Build the host's optional payment adapters separately from the legacy
// Luna Luna postcard preview. The promoted game itself remains immutable.
import { gunzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tempoConfig from "../../features/games/commerce/mainnet/serverConfig.js";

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
        // Only the isolated commerce build gets this canvas helper. Keep the
        // original release, verified delta, permissions and network policy intact.
        const entry = assets.find(([name]) => name === "index.html");
        const html = entry[1].toString("utf8");
        if (!html.includes("</head>")) throw Error("Unexpected park entry");
        const helper = await readFile(join(here, "receipt.js"));
        const file = "assets/receipt-" + digest(helper).slice(0, 16) + ".js";
        assets.push([file, helper]);
        entry[1] = Buffer.from(
            html.replace(
                "</head>",
                `<script defer src="./${file}"></script></head>`
            )
        );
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

function install(kit) {
    // Isolate the optional wallet packages. Never pass app secrets to
    // npm, run install scripts, or install the compiler on the server.
    execFileSync(
        "npm",
        [
            "ci",
            "--prefix",
            kit,
            "--omit=dev",
            "--legacy-peer-deps",
            "--ignore-scripts",
            "--no-audit",
            "--no-fund",
        ],
        {
            cwd: kit,
            stdio: "inherit",
            env: {
                PATH: process.env.PATH,
                HOME: process.env.HOME,
                CI: "1",
            },
        }
    );
}

// Check the dedicated app on a trusted build without issuing a JWT or
// looking up any player. Never forward provider responses to build logs.
export async function checkWalletApp({ appId, appSecret }, request = fetch) {
    if (appId !== tempoConfig.tempoAppId || !appSecret)
        return "missing credentials";
    try {
        const basic = Buffer.from(appId + ":" + appSecret).toString("base64");
        const response = await request(
            "https://api.privy.io/v1/apps/" + appId,
            {
                redirect: "error",
                signal: AbortSignal.timeout(8000),
                headers: {
                    "privy-app-id": appId,
                    authorization: "Basic " + basic,
                },
            }
        );
        if (response.status === 401 || response.status === 403)
            return "app credentials rejected";
        if (!response.ok) return "settings unavailable";
        const settings = await response.json();
        if (settings.id !== appId) return "app ID mismatch";
        if (
            settings.embedded_wallet_config?.mode !==
            "user-controlled-server-wallets-only"
        )
            return "TEE unavailable";
        if (settings.custom_jwt_auth !== true) return "JWT setting unconfirmed";
        return "app credentials and TEE verified, JWT flag on, provider exchange untested";
    } catch {
        return "settings unavailable";
    }
}

// Publish exactly one OAuth callback, matching the origin compiled into
// the SDK. Never derive client metadata from an incoming request.
export async function prepareTempoClient(file, origin) {
    if (!origin) return;
    const client = await json(file);
    const id = origin + "/tempo-client.json";
    const callback = origin + "/";
    if (
        client.client_id === id &&
        client.redirect_uris.length === 1 &&
        client.redirect_uris[0] === callback
    )
        return;
    client.client_id = id;
    client.redirect_uris = [callback];
    await writeFile(file, JSON.stringify(client, null, 4) + "\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    // Match next.config.js. Only the preview may load the archived
    // postcard overlay or run the Sepolia preflight.
    const preview = !!tempoConfig.postcardOrigin(process.env);
    const dev = process.env.VERCEL_GIT_COMMIT_REF === "dev";
    const kit = join(dirname(config), "sepolia");
    const sepolia =
        preview &&
        process.env.VERCEL === "1" &&
        process.env.VERCEL_GIT_REPO_OWNER === "oncyberio" &&
        process.env.VERCEL_GIT_REPO_SLUG === "oncyber" &&
        (process.env.MOMENTS_NETWORK ??
            (await json(join(kit, "pilot.json"))).network) === "sepolia";
    if (preview && process.env.LUNA_SHARED_BUILD === "0")
        await prepare(join(frontend, "public/game-builds"), hostedFile);
    if (tempoConfig.tempoMainnetEnabled(process.env)) {
        const origin = tempoConfig.tempoOrigin(process.env);
        if (!origin) throw Error("Missing trusted Tempo origin");
        await prepareTempoClient(
            join(frontend, "public/tempo-client.json"),
            origin
        );
        install(join(dirname(config), "../mainnet/sdk"));
        if (tempoConfig.tempoEmbeddedEnabled(process.env)) {
            const app = tempoConfig.tempoPrivyApp(process.env);
            if (app)
                console.log("Game wallet check:", await checkWalletApp(app));
            else
                console.warn(
                    "Missing dedicated Privy app credentials. Game wallet payments remain disabled."
                );
            if (
                !process.env.PRIVY_GAME_JWT_PRIVATE_KEY?.trim() ||
                !(process.env.PRIVY_GAME_SESSION_KEY?.length >= 32)
            )
                console.warn(
                    "Game wallet sign-in is disabled. Configure PRIVY_GAME_JWT_PRIVATE_KEY, PRIVY_GAME_SESSION_KEY and Privy JWT auth. See docs/games/commerce.md#oncyber-single-sign-on."
                );
            // The Sepolia pilot installs this same kit below when enabled.
            if (!sepolia) install(kit);
        }
    }
    if (sepolia) {
        install(kit);
        console.log("Installed isolated Sepolia preview packages");
        const env = {};
        for (const name of [
            "VERCEL",
            "VERCEL_ENV",
            "VERCEL_GIT_REPO_OWNER",
            "VERCEL_GIT_REPO_SLUG",
            "VERCEL_GIT_COMMIT_REF",
            "VERCEL_GIT_PULL_REQUEST_ID",
            "VERCEL_BRANCH_URL",
            "GAME_TEMPO_MAINNET",
            "PRIVY_GAME_SIGNING_ORIGIN",
            "PRIVY_APP_ID",
            "PRIVY_APP_SECRET",
            "NEXT_PUBLIC_ETH_MAINNET_RPC",
            "PINATA_JWT_KEY",
            ...Object.keys(process.env).filter((key) =>
                key.startsWith("MOMENTS_")
            ),
        ])
            if (process.env[name] !== undefined) env[name] = process.env[name];
        try {
            execFileSync(process.execPath, [join(here, "check.cjs")], {
                env,
                stdio: "inherit",
            });
        } catch (error) {
            // Every change lands on dev. A test network that is down must
            // not stop its builds; the server checks again on each request.
            if (!dev) throw error;
            console.warn("Postcards could not be checked on this build.");
        }
    }
}
