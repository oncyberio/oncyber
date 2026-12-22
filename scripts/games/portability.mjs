// A quick source review, shared by the CLI and the web contract check.
// Never execute the game or follow an arbitrary path from its manifest.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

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
    const warnings = [];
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
            warnings.push({
                code: "GAME_PORTABILITY",
                message: `${file}:${line} uses ${match[1]}. ${advice}`,
            });
        }
    }
    return { checked, warnings, foundEntry: Boolean(entry) };
}
