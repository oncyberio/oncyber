import React, { useEffect } from "react";
import { useRouter } from "next/router";
import { useEventCallback } from "@components/hooks/useEventCallback";
import { useMultiplayer } from "@components/_3DExhibit-v2/context/MultiplayerProvider";
import TravelAllNotice, {
    useTravelAll,
} from "@features/social/TravelAllNotice";
import { TRAVEL_ALL_COMMAND, readTravelAll } from "@features/social/travelAll";
import { goToExperience } from "@utils/experienceNavigation";
import type { SpacePlayer } from "./spacePeople";

/**
 * A space's side of "take everyone to another world": hears a moderator's
 * command, shows the countdown and leaves with everyone unless the
 * visitor stays. The room's server relays the command from moderators
 * only; the sender is checked against the room's moderators here too.
 */
export default function SpaceTravelAll() {
    const { MultiplayerService, room, chat } = useMultiplayer();
    const router = useRouter();
    const travelAll = useTravelAll((destination) =>
        goToExperience(destination.href, (href) => router.push(href))
    );
    const receive = useEventCallback(
        (data: unknown, senderSessionId: string) => {
            const moderator = ((chat.admins || []) as SpacePlayer[]).find(
                (player) => player?.sessionId === senderSessionId
            );
            const travel = readTravelAll(
                data,
                {
                    sessionId: senderSessionId,
                    self: room.sessionId,
                    moderator: !!moderator,
                },
                {
                    name: moderator?.userData?.username || "",
                    avatar: moderator?.userData?.avatar || "",
                },
                window.location.pathname
            );
            if (travel) travelAll.offer(travel);
        },
        [room?.sessionId]
    );
    useEffect(() => {
        const service = MultiplayerService?.current;
        if (!room?.id || !service) return;
        service.onCommand(TRAVEL_ALL_COMMAND, receive);
        return () => service.offCommand(TRAVEL_ALL_COMMAND, receive);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [room?.id]);
    return (
        <TravelAllNotice
            travel={travelAll.travel}
            left={travelAll.left}
            onGo={travelAll.go}
            onStay={travelAll.stay}
        />
    );
}
