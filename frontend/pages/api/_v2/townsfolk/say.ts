import { z } from "zod";
import { proc } from "@utils/rpc/server";
import { parkWorker, parkLine } from "@features/games/townsfolk/parkCast";
import {
    npcWorker,
    npcLine,
    type NpcDefinition,
} from "@features/games/townsfolk/npcCast";
import { PERSONAS, writtenLine } from "@features/cafeTerrace/townsfolk";
import {
    askTownsperson,
    recordLine,
    reserveLine,
} from "@utils/townsfolk/server";

/**
 * A townsperson's answer to the visitor. Falls back to the townsperson's
 * own lines when no model is set up, today's lines are used, or the model
 * does not answer, so the conversation never stops with an error.
 */
export const say = proc({
    auth: true,
    schema: z.object({
        cast: z.string().max(40),
        gameId: z
            .string()
            .regex(/^[a-z0-9][a-z0-9-]{2,40}$/)
            .optional(),
        revision: z
            .union([
                z.number().int().positive().safe(),
                z.string().regex(/^[0-9a-f]{32}$/),
            ])
            .optional(),
        activity: z.string().max(16).optional(),
        turns: z
            .array(
                z.object({
                    from: z.enum(["visitor", "townsperson"]),
                    text: z.string().max(500),
                })
            )
            .min(1)
            .max(20),
    }),
    async handler({ cast, turns: submitted, activity, gameId, revision }) {
        // Only the two validated dialogue fields enter the model context.
        const turns = submitted.map(({ from, text }) => ({ from, text }));
        const unavailable = { text: "", written: true };
        const creator = cast.startsWith("npc-");
        let npc: NpcDefinition | undefined;
        if (creator) {
            const last = turns[turns.length - 1];
            if (
                !this.userId ||
                !gameId ||
                revision === undefined ||
                !/^npc-[a-z][a-z0-9-]{0,23}$/.test(cast) ||
                last.from !== "visitor" ||
                !last.text.trim() ||
                !process.env.OPENROUTER_API_KEY
            )
                return unavailable;
            // Never accept a character description from the caller. A stale
            // tab or a paused game must fail closed before reserving a line.
            try {
                const { publishedNpcCast } = await import(
                    "@features/games/publish/publishedGamesServer"
                );
                const live = await publishedNpcCast(gameId, revision);
                npc = live?.find((def) => "npc-" + def.id === cast);
            } catch {
                return unavailable;
            }
            if (!npc) return unavailable;
        } else if (gameId !== undefined || revision !== undefined) {
            return unavailable;
        }
        const authored = npc && npcWorker([npc], cast);
        const attendant = parkWorker(cast);
        const persona =
            authored ??
            attendant ??
            (Object.hasOwn(PERSONAS, cast) ? PERSONAS[cast] : undefined);
        if (!persona) return { text: "", written: true };
        const written = () => ({
            text: authored
                ? npcLine(authored, turns)
                : attendant
                ? parkLine(attendant, turns, activity)
                : writtenLine(persona, turns.length),
            written: true,
        });
        if (!process.env.OPENROUTER_API_KEY) return written();
        if (!(await reserveLine(this.userId).catch(() => false)))
            return written();
        try {
            const { text, gesture, usage } = await askTownsperson(
                persona,
                turns,
                fetch,
                process.env,
                npc ? undefined : activity,
                npc
            );
            await recordLine(this.userId, usage, !!text);
            return text ? { text, gesture, written: false } : written();
        } catch (error) {
            console.warn("[townsfolk]", (error as Error).message);
            return written();
        }
    },
});
