import React, { useState } from "react";
import {
    KICK_COMMAND,
    useMultiplayer,
} from "@components/_3DExhibit-v2/context/MultiplayerProvider";
import { AdminVoiceCommand } from "@components/_3DExhibit-v2/context/hooks/useVoice";
import { usePanel } from "@components/_3DExhibit-v2/ui/ControlPanel/context/PanelProvider";
import { amplitude_logAnalyticsEvent } from "@utils/analytics";
import OnScreenPeople from "./OnScreenPeople";
import { spacePeople, voiceRequestView } from "./spacePeople";

/**
 * The people of a space down its side. A moderator answers who asks to
 * speak or to share there, and mutes or removes someone from it.
 */
export default function SpaceOnScreenPeople({
    on,
    onOpen,
    onTakeOff,
}: {
    /** The list is on the screen, and not only who asks. */
    on: boolean;
    /** Opens the space's People panel. */
    onOpen(): void;
    onTakeOff(): void;
}) {
    const { chat, room, voice, MultiplayerService } = useMultiplayer();
    const { getBaseAnalytics } = usePanel();
    const [answering, setAnswering] = useState("");
    const [error, setError] = useState("");
    const moderator = !!room?.isMod;
    const people = spacePeople(chat.admins, chat.users, room.sessionId);
    const spoken = (id: string) =>
        id === room.sessionId
            ? voice?.voiceState?.type === "enabled"
                ? voice.voiceState.state
                : undefined
            : voice?.voiceUsers?.[id];
    const requests = moderator
        ? (voice?.voiceRequests || []).map(voiceRequestView)
        : [];

    const answer = async (id: string, approve: boolean) => {
        if (answering) return;
        setAnswering(id);
        setError("");
        try {
            if (approve) {
                const result =
                    await voice.admin_acceptUserVoicePermissionRequest(id);
                if (result?.success === false)
                    setError(result.error || "Couldn’t add them to voice.");
            } else await voice.admin_rejectUserVoicePermissionRequest(id);
            amplitude_logAnalyticsEvent(
                approve ? "approve_voice" : "decline_voice",
                getBaseAnalytics?.()
            );
        } catch {
            setError("Couldn’t answer the request. Try again.");
        } finally {
            setAnswering("");
        }
    };

    return (
        <OnScreenPeople
            on={on}
            people={people.map((person) => {
                const state = spoken(person.id);
                return state ? { ...person, mic: !state.isMuted } : person;
            })}
            count={Math.max(people.length, room.numOfUsers || 0)}
            asks={requests
                .filter(({ sessionId }) => sessionId !== answering)
                .map(({ sessionId, name, avatar, sharing }) => ({
                    id: sessionId,
                    name,
                    avatar,
                    what: sharing ? "asks to share" : "asks to speak",
                }))}
            error={error}
            onAnswer={moderator ? (id, yes) => void answer(id, yes) : undefined}
            onMute={
                moderator
                    ? (id) =>
                          void voice
                              .admin_setUserVoice(
                                  id,
                                  AdminVoiceCommand.MUTE_MIC
                              )
                              .catch(() =>
                                  setError("Couldn’t mute them. Try again.")
                              )
                    : undefined
            }
            onRemove={
                moderator
                    ? (id) => {
                          const userId = [
                              ...(chat.admins || []),
                              ...(chat.users || []),
                          ].find(({ sessionId }) => sessionId === id)?.userId;
                          if (userId)
                              MultiplayerService.current?.sendCommand(
                                  KICK_COMMAND,
                                  { userId }
                              );
                      }
                    : undefined
            }
            onOpen={onOpen}
            onTakeOff={onTakeOff}
        />
    );
}
