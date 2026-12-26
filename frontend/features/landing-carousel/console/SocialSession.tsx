import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { UserContext } from "@components/context/UserContext";
import { useProfilePhoto } from "@features/lobby/profilePhoto";
import useLobbySocial from "@features/lobby/useLobbySocial";
import HomeChat, { type HomeChatState } from "./HomeChat";
import Social, { type PartyTools } from "./Social";
import type { PartyMember } from "./PartyFigures";
import { useCyberTranslation } from "@components/context/I18nContext";
import { TripNotice } from "./SocialStyles";
import Icon from "../components/Icon";
import { threadFor } from "./SocialThreads";
import { useGroupPreview } from "@features/lobby/useGroupPreview";
import { builtinAvatarUrl, stageDefault } from "./AvatarLooks";
import { pfpAvatarId } from "@utils/defaultAvatar";
import { readTravelAvatar } from "@utils/travelAvatar";
import { lobbyAvatarScale } from "@utils/avatarSize";

export type SocialMode = "chat" | "party";
export type SocialConnection = ReturnType<typeof useLobbySocial>;
/** What waits for the visitor, and whether they have someone to talk to. */
export interface SocialAlerts {
    chat: boolean;
    messages: number;
    invites: number;
}

/** Loaded on Chat, Party or lobby entry. Stay on the same
 * socket through Jump In so guest IDs, invites and the private chat survive. */
export default function SocialSession({
    controls,
    mode,
    chat,
    closeChat,
    chatDock,
    openSocial,
    previewCardId,
    onHosting,
    reviewTrip,
    close,
    lobby,
    onUnread,
    onJoined,
    onPartyMembers,
    stageModel,
}: PartyTools & {
    mode?: "party";
    chat?: HomeChatState;
    closeChat: () => void;
    chatDock?: HTMLElement | null;
    openSocial: (mode: SocialMode, thread?: string) => void;
    previewCardId?: string;
    onHosting?: (id?: string, games?: boolean) => void;
    reviewTrip?: () => void;
    close: () => void;
    lobby?: (connection: SocialConnection) => ReactNode;
    onUnread: (alerts: SocialAlerts) => void;
    onJoined: (joined: boolean) => void;
    onPartyMembers?: (members: readonly PartyMember[]) => void;
    stageModel?: string;
}) {
    const { t } = useCyberTranslation();
    const { user, userData, token, authenticated, isAnonymous } =
        useContext(UserContext);
    const avatar = useProfilePhoto(userData);
    const member = authenticated && !isAnonymous;
    const account = member && user?.id;
    const social = useLobbySocial({
        enabled: true,
        identity: {
            userId: member ? user?.id : undefined,
            username: member ? userData?.username : undefined,
            avatar,
            token: token || undefined,
        },
    });
    const {
        setLobbyPresence,
        sessionId,
        invitations,
        messages,
        groupMessages,
    } = social;
    const inside = !!lobby;
    // Someone can join a party and stay in Home. Show the same pending
    // invitation there, but leave consent and travel to the 3D lobby.
    const offers = social.groups.filter(
        ({ travel }) =>
            travel?.status === "inviting" &&
            travel.responses[sessionId] === "pending"
    );
    const offerCount = offers.length;
    const hasParty = social.groups.length > 0;
    const invitation =
        !inside && reviewTrip && offerCount > 0 ? (
            <TripNotice role="status" data-floating={!mode || undefined}>
                <button type="button" onClick={reviewTrip}>
                    <Icon name="people" size={18} />
                    <bdi>
                        {t("Party invite to {name}", {
                            name: offers[0].travel.destination.title,
                        })}
                    </bdi>
                    <span>{t("Review in lobby")}</span>
                </button>
            </TripNotice>
        ) : null;
    useGroupPreview(social, previewCardId, onHosting, inside);
    // One conversation at a time is being read: Party's, or the one on Home.
    const [active, setActive] = useState("");
    const [reading, setReading] = useState<string>();
    const [partyId, setPartyId] = useState<string>();
    const [unread, setUnread] = useState<Record<string, number>>({});
    const joined = useRef(Date.now());
    const seen = useRef(new Map<string, number>());
    useEffect(() => {
        joined.current = Date.now();
        seen.current.clear();
    }, [sessionId]);
    // A direct invitation can be the first interaction with a party. Keep
    // that connection when its members return from the world to Home.
    useEffect(() => {
        if (social.groups.length) onJoined(true);
    }, [social.groups.length, onJoined]);
    const { updateAvatar } = social;
    useEffect(() => {
        if (inside) return;
        const selected = userData?.settings?.vrm;
        const id =
            member &&
            (!selected || selected === "square" || selected === "check")
                ? pfpAvatarId(userData)
                : selected;
        updateAvatar({
            vrmUrl:
                stageModel ||
                readTravelAvatar(userData)?.url ||
                builtinAvatarUrl(id) ||
                stageDefault.url,
            scale: lobbyAvatarScale(userData?.settings),
        });
        setLobbyPresence(true);
    }, [
        inside,
        member,
        userData?.avatarContractAddress,
        stageModel,
        setLobbyPresence,
        updateAvatar,
        userData?.settings,
        userData?.walletId,
        sessionId,
    ]);
    useEffect(() => {
        // Reading one conversation must not clear notifications for another.
        const counts: Record<string, number> = {};
        const onShow = mode ? active : reading;
        let total = 0;
        let direct = false;
        for (const message of [...messages, ...groupMessages]) {
            const id = threadFor(message, sessionId);
            direct ||= !!id?.startsWith("direct:");
            if (message.sessionId === sessionId) continue;
            if (
                !id ||
                message.sentAt <= (seen.current.get(id) ?? joined.current)
            )
                continue;
            if (inside || id === onShow) seen.current.set(id, message.sentAt);
            else {
                counts[id] = (counts[id] || 0) + 1;
                // The lobby's talk is there to read, not to call them over.
                if (id !== "global") total++;
            }
        }
        setUnread(counts);
        onUnread({
            chat: direct || hasParty,
            messages: total,
            invites: inside ? 0 : invitations.length + offerCount,
        });
    }, [
        sessionId,
        mode,
        active,
        reading,
        messages,
        groupMessages,
        hasParty,
        invitations,
        offerCount,
        inside,
        onUnread,
    ]);
    return (
        <>
            {lobby?.(social)}
            {!mode && invitation}
            {!inside && chatDock && (
                <HomeChat
                    // Someone else's account starts with an empty chat.
                    key={String(account)}
                    social={social}
                    dock={chatDock}
                    chat={chat}
                    unread={unread}
                    openSocial={openSocial}
                    closeChat={closeChat}
                    onReading={setReading}
                    onParty={setPartyId}
                />
            )}
            <Social
                controls={controls}
                partyId={partyId}
                openSocial={openSocial}
                tripNotice={invitation}
                key={JSON.stringify([account, sessionId])}
                social={social}
                mode={inside ? undefined : mode}
                unread={unread}
                onView={setActive}
                onPartyMembers={onPartyMembers}
                close={close}
            />
        </>
    );
}
