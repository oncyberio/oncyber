import React, { useMemo, useState } from "react";
import OnScreenPeople, {
    type PersonHere,
} from "@features/content-host/OnScreenPeople";
import type {
    LobbyAdminAction,
    LobbyPlayer,
    LobbyStage,
} from "./LobbyConnection";

/**
 * The people of the lobby down its side. An admin answers who asks to speak
 * there, and mutes or removes someone from it.
 */
export default function LobbyOnScreenPeople({
    on,
    players,
    population = players.length,
    stage,
    live,
    onAdmin,
    onOpen,
    onTakeOff,
}: {
    /** The list is on the screen, and not only who asks. */
    on: boolean;
    players: readonly Pick<
        LobbyPlayer,
        "id" | "name" | "avatar" | "isLocal" | "role"
    >[];
    /** Everyone in the lobby. Only those nearby are in the list. */
    population?: number;
    stage: LobbyStage | null;
    /** The visitor's own microphone is on. */
    live?: boolean;
    onAdmin(action: LobbyAdminAction, sessionId: string): Promise<string>;
    /** Opens the lobby's People panel. */
    onOpen(): void;
    onTakeOff(): void;
}) {
    const [answering, setAnswering] = useState("");
    const [error, setError] = useState("");
    const admin = !!stage?.role;
    const full = !!stage && stage.speakers.length >= stage.limit;
    const people = useMemo(() => {
        const spoken = (id: string, isLocal: boolean): PersonHere["mic"] => {
            if (stage?.mutedPeople.includes(id)) return false;
            // On a stage only its speakers are heard, elsewhere everyone.
            // Whether someone else's microphone is on isn't sent.
            const speaks =
                !!stage &&
                (!stage.spatial ||
                    stage.speakers.some(({ sessionId }) => sessionId === id));
            return speaks ? (isLocal ? !!live : null) : undefined;
        };
        return [...players]
            .sort((a, b) => Number(b.isLocal) - Number(a.isLocal))
            .map(({ id, name, avatar, isLocal, role }) => ({
                id,
                name,
                avatar,
                isLocal,
                role,
                mic: spoken(id, isLocal),
            }));
    }, [players, stage, live]);
    const act = async (action: LobbyAdminAction, id: string) => {
        setError("");
        setError(await onAdmin(action, id));
    };
    const answer = async (id: string, yes: boolean) => {
        if (answering) return;
        if (yes && full)
            return setError(
                `Voice is full: ${stage.speakers.length} of ${stage.limit}.`
            );
        setAnswering(id);
        try {
            await act(yes ? "stage-add" : "decline-request", id);
        } finally {
            setAnswering("");
        }
    };
    return (
        <OnScreenPeople
            on={on}
            people={people}
            count={population}
            asks={(admin ? stage.requests : [])
                .filter(({ sessionId }) => sessionId !== answering)
                .map(({ sessionId, name, avatar }) => ({
                    id: sessionId,
                    name,
                    avatar,
                    what: "asks to speak",
                }))}
            error={error}
            onAnswer={admin ? (id, yes) => void answer(id, yes) : undefined}
            onMute={admin ? (id) => void act("mute", id) : undefined}
            onRemove={admin ? (id) => void act("kick", id) : undefined}
            onOpen={onOpen}
            onTakeOff={onTakeOff}
        />
    );
}
