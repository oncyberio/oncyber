// A game that seats strangers says so, a stage of `pnpm games:check`
// (docs/games/matchmaking.md, "Say so in game.json"). The site offers "Find
// match" only for a game that declares `party.matchmaking`: one that uses
// the matchmaker and forgets the line is opened like a solo game, and its
// tables stay empty. Advice, never a failure: game.json files from before
// the field stay valid.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** A word only the runtime's matchmaker puts in a build (matchmaking.ts). */
const MATCHMAKER = /["'`]table-limit["'`]/;

function usesMatchmaker(dir) {
    return readdirSync(dir, { withFileTypes: true }).some((entry) => {
        const path = join(dir, entry.name);
        return entry.isDirectory()
            ? usesMatchmaker(path)
            : /\.m?js$/.test(entry.name) &&
                  MATCHMAKER.test(readFileSync(path, "utf8"));
    });
}

/** Warnings for a build in `out`; `false` in game.json is an answer too. */
export function matchmakingWarnings(out, manifest = {}) {
    if (typeof manifest.party?.matchmaking === "boolean") return [];
    if (!usesMatchmaker(out)) return [];
    return [
        {
            code: "MATCHMAKING_UNDECLARED",
            message:
                'the game seats players with createMatchmaker, but game.json does not say so: add "matchmaking": true to party and the site offers "Find match" to someone on their own, or false if matches are only between friends (docs/games/matchmaking.md)',
        },
    ];
}
