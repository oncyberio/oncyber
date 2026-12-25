import { useEffect, useRef } from "react";
import {
    isLobbyPreviewCardId,
    isLobbyTravelLive,
} from "../../../multiplayer/protocol/lobby-groups";
import type useLobbySocial from "./useLobbySocial";

/** Publish only the public Home selection. Never guess between multiple parties. */
export function useGroupPreview(
    social: ReturnType<typeof useLobbySocial>,
    cardId: string | undefined,
    onHosting: ((id?: string, games?: boolean) => void) | undefined,
    inside: boolean
) {
    const {
        status,
        groups,
        groupsSupported,
        sessionId,
        groupPosition,
        gameTravelSupported,
        groupPreviewSupported,
        setGroupPreview,
    } = social;
    const parties =
        !inside &&
        status === "connected" &&
        groupsSupported &&
        !groupPosition?.held
            ? groups.filter(
                  (group) =>
                      group.ownerId === sessionId && group.members.length > 1
              )
            : [];
    const party = parties.length === 1 ? parties[0] : undefined;
    const groupId =
        party && !(party.travel && isLobbyTravelLive(party.travel.status))
            ? party.id
            : undefined;
    // Travel invitations have separate capabilities, including on older lobby servers.
    const notify = useRef(onHosting);
    notify.current = onHosting;
    useEffect(() => {
        notify.current?.(groupId, !!groupId && gameTravelSupported);
        return () => notify.current?.();
    }, [groupId, gameTravelSupported]);

    const sharing =
        groupPreviewSupported && isLobbyPreviewCardId(cardId)
            ? groupId
            : undefined;
    useEffect(() => {
        if (!sharing) return;
        // Settle on a card before sending, without clearing the previous image between swipes.
        const timer = setTimeout(() => setGroupPreview(sharing, cardId), 250);
        return () => clearTimeout(timer);
    }, [sharing, cardId, setGroupPreview]);
    useEffect(() => {
        if (sharing) return () => setGroupPreview(sharing, null);
    }, [sharing, setGroupPreview]);
}
