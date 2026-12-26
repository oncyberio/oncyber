// Supply the disposable, patched Luna Luna directory, never a release path.
// Uses the game's pinned Direct harness, plus the edited runtime and host.
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { readFile, cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const repo = fileURLToPath(new URL("../../../../", import.meta.url));
const game = resolve(process.argv[2], "oncyber");
const requireGame = createRequire(join(game, "package.json"));
const hostSource = join(
    repo,
    "frontend/features/games/commerce/moments/bridge.ts"
);
assert.match(
    await readFile(join(game, "src/game.js"), "utf8"),
    /connectMoments/
);
process.chdir(game);
const out = join(game, "dist-moments");
if (process.argv.includes("--build")) {
    const { build } = await import(pathToFileURL(requireGame.resolve("vite")));
    await build({
        root: game,
        logLevel: "error",
        build: { outDir: out, sourcemap: false, reportCompressedSize: false },
    });
    console.log("Built " + out);
    process.exit(0);
}
const esbuild = requireGame("esbuild");
const shared = {
    bundle: true,
    write: false,
    minify: true,
    platform: "browser",
    jsx: "automatic",
    tsconfig: join(repo, "frontend/tsconfig.json"),
    define: {
        "process.env.NEXT_PUBLIC_LICENSED_FONTS": '""',
        "process.env.NODE_ENV": '"production"',
    },
};
const bundle = await esbuild.build({
    ...shared,
    stdin: {
        resolveDir: repo,
        contents: `
            import { mountMomentPreview } from ${JSON.stringify(hostSource)};
            const frame = document.getElementById("game");
            let close;
            window.addEventListener("message", e => {
                if (e.source !== frame.contentWindow || e.origin !== "null" ||
                    e.data?.type !== "oncyber:game:ready") return;
                close?.();
                close = mountMomentPreview({
                    frame, cover: "/game-builds/luna-luna-1987/gate.webp", busy: () => false,
                    pause() {
                        const set = kind => frame.contentWindow.postMessage({
                            type: "oncyber:game:" + kind, reason: "menu"
                        }, "*");
                        set("pause");
                        return () => set("resume");
                    },
                });
            });
        `,
    },
});
const panels = await esbuild.build({
    ...shared,
    entryPoints: [fileURLToPath(new URL("./panels.tsx", import.meta.url))],
    metafile: true,
    // WalletOverview can normally fetch an account preview. Keep the offline
    // fixture independent of both the real account and its lazy RPC adapter.
    define: { ...shared.define, "process.env": "{}" },
    plugins: [
        {
            name: "offline-wallet",
            setup(build) {
                build.onResolve({ filter: /^\.\/accountWallet$/ }, () => ({
                    path: "accountWallet",
                    namespace: "simulation",
                }));
                build.onLoad({ filter: /.*/, namespace: "simulation" }, () => ({
                    contents: "export const useAccountWallet = () => null;",
                }));
            },
        },
    ],
});
esbuild.stop();
assert(
    !Object.keys(panels.metafile.inputs).some((name) =>
        /commerce\/tempo\.ts|ethers|privy-io/.test(name)
    )
);
if (process.argv.includes("--check-panels")) {
    console.log(
        "Built offline panels",
        panels.outputFiles[0].contents.length,
        "bytes"
    );
    process.exit(0);
}
const files = new Map();
for (const file of [
    "fonts/SpaceGrotesk/SpaceGrotesk-Regular.woff2",
    "fonts/SpaceGrotesk/SpaceGrotesk-Medium.woff2",
    "fonts/SpaceMono/SpaceMono-Regular.woff2",
    "icons/generated-v2/reload.png",
    "game-media/lemonade.webp",
    "brand/oncyber-original.svg",
    "brand/oncyber-wordmark-white.png",
])
    files.set("/" + file, await readFile(join(repo, "frontend/public", file)));
const fonts = `<style>
@font-face{font-family:SpaceGrotesk;src:url(/fonts/SpaceGrotesk/SpaceGrotesk-Regular.woff2);font-weight:400;font-display:swap}
@font-face{font-family:SpaceGrotesk;src:url(/fonts/SpaceGrotesk/SpaceGrotesk-Medium.woff2);font-weight:500;font-display:swap}
@font-face{font-family:"Oncyber Mono";src:url(/fonts/SpaceMono/SpaceMono-Regular.woff2);font-display:swap}
</style>`;
const demo = `<!doctype html><meta charset="utf-8"><title>Oncyber · Local UI preview</title>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="icon" href="data:,">
${fonts}<style>body{margin:0;background:#161616 url(/game-builds/luna-luna-1987/gate.webp) center/cover fixed;
font:14px SpaceGrotesk, sans-serif;color:white}nav{position:fixed;right:16px;bottom:16px;left:auto;
background:#191919;padding:16px;border-radius:18px;max-width:calc(100vw - 64px)}
nav a{display:inline-block;color:inherit;padding:8px}nav p{margin:0 8px 4px;color:#c2c2bd}</style>
<nav><p id="demo-status">Local preview · sample data only</p>
<a href="/collect">Collect</a> <a href="/checkout">Checkout</a>
<a href="/wallet">Wallet</a> <a href="/allowance">Allowance</a> <a href="/">Play</a></nav>
<div id="panel"></div><script src="/panels.js"></script>`;
const sdk = await mkdtemp(join(tmpdir(), "oncyber-moments-"));
let server;
try {
    await cp(join(game, "node_modules/oncyber/sdk"), sdk, { recursive: true });
    await symlink(
        join(game, "../node_modules"),
        join(sdk, "node_modules"),
        "dir"
    );
    const { serve } = await import(
        pathToFileURL(join(sdk, "scripts/games/avatar-check.mjs"))
    );
    const id = "luna-luna-1987";
    server = await serve(id, out);
    const port = process.argv
        .find((arg) => arg.startsWith("--port="))
        ?.split("=")[1];
    if (port) {
        await new Promise((resolve) => server.close(resolve));
        await new Promise((resolve) =>
            server.listen(Number(port), "127.0.0.1", resolve)
        );
    }
    const origin = "http://127.0.0.1:" + server.address().port + "/";
    const page = (await (await fetch(origin)).text())
        .replace(/index\.html\?check=avatars[^"]*/, "index.html")
        .replace('id="game" sandbox', 'id="game" credentialless sandbox')
        .replace(
            "<title>avatar check</title>",
            '<title>Luna Luna · Moments · Local</title><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,">'
        )
        .replace(
            'if (!contract()) post("party", { party });',
            'post("enter",{arrival:{from:"direct",view:null},trip:null});'
        )
        .replace(
            'if (kind === "ready") state.ready = true;',
            'if (kind === "ready") {state.ready = true;post("entered");}'
        )
        .replace('name: "Check"', 'name: "Guest"')
        .replace(
            'location.origin + "/__check/avatar.vrm"',
            'location.origin + "/game-builds/luna-luna-1987/helpers/summer.vrm"'
        )
        .replace("<style>", fonts + "<style>")
        .replace("<script>", '<script src="/moments.js"></script><script>');
    assert(
        page.includes('post("entered")') &&
            page.includes('post("enter"') &&
            page.includes("moments.js")
    );
    const [original] = server.listeners("request");
    server.off("request", original);
    server.on("request", (req, res) => {
        if (req.headers.host !== new URL(origin).host || req.method !== "GET") {
            res.writeHead(403).end();
        } else if (files.has(req.url)) {
            res.writeHead(200, {
                "content-type": req.url.endsWith(".woff2")
                    ? "font/woff2"
                    : req.url.endsWith(".png")
                    ? "image/png"
                    : req.url.endsWith(".svg")
                    ? "image/svg+xml"
                    : "image/webp",
            });
            res.end(files.get(req.url));
        } else if (
            [
                "/collect",
                "/checkout",
                "/wallet",
                "/allowance",
                "/panels.js",
            ].includes(req.url)
        ) {
            res.writeHead(200, {
                "content-type":
                    req.url === "/panels.js"
                        ? "text/javascript"
                        : "text/html; charset=utf-8",
                "content-security-policy":
                    "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'none'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
                "cache-control": "no-store",
            });
            res.end(
                req.url === "/panels.js" ? panels.outputFiles[0].contents : demo
            );
        } else if (req.url === "/" || req.url === "/moments.js") {
            res.writeHead(200, {
                "content-type":
                    req.url === "/"
                        ? "text/html; charset=utf-8"
                        : "text/javascript",
                "content-security-policy":
                    "frame-ancestors 'none'; frame-src 'self'; object-src 'none'; base-uri 'none'",
                "cache-control": "no-store",
            });
            res.end(req.url === "/" ? page : bundle.outputFiles[0].contents);
        } else {
            try {
                original.call(server, req, res);
            } catch {
                res.writeHead(400).end();
            }
        }
    });
    console.log("Luna Luna · Moment preview " + origin);
    await new Promise((done) => {
        process.once("SIGTERM", done);
        process.once("SIGINT", done);
    });
} finally {
    server?.close();
    await rm(sdk, { recursive: true, force: true });
}
