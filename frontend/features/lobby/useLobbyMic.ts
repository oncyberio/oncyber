import { useMemo } from "react";
import { usePartyVoice } from "@features/party/partyVoice";
import type useLobbySocial from "./useLobbySocial";

export interface LobbyMic {
    live: boolean;
    pressed: boolean;
    busy: boolean;
    label: string;
    error: string;
    toggle: () => void;
}

/** Home and the 3D lobby share the same audience, stage rules and mute state. */
export function useLobbyMic(
    social: ReturnType<typeof useLobbySocial>
): LobbyMic {
    const party = usePartyVoice();
    const {
        status,
        sessionId,
        stage,
        voiceState,
        voiceError,
        toggleVoice,
        requestVoice,
        listen,
        adminAction,
        retry,
    } = social;
    return useMemo(() => {
        const state = party?.state ?? voiceState;
        const live = state === "live";
        const gated =
            !party &&
            !!stage?.spatial &&
            !live &&
            !stage.speakers.some((speaker) => speaker.sessionId === sessionId);
        const label =
            status === "offline"
                ? "Reconnect to lobby"
                : status === "connecting" || state === "connecting"
                ? "Connecting voice…"
                : party
                ? live
                    ? "Mute party microphone"
                    : "Enable party microphone"
                : gated
                ? stage.muted
                    ? "An admin muted you"
                    : stage.role
                    ? "Join voice"
                    : stage.requested
                    ? "Request sent · Cancel"
                    : "Request to speak"
                : live
                ? "Mute microphone"
                : "Enable microphone";
        return {
            live,
            pressed: gated ? stage.requested : live,
            busy: status === "connecting" || state === "connecting",
            label,
            error: party?.error ?? voiceError,
            toggle() {
                if (status === "offline") return retry();
                if (status !== "connected") return;
                if (party) return party.toggle();
                if (!gated) return void toggleVoice();
                if (stage.muted) return void listen();
                if (stage.role) {
                    void adminAction("stage-add", sessionId);
                    return void toggleVoice();
                }
                requestVoice(stage.requested);
                if (!stage.requested && voiceState === "off") void listen();
            },
        };
    }, [
        party,
        status,
        sessionId,
        stage,
        voiceState,
        voiceError,
        toggleVoice,
        requestVoice,
        listen,
        adminAction,
        retry,
    ]);
}
