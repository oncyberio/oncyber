// A local, ephemeral test room. The host and sandboxed games run in the
// browser. Only this Node process has access to the in-memory ledger.
import { existsSync, readFileSync } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { stripTypeScriptTypes } from "node:module";
import { extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { sdk } from "../paths.mjs";
import { readProject } from "../project.mjs";
import "../register.mjs";

const sample = {
    lemonade: { name: "Cold lemonade", cents: 2, giftable: true },
    ticket: { name: "Season pass", cents: 25, persistent: true },
    poster: { name: "Park poster", cents: 5, collectible: true },
    fireworks: { name: "Fireworks", cents: 5, goalCents: 20 },
};

async function room(players, products) {
    const { transact } = await import(
        pathToFileURL(sdk("frontend/features/games/commerce/social/ledger.ts"))
            .href
    );
    const records = new Map();
    let offset = 0;
    const goal = Object.keys(products).find((key) => products[key].goalCents);
    async function run(account, input, peer) {
        const writes = new Map();
        const io = {
            get: async (key) => structuredClone(records.get(key)),
            set: (key, value) => writes.set(key, structuredClone(value)),
        };
        const ctx = {
            account,
            game: "local",
            release: "preview",
            now: Date.now() + offset,
            creator: "publisher",
            products,
            ...(goal && {
                goal: { id: goal, target: products[goal].goalCents },
            }),
            peer,
            confirmed: !input.automatic,
        };
        const result = await transact(io, ctx, input);
        for (const [key, value] of writes) records.set(key, value);
        return result;
    }
    for (const player of players) {
        await run(player, { action: "fund", id: crypto.randomUUID() });
        await run(player, {
            action: "receiving",
            id: crypto.randomUUID(),
            enabled: true,
        });
    }
    // Serialize complete operations, including snapshots. Failed orders
    // discard their writes and do not poison later attempts.
    let tail = Promise.resolve();
    return function submit({ player, input, peer, advance }) {
        const result = tail.then(async () => {
            if (advance === true && input === undefined) offset += 15 * 60_000;
            if (input !== undefined) {
                if (
                    !players.includes(player) ||
                    (peer !== undefined && !players.includes(peer))
                )
                    throw Error("Unknown player");
                await run(player, input, peer);
            }
            const states = {};
            for (const id of players)
                states[id] = await run(id, { action: "state" });
            const creator = await run("publisher", { action: "state" });
            return { states, payout: creator.balance };
        });
        tail = result.catch(() => {});
        return result;
    };
}

const mime = new Map(
    Object.entries({
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".ts": "text/javascript",
        ".html": "text/html",
        ".css": "text/css",
        ".json": "application/json",
        ".wasm": "application/wasm",
        ".webp": "image/webp",
        ".png": "image/png",
        ".svg": "image/svg+xml",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".mp3": "audio/mpeg",
        ".ogg": "audio/ogg",
        ".wav": "audio/wav",
        ".webm": "video/webm",
        ".woff2": "font/woff2",
        ".glb": "model/gltf-binary",
        ".gltf": "model/gltf+json",
    })
);

export async function serveCommerce(cwd, { players = "2", game = false } = {}) {
    if (!/^[1-8]$/.test(players)) throw Error("--players must be 1 to 8");
    const project =
        game || existsSync(join(cwd, "game.json")) ? readProject(cwd) : null;
    const declaration = project?.manifest.commerce;
    if (game && (!declaration || !existsSync(join(project.out, "index.html"))))
        throw Error(
            "--game needs game.json with commerce and dist/index.html. Run npx oncyber build first."
        );
    const { parseStorefront } = await import(
        pathToFileURL(sdk("games/runtime/src/storefront.ts")).href
    );
    const { shop, problem } = parseStorefront(
        declaration === undefined ? { products: sample } : declaration,
        // The local simulator can still play a previously released game.
        { allowLegacyImages: true }
    );
    if (problem) throw Error(problem.message);
    const ids = Array.from(
        { length: Number(players) },
        (_, i) => "visit-" + (i + 1)
    );
    const submit = await room(ids, shop.products);
    const files = new Map();
    for (const file of [
        "index.html",
        "sample.html",
        "host.mjs",
        "sample.mjs",
        "style.css",
    ])
        files.set("/" + file, readFileSync(new URL(file, import.meta.url)));
    for (const file of [
        "commerce.ts",
        "pageOrigin.ts",
        "storefront.ts",
        "contract.ts",
        "roster.ts",
    ])
        files.set(
            "/" + file,
            stripTypeScriptTypes(
                readFileSync(sdk("games/runtime/src", file), "utf8")
            )
        );
    files.set(
        "/room.json",
        JSON.stringify({ players: ids, products: shop.products, game })
    );
    const root = game ? resolve(project.out) + sep : null;
    // Sandboxed games have the opaque origin "null", which isn't unique to
    // this browser tab. Never serve a build at a predictable loopback path.
    const mount = "/" + crypto.randomUUID() + "/";
    let host;
    const server = createServer(async (req, res) => {
        const fail = (status = 404) => {
            res.writeHead(status);
            res.end();
        };
        try {
            if (req.headers.host !== host) return fail(403);
            const origin = "http://" + host;
            const target = new URL(req.url, origin);
            if (target.origin !== origin || !target.pathname.startsWith(mount))
                return fail();
            const pathname = target.pathname.slice(mount.length - 1);
            res.setHeader("Referrer-Policy", "no-referrer");
            res.setHeader("Cache-Control", "no-store");
            res.setHeader("X-Content-Type-Options", "nosniff");
            if (pathname === "/ledger") {
                if (req.method !== "POST") return fail(405);
                if (
                    req.headers.origin !== origin ||
                    req.headers["content-type"] !== "application/json"
                )
                    return fail(403);
                let body = "";
                for await (const chunk of req) {
                    body += chunk;
                    if (body.length > 4096) return fail(413);
                }
                res.setHeader("Content-Type", "application/json");
                try {
                    res.end(JSON.stringify(await submit(JSON.parse(body))));
                } catch (error) {
                    res.end(JSON.stringify({ error: error.code ?? "invalid" }));
                }
                return;
            }
            if (req.method !== "GET") return fail(405);
            const path = pathname === "/" ? "/index.html" : pathname;
            const built = game && path.startsWith("/game/");
            const frame = built || path === "/sample.html";
            // Static assets may be loaded from sandboxed frames. No local
            // storage, credentials, external calls or off-site embedding.
            res.setHeader(
                "Content-Security-Policy",
                [
                    "default-src 'self' data: blob:",
                    "connect-src 'self'",
                    "frame-src 'self'",
                    "style-src 'self' 'unsafe-inline'",
                    "script-src 'self' 'wasm-unsafe-eval'",
                    "object-src 'none'",
                    "form-action 'none'",
                    "base-uri 'none'",
                    frame ? "frame-ancestors 'self'" : "frame-ancestors 'none'",
                    ...(frame
                        ? ["sandbox allow-scripts allow-pointer-lock"]
                        : []),
                ].join("; ")
            );
            let data = files.get(path);
            if (built) {
                const name = decodeURIComponent(path.slice(6));
                if (name.split(/[\\/]/).some((p) => !p || p.startsWith(".")))
                    return fail();
                const target = await realpath(resolve(root, name));
                if (!target.startsWith(root) || !(await stat(target)).isFile())
                    return fail();
                data = await readFile(target);
            }
            if (!data) return fail();
            res.setHeader("Access-Control-Allow-Origin", "null");
            res.setHeader(
                "Content-Type",
                mime.get(extname(path)) ?? "application/octet-stream"
            );
            res.end(data);
        } catch {
            if (!res.headersSent) fail();
            else res.destroy();
        }
    });
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });
    host = "127.0.0.1:" + server.address().port;
    return { server, url: "http://" + host + mount };
}
