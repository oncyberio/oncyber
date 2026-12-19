/**
 * Mod-approved voice: a moderator's switch for a busy gallery. While it is
 * on, nobody talks until a moderator lets them (the hand-raise flow), and
 * whoever does talk is heard across the whole space, so one speaker carries
 * over a crowd.
 *
 * It lives in the page, not on the server: a moderator's page announces it
 * to the room as a command, and to each visitor who joins later. A command
 * counts only when the room says its sender is a moderator.
 */

export const MOD_VOICE_COMMAND = "MOD_VOICE";

/**
 * How far a voice carries while the switch is on, in space units. Past any
 * gallery's size: the gate never cuts a speaker off and the volume stays
 * full (PseudoAudioController keeps full gain inside this distance).
 */
export const MOD_VOICE_RANGE = 4000;

let on = false;
const listeners = new Set<(on: boolean) => void>();

export function modVoiceOn(): boolean {
    return on;
}

/** True when the switch moved. */
export function setModVoice(next: boolean): boolean {
    next = !!next;
    if (next === on) return false;
    on = next;
    for (const listener of [...listeners]) listener(on);
    return true;
}

export function onModVoice(listener: (on: boolean) => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export type OwnVoice = "disabled" | "pending" | "enabled";

/**
 * What a visitor's own voice does when the switch moves. Moderators keep
 * theirs. Switching on takes everyone else's microphone back (they ask to
 * speak again); switching off gives it back where the space lets anyone
 * talk. A request still waiting is left for the moderator to answer.
 */
export function modVoiceChange({
    on,
    isMod,
    needsHostPermission,
    voice,
}: {
    on: boolean;
    isMod: boolean;
    needsHostPermission: boolean;
    voice: OwnVoice;
}): "disable" | "enable" | null {
    if (isMod) return null;
    if (on) return voice === "enabled" ? "disable" : null;
    if (needsHostPermission) return null;
    return voice === "disabled" ? "enable" : null;
}

/** Reads a command's payload; anything else is no change. */
export function readModVoice(data: unknown): boolean | null {
    if (!data || typeof data !== "object") return null;
    const value = (data as { on?: unknown }).on;
    return typeof value === "boolean" ? value : null;
}
