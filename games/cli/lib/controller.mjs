// `oncyber controller`: a controller layout for a game that has none, or
// only part of one. The templates are the SDK's
// (games/runtime/src/controlTemplates.ts, docs/games/controls-sheet.md).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { sdk } from "./paths.mjs";
import "./register.mjs";

const templates = () =>
    import(pathToFileURL(sdk("games/runtime/src/controlTemplates.ts")).href);

/** The suggestion for a game.json, and the manifest with it applied. */
export async function planController(manifest, kindFlag) {
    const { CONTROL_TEMPLATES, guessKind, suggestControls } = await templates();
    if (kindFlag !== undefined && !Object.hasOwn(CONTROL_TEMPLATES, kindFlag))
        throw new Error(
            `"${kindFlag}" is not a kind of game here. Use one of: ${Object.keys(
                CONTROL_TEMPLATES
            ).join(", ")}`
        );
    const listing = manifest.listing ?? {};
    const kind =
        kindFlag ??
        guessKind({
            name: manifest.name,
            title: listing.tagline,
            description: listing.description,
            tags: listing.tags,
        });
    const input = manifest.runtime?.input ?? {};
    const suggestions = suggestControls(input, kind);
    const next = structuredClone(manifest);
    for (const { action, gamepad, haptic, hold } of suggestions) {
        if (!gamepad.length) continue;
        const binding = next.runtime.input[action];
        binding.gamepad = gamepad.length === 1 ? gamepad[0] : gamepad;
        if (haptic) binding.haptic ??= haptic;
        if (hold) binding.hold ??= hold;
    }
    const devices = Array.isArray(next.devices) ? next.devices : ["desktop"];
    if (Object.keys(input).length && !devices.includes("gamepad"))
        next.devices = [...devices, "gamepad"];
    return {
        kind,
        label: CONTROL_TEMPLATES[kind ?? "explore"].label,
        suggestions,
        next,
        changed: JSON.stringify(next) !== JSON.stringify(manifest),
    };
}

export async function controllerCommand(project, flags, log = console.log) {
    const { dir, manifest } = project;
    if (!Object.keys(manifest.runtime?.input ?? {}).length)
        throw new Error(
            "game.json declares no actions in runtime.input, so there is nothing to put on a controller. See `npx oncyber docs devices`"
        );
    const plan = await planController(manifest, flags.kind);
    if (!plan.changed) {
        log("Every action already has a controller button. Nothing to add.");
        return 0;
    }
    log(
        plan.kind
            ? `Kind of game: ${plan.label}${
                  flags.kind ? "" : " (guessed; --kind changes it)"
              }`
            : "Kind of game: not clear from game.json, so this is the walking layout. Ask the developer and pass --kind."
    );
    const unsure = plan.suggestions.filter((one) => !one.sure);
    for (const {
        action,
        gamepad,
        does,
        haptic,
        hold,
        sure,
    } of plan.suggestions)
        log(
            `  ${action.padEnd(16)} ${(
                gamepad.join(", ") || "no button left"
            ).padEnd(30)} ${sure ? does : "ASK"}${
                haptic ? ` (rumble: ${haptic})` : ""
            }${hold ? " (hold for a second)" : ""}`
        );
    if (unsure.length)
        log(
            `Ask the game's developer which button they want for: ${unsure
                .map((one) => one.action)
                .join(", ")}. The buttons shown for those are only free ones.`
        );
    if (!flags.write) {
        log(
            "Nothing was changed. Confirm the layout with the developer, then run `npx oncyber controller --write`."
        );
        return 0;
    }
    const path = join(dir, "game.json");
    const indent =
        /^([ \t]+)"/m.exec(readFileSync(path, "utf8"))?.[1] ?? "    ";
    writeFileSync(path, JSON.stringify(plan.next, null, indent) + "\n");
    log(
        "Written to game.json. Run `npx oncyber check`: it plays the game with a controller too."
    );
    return 0;
}
