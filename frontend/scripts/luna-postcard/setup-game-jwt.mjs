// One-time operator command. Never run during a build or in the game client.
import { spawnSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { fileURLToPath } from "node:url";

const name = "PRIVY_GAME_JWT_PRIVATE_KEY";
const branch = "dev-commerce";
const usage = `node frontend/scripts/luna-postcard/setup-game-jwt.mjs --install [--global-config DIR]

Requires a signed-in Vercel CLI. Installs a new sensitive ES256 key only
on oncyber/oncyber Preview → dev-commerce. Existing keys are never replaced.
Save the public key printed on success for Privy's JWT integration.`;

export function setupGameJwt(args, spawn = spawnSync) {
    if (!args.length || (args.length === 1 && args[0] === "--help"))
        return usage;
    const withConfig =
        args.length === 3 &&
        args[1] === "--global-config" &&
        args[2] &&
        !args[2].startsWith("-");
    if (args[0] !== "--install" || (args.length !== 1 && !withConfig))
        throw Error(usage);

    const flags = ["--scope", "oncyber", "--non-interactive", ...args.slice(1)];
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
        listing.pagination?.next != null ||
        listing.envs.some(
            (item) =>
                typeof item?.key !== "string" ||
                !item.key ||
                (item.gitBranch != null && typeof item.gitBranch !== "string")
        )
    )
        throw Error(
            "Couldn’t verify the Vercel project variables. Check CLI login and team access. No key was installed."
        );
    if (
        listing.envs.some(
            (item) =>
                item.key === name &&
                (!item.gitBranch || item.gitBranch === branch)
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
        "preview",
        "--git-branch",
        branch,
        "--sensitive",
        "--yes",
    ];
    const { publicKey, privateKey } = generateKeyPairSync("ec", {
        namedCurve: "prime256v1",
        publicKeyEncoding: { type: "spki", format: "pem" },
    });
    const input = Buffer.from(
        privateKey.export({ type: "pkcs8", format: "pem" })
    );
    try {
        if (!vercel(add, input))
            throw Error(
                "Couldn’t confirm installation. Check Vercel Preview → dev-commerce before retrying."
            );
    } finally {
        input.fill(0);
    }

    return `${publicKey}
Save this public key. In the same Privy app, enable client-side JWT authentication
with ES256 and the sub claim. Confirm TEE execution under Wallets → Advanced.
Keep wallet creation on login off. Redeploy dev-commerce after configuration.`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    try {
        console.log(setupGameJwt(process.argv.slice(2)));
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
