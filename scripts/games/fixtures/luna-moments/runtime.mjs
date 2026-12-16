import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

// The park pins a pre-Moments CLI. Carry just the SDK sources needed by
// this entry so a normal Vite build of the prepared copy works on its own.
export async function includeRuntime(game) {
    const folder = join(game, "moment-runtime");
    const config = join(game, "vite.config.js");
    const source = await readFile(config, "utf8");
    const marker = "resolve: { dedupe:";
    if (!source.includes(marker)) throw Error("Review the park's Vite aliases");
    await mkdir(folder);
    await copyFile(
        new URL("./profile-light.js", import.meta.url),
        join(folder, "profile-light.js")
    );
    for (const name of [
        "contract",
        "roster",
        "commerce",
        "storefront",
        "moments",
        "momentPrint",
        "pageOrigin",
    ]) {
        await copyFile(
            new URL(
                "../../../../games/runtime/src/" + name + ".ts",
                import.meta.url
            ),
            join(folder, name + ".ts")
        );
    }
    await copyFile(
        new URL(
            "../../../../frontend/features/games/commerce/lemonade.json",
            import.meta.url
        ),
        join(folder, "lemonade.json")
    );
    await writeFile(
        config,
        source.replace(
            marker,
            "resolve: { alias: { '@oncyber/game-runtime/commerce': fileURLToPath(new URL('./moment-runtime/commerce.ts', import.meta.url)), '@oncyber/game-runtime/moments': fileURLToPath(new URL('./moment-runtime/moments.ts', import.meta.url)) }, dedupe:"
        )
    );
}
