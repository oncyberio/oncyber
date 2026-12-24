// One-time operator command. Never run during a build or in the game client.
import { spawnSync } from "node:child_process";
import { createPrivateKey, randomBytes, X509Certificate } from "node:crypto";
import { fileURLToPath } from "node:url";

const usage = `node frontend/scripts/luna-postcard/setup-game-jwt.mjs --install [--dev | --production] [--global-config DIR]
node frontend/scripts/luna-postcard/setup-game-jwt.mjs --install-session-key [--dev | --production] [--global-config DIR]

Requires a signed-in Vercel CLI. Both commands target only oncyber/oncyber
Preview → dev-commerce by default, or Preview → dev with --dev. Use
--production to stage independent Production keys before cutover. Existing keys are never replaced.
--install requires OpenSSL 3. Save the X.509 certificate for Privy's JWT integration.
--install-session-key adds an independent secret for host-only login cookies.`;

function newKey(session) {
    if (session) {
        const bytes = randomBytes(32);
        try {
            return { input: Buffer.from(bytes.toString("hex")) };
        } finally {
            bytes.fill(0);
        }
    }
    // Privy's certificate field requires X.509. Keep the combined output
    // in a private pipe and serialize the public certificate separately.
    const pair = spawnSync(
        "openssl",
        [
            "req",
            "-newkey",
            "ec",
            "-pkeyopt",
            "ec_paramgen_curve:prime256v1",
            "-nodes",
            "-keyout",
            "-",
            "-x509",
            "-out",
            "-",
            "-sha256",
            "-days",
            "365",
            "-subj",
            "/CN=Oncyber Game JWT",
            "-addext",
            "basicConstraints=critical,CA:FALSE",
            "-addext",
            "keyUsage=critical,digitalSignature",
        ],
        { shell: false, stdio: ["ignore", "pipe", "ignore"], timeout: 15000 }
    );
    try {
        if (!pair.error && pair.status === 0) {
            const key = createPrivateKey(pair.stdout);
            const cert = new X509Certificate(pair.stdout);
            if (
                !cert.ca &&
                cert.checkPrivateKey(key) &&
                cert.verify(cert.publicKey) &&
                key.asymmetricKeyDetails?.namedCurve === "prime256v1"
            )
                return {
                    certificate: cert.toString(),
                    input: Buffer.from(
                        key.export({ type: "pkcs8", format: "pem" })
                    ),
                };
        }
    } catch {
        // Never include the subprocess output or key in the error.
    } finally {
        pair.stdout?.fill(0);
    }
    throw Error(
        "Couldn’t create the JWT certificate. Check OpenSSL 3. No key was installed."
    );
}

function validVariable(item) {
    return (
        typeof item?.key === "string" &&
        !!item.key.trim() &&
        Array.isArray(item.target) &&
        item.target.length > 0 &&
        item.target.every((target) =>
            ["preview", "production", "development"].includes(target)
        ) &&
        (item.gitBranch == null ||
            (typeof item.gitBranch === "string" &&
                !!item.gitBranch.trim() &&
                item.target.length === 1 &&
                item.target[0] === "preview"))
    );
}

export function setupGameJwt(args, spawn = spawnSync) {
    if (!args.length || (args.length === 1 && args[0] === "--help"))
        return usage;
    const session = args[0] === "--install-session-key";
    const name = session
        ? "PRIVY_GAME_SESSION_KEY"
        : "PRIVY_GAME_JWT_PRIVATE_KEY";
    const production = args[1] === "--production";
    const dev = args[1] === "--dev";
    const branch = dev ? "dev" : "dev-commerce";
    const config = args.slice(production || dev ? 2 : 1);
    if (
        (!session && args[0] !== "--install") ||
        (config.length &&
            (config.length !== 2 ||
                config[0] !== "--global-config" ||
                !config[1]?.trim() ||
                config[1].startsWith("-")))
    )
        throw Error(usage);

    const flags = ["--scope", "oncyber", "--non-interactive", ...config];
    function vercel(command, input) {
        try {
            const result = spawn("vercel", [...command, ...flags], {
                shell: false,
                input,
                stdio: ["pipe", input ? "ignore" : "pipe", "ignore"],
                timeout: 30000,
            });
            if (!result.error && result.status === 0)
                return input ? true : JSON.parse(result.stdout);
        } catch {
            // Neither subprocess errors nor malformed responses are safe to print.
        }
    }

    // The CLI's env list --json can return readable values. Use the
    // metadata API with decryption disabled and inspect only the keys.
    const listing = vercel([
        "api",
        "/v10/projects/oncyber/env",
        "--query",
        "decrypt=false",
        "--raw",
    ]);
    if (
        !Array.isArray(listing?.envs) ||
        (listing.pagination != null &&
            (typeof listing.pagination !== "object" ||
                Array.isArray(listing.pagination))) ||
        listing.pagination?.next != null ||
        !listing.envs.every(validVariable)
    )
        throw Error(
            "Couldn’t verify the Vercel project variables. Check CLI login and team access. No key was installed."
        );
    if (
        listing.envs.some(
            (item) =>
                item.key === name &&
                (!item.gitBranch || (!production && item.gitBranch === branch))
        )
    )
        throw Error(
            `${name} already exists on the project or this branch. Keep the current key and check its scope.`
        );

    const add = [
        "env",
        "add",
        name,
        "--project",
        "oncyber",
        "--environment",
        ...(production ? ["production"] : ["preview", "--git-branch", branch]),
        "--sensitive",
        "--yes",
    ];
    const { input, certificate } = newKey(session);
    const scope = production ? "Production" : `Preview → ${branch}`;
    try {
        if (!vercel(add, input))
            throw Error(
                `Couldn’t confirm installation. Check Vercel ${scope} before retrying.`
            );
    } finally {
        input.fill(0);
    }

    if (session)
        return `Installed ${name} on Vercel ${scope}. After deployment, sign in to Oncyber on the trusted origin to establish the wallet session.`;
    if (production)
        return `${certificate}
Save this certificate. Production is staged. At cutover, retire preview signing
and replace the preview certificate in the same Privy app with this one.
Keep client-side ES256 and the stable sub claim for existing wallets.
Set PRIVY_GAME_SIGNING_ORIGIN to https://www.oncyber.com at cutover and
redeploy. Only the production origin should issue wallet sessions.`;

    return `${certificate}
Save this certificate. In Privy, select Public verification certificate and enable client-side JWT authentication
with ES256 and the sub claim. Confirm TEE execution under Wallets → Advanced.
Keep wallet creation on login off. Redeploy ${branch} after configuration.`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    try {
        console.log(setupGameJwt(process.argv.slice(2)));
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
