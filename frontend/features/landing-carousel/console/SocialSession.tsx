import {
    useMemo,
    useContext,
    useEffect,
    useRef,
    useState,
    type ReactNode,
} from "react";
import { UserContext } from "@components/context/UserContext";
import { useProfilePhoto } from "@features/lobby/profilePhoto";
import { useLobbyMic, type LobbyMic } from "@features/lobby/useLobbyMic";
import useLobbySocial from "@features/lobby/useLobbySocial";
import { usePartyLine } from "@features/party/partyLine";
import { chatPresence, type ChatPresence } from "@features/social/chatPresence";
import { roomLiveCount } from "@features/lobby/LobbyChat";
import HomeChat, { type HomeChatState } from "./HomeChat";
import { InviteCards, JoinLinkCard } from "./PartyCards";
import { PartyInvitations } from "./PartyInvitations";
import PartySidebar from "./PartySidebar";
import { useCyberTranslation } from "@components/context/I18nContext";
import { FloatingNotices, TripNotice } from "./SocialStyles";
import Icon from "../components/Icon";
import { contacts, threadFor } from "./SocialThreads";
import { useJoinLink } from "./useJoinLink";
import { useGroupPreview } from "@features/lobby/useGroupPreview";
import { builtinAvatarUrl, faceOf, stageDefault } from "./AvatarLooks";
import { pfpAvatarId } from "@utils/defaultAvatar";
import { readTravelAvatar } from "@utils/travelAvatar";
import { lobbyAvatarScale } from "@utils/avatarSize";

export type SocialMode = "chat" | "party";
export type SocialConnection = ReturnType<typeof useLobbySocial>;
/** What waits for the visitor, and whether they have someone to talk to. */
export interface SocialAlerts {
    chat: boolean;
    presence?: ChatPresence;
    messages: number;
    /** Trips through the lobby that ask for an answer. */
    trips: number;
}

/**
 * The one connection to the lobby, and what Home shows of it: the chat, the
 * Party page and whoever is asking for something. It is loaded when one of
 * those is wanted, with a friend's link and by a visitor who has a party. It
 * stays the same socket on the way into the lobby, so that guest IDs,
 * invitations and private messages survive.
 */
export default function SocialSession({
    controls,
    mode,
    person,
    chat,
    closeChat,
    chatDock,
    openSocial,
    previewCardId,
    onHosting,
    reviewTrip,
    close,
    lobby,
    leaving,
    link,
    onLinkDone,
    onUnread,
    onJoined,
    onInvitable,
    onMic,
    stageModel,
}: {
    controls?: () => void;
    mode?: "party";
    /** Whom the Party page shows first: someone picked on the stage. */
    person?: string;
    chat?: HomeChatState;
    closeChat: () => void;
    chatDock?: HTMLElement | null;
    openSocial: (mode: SocialMode, on?: string) => void;
    previewCardId?: string;
    onHosting?: (id?: string, games?: boolean) => void;
    reviewTrip?: () => void;
    close: () => void;
    lobby?: (connection: SocialConnection) => ReactNode;
    /** On the way from Home into the lobby: nothing asks for an answer. */
    leaving?: boolean;
    /** The code of a friend's link in the page's address. */
    link?: string;
    onLinkDone?: () => void;
    onUnread: (alerts: SocialAlerts) => void;
    onJoined: (joined: boolean) => void;
    /** How many people here could be invited. Undefined while unknown. */
    onInvitable?: (count?: number) => void;
    onMic?: (mic?: LobbyMic) => void;
    stageModel?: string;
}) {
    const { t } = useCyberTranslation();
    const line = usePartyLine();
    const friendLink = useJoinLink(link, line, onLinkDone);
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
    const { setLobbyPresence, sessionId, messages, groupMessages } = social;
    const inside = !!lobby;
    const mic = useLobbyMic(social);
    useEffect(() => onMic?.(mic), [onMic, mic]);
    useEffect(() => () => onMic?.(undefined), [onMic]);
    // Someone can join a party and stay in Home. Show the same pending
    // invitation there, but leave consent and travel to the 3D lobby.
    const offers = social.groups.filter(
        ({ travel }) =>
            travel?.status === "inviting" &&
            travel.responses[sessionId] === "pending"
    );
    const offerCount = offers.length;
    const hasParty = social.groups.length > 0;
    const trip =
        !inside && reviewTrip && offerCount > 0 ? (
            <TripNotice role="status">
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
    // Roster positions change continuously. Only the two portraits and count
    // should cause Home to redraw.
    const snapshot = chatPresence(social, roomLiveCount(social));
    const [first, second] = snapshot.faces;
    const presence = useMemo(
        () => snapshot,
        [
            snapshot.count,
            first?.id,
            first?.name,
            first?.avatar,
            second?.id,
            second?.name,
            second?.avatar,
        ]
    );
    const invitable =
        social.status === "connected"
            ? [...contacts(social).values()].filter(
                  ({ id, online }) =>
                      online &&
                      !line?.view?.members.some((member) => member.id === id)
              ).length
            : undefined;
    useEffect(() => onInvitable?.(invitable), [invitable, onInvitable]);
    useEffect(() => () => onInvitable?.(undefined), [onInvitable]);
    // The conversation on Home that is being read.
    const [reading, setReading] = useState<string>();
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
    const selected = userData?.settings?.vrm;
    /** The avatar that everyone sees this visitor with. */
    const vrmUrl =
        stageModel ||
        readTravelAvatar(userData)?.url ||
        builtinAvatarUrl(
            member &&
                (!selected || selected === "square" || selected === "check")
                ? pfpAvatarId(userData)
                : selected
        ) ||
        stageDefault.url;
    const { updateAvatar } = social;
    useEffect(() => {
        if (inside) return;
        updateAvatar({ vrmUrl, scale: lobbyAvatarScale(userData?.settings) });
        setLobbyPresence(true);
    }, [
        inside,
        vrmUrl,
        setLobbyPresence,
        updateAvatar,
        userData?.settings,
        sessionId,
    ]);
    useEffect(() => {
        // Reading one conversation must not clear notifications for another.
        const counts: Record<string, number> = {};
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
            if (inside || id === reading) seen.current.set(id, message.sentAt);
            else {
                counts[id] = (counts[id] || 0) + 1;
                // The lobby's talk is there to read, not to call them over.
                if (id !== "global") total++;
            }
        }
        setUnread(counts);
        onUnread({
            chat: direct || hasParty,
            ...(presence.count ? { presence } : {}),
            messages: total,
            // Invitations are counted on the Party button, from the line.
            trips: inside ? 0 : offerCount,
        });
    }, [
        sessionId,
        reading,
        messages,
        groupMessages,
        hasParty,
        offerCount,
        inside,
        onUnread,
        presence,
    ]);
    const linked = (floating?: boolean) =>
        !inside && <JoinLinkCard {...friendLink} floating={floating} />;
    return (
        <>
            {lobby?.(social)}
            {/* The same questions wait wherever the visitor is: over Home, or
                on top of the Party page. */}
            {!inside && !leaving && !mode && (
                <FloatingNotices>
                    {linked(true)}
                    {trip}
                    <InviteCards line={line} floating />
                </FloatingNotices>
            )}
            <PartyInvitations key={account} line={line} social={social}>
                {!inside && chatDock && (
                    <HomeChat
                        // Someone else's account starts with an empty chat. The
                        // Party page beside it needs a key of its own: with the
                        // same one React leaves a copy behind on every render.
                        key={`chat-${account}`}
                        social={social}
                        dock={chatDock}
                        chat={chat}
                        unread={unread}
                        openSocial={openSocial}
                        closeChat={closeChat}
                        onReading={setReading}
                    />
                )}
                {!inside && mode === "party" && (
                    <PartySidebar
                        // Keep the dialog in place as the lobby assigns its first
                        // session ID. Only a different account reopens it.
                        key={`party-${account}`}
                        line={line}
                        social={social}
                        face={faceOf({ id: "me", avatar, vrmUrl })}
                        unread={unread}
                        person={person}
                        onPerson={(id) => openSocial("party", id)}
                        controls={controls}
                        chat={(thread) => openSocial("chat", thread)}
                        notice={
                            <>
                                {linked()}
                                {trip}
                            </>
                        }
                        close={close}
                    />
                )}
            </PartyInvitations>
        </>
    );
}
