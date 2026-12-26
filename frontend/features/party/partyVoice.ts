import { useSyncExternalStore } from "react";
import type { Room } from "colyseus.js";
import type { RoomVoice, VoiceState } from "@features/frame/roomVoice";
import { PartyVoiceSignaling } from "./PartyVoiceSignaling";

export interface PartyMic {
    state: VoiceState;
    error: string;
    toggle(): void;
    mute(): void;
    /** Session ids, including this visitor, and current RMS levels (0..1). */
    readLevels(): [string, number][];
}
const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => {
    listeners.add(notify);
    return () => void listeners.delete(notify);
};
let current: PartyMic | null = null;
const read = () => current;
function publish(next: PartyMic | null) {
    current = next;
    for (const notify of listeners) notify();
}
export function usePartyVoice() {
    return useSyncExternalStore(subscribe, read, () => null);
}

/** Lives on the retained party socket, not a game, scene or React page.
 * A room change can neither open a mic nor transfer one to another group. */
export class PartyVoice {
    private signals: PartyVoiceSignaling;
    private voice?: RoomVoice;
    private closed = false;
    private pending = false;
    private muted = false;
    private error = "";
    constructor(private room: Room, readonly groupId: string) {
        this.signals = new PartyVoiceSignaling(room, groupId);
        this.refresh();
        void this.listen();
    }
    private async listen() {
        try {
            const { RoomVoice } = await import("@features/frame/roomVoice");
            if (this.closed) return;
            this.voice = new RoomVoice(this.room, {
                transport: this.signals,
                volume: () => 1,
                onChange: () => this.refresh(),
            });
            await this.voice.listen();
            if (this.closed) return;
            if (this.pending && !this.muted) this.toggle();
        } catch {
            this.pending = false;
            this.error = "Party voice couldn’t connect.";
            this.refresh();
        }
    }
    update(ids: string[], muted: boolean) {
        this.signals.replace(ids);
        if (this.muted !== muted) {
            this.muted = muted;
            if (muted) this.mute();
            this.refresh();
        }
    }
    private toggle = () => {
        if (this.closed || this.muted) return;
        this.error = "";
        if (!this.voice) {
            this.pending = !this.pending;
            this.refresh();
            return;
        }
        this.pending = false;
        void this.voice.toggle();
    };
    private mute = () => {
        this.pending = false;
        this.voice?.mute();
        this.refresh();
    };
    // The room already meters both sides of the call. A listener can still
    // see other speakers while their own microphone is off.
    private readLevels = () =>
        this.closed ? [] : this.voice?.levels.levels() ?? [];
    private refresh() {
        if (this.closed) return;
        publish({
            state: this.pending ? "connecting" : this.voice?.state ?? "off",
            error: this.muted
                ? "An admin muted you. You can still listen."
                : this.error || this.voice?.error || "",
            toggle: this.toggle,
            mute: this.mute,
            readLevels: this.readLevels,
        });
    }
    close() {
        this.closed = true;
        this.signals.dispose();
        this.voice?.close();
        if (current?.toggle === this.toggle) publish(null);
    }
}
