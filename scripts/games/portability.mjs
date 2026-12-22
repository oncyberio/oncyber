// The static contract scan never executes the game. Only the local
// gameplay check loads the author's test and its rule dependencies.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function sourceFiles(dir) {
    if (!existsSync(dir)) return [];
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory())
            return entry.name === "node_modules" ? [] : sourceFiles(path);
        return entry.isFile() &&
            /\.(js|ts|mjs)$/.test(entry.name) &&
            !/\.test\./.test(entry.name)
            ? [path]
            : [];
    });
}

const checks = [
    [
        /(?<![\w$.])(?:globalThis\.)?(document|window|navigator)\s*\??\./,
        "Use context.graphics for size and keep browser UI and device access in ui.js or host.js.",
    ],
    [
        /(?<![\w$.])(?:globalThis\.)?(localStorage|sessionStorage|indexedDB)\s*\??\./,
        "Use the host's saved data service.",
    ],
    [
        /(?<![\w$.])(?:globalThis\.)?(fetch|WebSocket|XMLHttpRequest|EventSource)\s*\(/,
        "Use context.services or the host's party link.",
    ],
    [
        /(?<![\w$.])(?:globalThis\.)?(requestAnimationFrame|cancelAnimationFrame)\s*\(/,
        "Use update(seconds) for gameplay and let the host schedule rendering.",
    ],
    [
        /\bnew\s+(?:window\.)?(AudioContext|Audio|webkitAudioContext)\s*\(/,
        "Use context.audio and keep sound creation in sound.js.",
    ],
    [
        /(?:\bnew\s+(?:\w+\.)?|\.)(WebGLRenderer|WebGPURenderer|getContext)\s*\(/,
        "Create the renderer in renderer.js using context.graphics.",
    ],
];

export function portability(
    source,
    manifest,
    files = sourceFiles(join(source, "src"))
) {
    const game = manifest?.runtime?.entries?.game ?? "src/game.js";
    const entry =
        typeof game === "string" &&
        files.find((path) => resolve(path) === resolve(source, game));
    const findings = [];
    const checked = [];
    for (const path of files) {
        const file = relative(source, path).replaceAll("\\", "/");
        if (
            path !== entry &&
            !/^src\/(?:(?:round|match|rules)\.(?:js|mjs|ts)$|logic\/)/.test(
                file
            )
        )
            continue;
        checked.push(file);
        // Ignore prose and quoted examples, preserving line numbers. Only
        // the first use per family is useful on a large existing game.
        const code = readFileSync(path, "utf8").replace(
            /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60(?:\\.|[^\x60\\])*\x60/g,
            (text) => text.replace(/[^\n]/g, " ")
        );
        for (const [pattern, advice] of checks) {
            const match = code.match(pattern);
            if (!match) continue;
            const line = code.slice(0, match.index).split("\n").length;
            findings.push({
                code: "GAME_PORTABILITY",
                message: `${file}:${line} uses ${match[1]}. ${advice}`,
            });
        }
    }
    return { checked, findings, entry: entry && relative(source, entry) };
}

/** Run locally with a fresh module graph on restore. Bound hangs in game
 * code, including an infinite loop during an import or a step. */
export function checkGameplay(
    source,
    manifest,
    scan = portability(source, manifest)
) {
    const fail = (message) => ({
        status: "failed",
        findings: [{ code: "GAMEPLAY_FAILED", message }],
    });
    if (scan.findings.length)
        return { status: "failed", findings: scan.findings };
    if (!scan.entry)
        return fail(
            "Set runtime.entries.game in game.json to a .js, .mjs or .ts file in src/."
        );
    if (!existsSync(join(source, "test/gameplay.mjs")))
        return fail(
            "Add test/gameplay.mjs to exercise a rule used by the game. See `npx oncyber docs contract`."
        );
    const result = spawnSync(
        process.execPath,
        [
            "--experimental-vm-modules",
            "--no-warnings",
            fileURLToPath(new URL("./gameplay-run.mjs", import.meta.url)),
        ],
        {
            cwd: source,
            encoding: "utf8",
            timeout: 10000,
            killSignal: "SIGKILL",
            input: JSON.stringify({
                entry: scan.entry,
                actions: Object.keys(manifest?.runtime?.input ?? {}),
            }),
        }
    );
    if (result.error?.code === "ETIMEDOUT")
        return fail(
            "test/gameplay.mjs took more than 10 seconds. Step one rule synchronously."
        );
    if (result.status !== 0 || result.stdout !== "passed")
        return fail(
            `test/gameplay.mjs — ${
                result.error?.message ||
                result.stderr?.trim().slice(0, 700) ||
                "the rules test did not finish"
            }`
        );
    return { status: "passed", findings: [] };
}
