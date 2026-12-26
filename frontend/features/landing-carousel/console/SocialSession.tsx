import {
    useCallback,
    useContext,
    useEffect,
    useRef,
    useState,
    type ReactNode,
} from "react";
import { UserContext } from "@components/context/UserContext";
import { useProfilePhoto } from "@features/lobby/profilePhoto";
import useLobbySocial from "@features/lobby/useLobbySocial";
import { usePartyLine } from "@features/party/partyLine";
import { InviteCards, JoinLinkCard } from "./PartyCards";
import PartySidebar from "./PartySidebar";
import Social from "./Social";
import { useCyberTranslation } from "@components/context/I18nContext";
import { FloatingNotices, TripNotice } from "./SocialStyles";
import Icon from "../components/Icon";
import { contacts, threadFor } from "./SocialThreads";
import { useJoinLink } from "./useJoinLink";
import { useGroupPreview } from "@features/lobby/useGroupPreview";
import { builtinAvatarUrl, stageDefault } from "./AvatarLooks";
import { pfpAvatarId } from "@utils/defaultAvatar";
import { readTravelAvatar } from "@utils/travelAvatar";
import { lobbyAvatarScale } from "@utils/avatarSize";

export type SocialMode = "chat" | "party";
export type SocialConnection = ReturnType<typeof useLobbySocial>;

/**
 * The one connection to the lobby, and what Home shows of it: the chat, the
 * Party page and whoever is asking for something. It is loaded when one of
 * those is wanted, with a friend's link and by a visitor who has a party. It
 * stays the same socket on the way into the lobby, so that guest IDs,
 * invitations and private messages survive.
 */
export default function SocialSession({
    controls,
    joinPad,
    finishJoin,
    mode,
    person,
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
    stageModel,
}: {
    controls?: () => void;
    /** A second controller asked to join, on the Party page. */
    joinPad?: number;
    finishJoin?: () => void;
    mode?: SocialMode;
    /** Whom the Party page shows first: someone picked on the stage. */
    person?: string;
    chatDock?: HTMLElement | null;
    openSocial: (mode: SocialMode, person?: string) => void;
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
    onUnread: (count: number) => void;
    onJoined: (joined: boolean) => void;
    /** How many people here could be invited. Undefined while unknown. */
    onInvitable?: (count?: number) => void;
    stageModel?: string;
}) {
    const { t } = useCyberTranslation();
    const line = usePartyLine();
    const friendLink = useJoinLink(link, line, onLinkDone);
    const { user, userData, token, authenticated, isAnonymous } =
        useContext(UserContext);
    const avatar = useProfilePhoto(userData);
    const member = authenticated && !isAnonymous;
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
    // Someone can join a party and stay in Home. Show the same pending
    // invitation there, but leave consent and travel to the 3D lobby.
    const offers = social.groups.filter(
        ({ travel }) =>
            travel?.status === "inviting" &&
            travel.responses[sessionId] === "pending"
    );
    const offerCount = offers.length;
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
    const [active, setActive] = useState("");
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
        let total = 0;
        for (const message of [...messages, ...groupMessages]) {
            if (message.sessionId === sessionId) continue;
            const id = threadFor(message, sessionId);
            if (
                !id ||
                message.sentAt <= (seen.current.get(id) ?? joined.current)
            )
                continue;
            if (inside || (mode && id === active))
                seen.current.set(id, message.sentAt);
            else {
                counts[id] = (counts[id] || 0) + 1;
                total++;
            }
        }
        setUnread(counts);
        // Invitations are counted on the Party button, which has the line.
        onUnread(inside ? 0 : offerCount + total);
    }, [
        sessionId,
        mode,
        active,
        messages,
        groupMessages,
        offerCount,
        inside,
        onUnread,
    ]);
    // Another account or connection starts its conversations anew.
    const talk = JSON.stringify([member && user?.id, sessionId]);
    const [picked, setPicked] = useState<{ talk: string; thread: string }>();
    const onThread = useCallback(
        (thread: string) => setPicked({ talk, thread }),
        [talk]
    );
    const linked = (floating?: boolean) =>
        !inside && <JoinLinkCard {...friendLink} floating={floating} />;
    // The same questions wait wherever the visitor is: over Home, above the
    // conversation, or on top of the Party page.
    const notices = (
        <>
            {linked(true)}
            {trip}
            <InviteCards line={line} floating />
        </>
    );
    return (
        <>
            {lobby?.(social)}
            {!inside && !leaving && !mode && (
                <FloatingNotices>{notices}</FloatingNotices>
            )}
            <Social
                key={talk}
                chatDock={inside ? null : chatDock}
                openSocial={openSocial}
                social={social}
                mode={inside ? undefined : mode}
                thread={picked?.talk === talk ? picked.thread : undefined}
                onThread={onThread}
                notices={notices}
                unread={unread}
                onView={setActive}
                close={close}
            />
            {!inside && mode === "party" && (
                <PartySidebar
                    line={line}
                    social={social}
                    unread={unread}
                    person={person}
                    onPerson={(id) => openSocial("party", id)}
                    joinPad={joinPad}
                    finishJoin={finishJoin}
                    controls={controls}
                    chat={(thread) => {
                        onThread(thread);
                        openSocial("chat");
                    }}
                    notice={
                        <>
                            {linked()}
                            {trip}
                        </>
                    }
                    close={close}
                />
            )}
        </>
    );
}
