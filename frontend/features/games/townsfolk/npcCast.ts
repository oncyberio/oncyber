import type { Worker } from "./address";
import type { ParkTurn } from "./parkCast";
import { npcProblem } from "./npcRules";

export const PARK = "luna-luna-1987";

export type NpcDefinition = {
    id: string;
    name: string;
    role?: string;
    personality: string;
    knowledge: string;
    avatar?: string;
    voice?: boolean;
    lines?: string[];
};

export function parseNpcs(value: unknown): NpcDefinition[] | null {
    if (value === undefined) return [];
    if (npcProblem(value)) return null;
    // Firestore can reorder map keys. Rebuild the same canonical data when
    // verifying a direct publish, including the distinction between false and absent.
    return (value as NpcDefinition[]).map((n) => ({
        id: n.id,
        name: n.name,
        personality: n.personality,
        knowledge: n.knowledge,
        ...(n.role !== undefined && { role: n.role }),
        ...(n.avatar !== undefined && { avatar: n.avatar }),
        ...(n.voice !== undefined && { voice: n.voice }),
        ...(n.lines !== undefined && { lines: n.lines }),
    }));
}

// Keep portraits on the host. A custom in-game actor can use any local key.
const portraits = new Set([
    "ember",
    "haze",
    "lemon",
    "lime",
    "lumen",
    "luna",
    "orange",
    "orbit",
    "pip",
    "summer",
    "tide",
    "luna-boats",
    "luna-lemonade",
    "luna-entrance",
    "luna-pip",
]);

function find(npcs: NpcDefinition[], cast: string) {
    return npcs.find((npc) => "npc-" + npc.id === cast);
}

export function npcVoice(npcs: NpcDefinition[], cast: string) {
    return find(npcs, cast)?.voice === true;
}

export function npcWorker(
    npcs: NpcDefinition[],
    cast: string
): Worker | undefined {
    const npc = find(npcs, cast);
    if (!npc) return;
    const portrait = portraits.has(npc.avatar) ? npc.avatar : "lumen";
    return {
        cast,
        id: "townsfolk:" + cast,
        sellsLemonade: false,
        name: npc.name.trim(),
        avatar: "/models/regulars/" + portrait + ".webp",
        role: npc.role?.trim() || "Local guide",
        voice: npc.personality,
        lines: npc.lines?.length
            ? npc.lines
            : [npc.knowledge.split(/(?<=[.!?])\s+/)[0].slice(0, 180)],
        pitch: 1,
        rate: 1,
    };
}

export function npcLine(worker: Worker, turns: ParkTurn[]) {
    const replies = turns.filter((t) => t.from === "townsperson");
    // Also rotate when the visitor's history has reached its sliding limit.
    const last = replies[replies.length - 1]?.text;
    const i = worker.lines.indexOf(last);
    return worker.lines[
        (i === -1 ? replies.length : i + 1) % worker.lines.length
    ];
}
