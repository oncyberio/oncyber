import { useContext, useEffect, useRef, type ReactNode } from "react";
import { UserContext } from "@components/context/UserContext";
import { useProfilePhoto } from "@features/lobby/profilePhoto";
import useLobbySocial from "@features/lobby/useLobbySocial";
import Social from "./Social";
import { accountOutfit } from "./AvatarLooks";
import { readTravelAvatar } from "@utils/travelAvatar";
import { lobbyAvatarScale } from "@utils/avatarSize";

export type SocialMode = "chat" | "party";
export type SocialConnection = ReturnType<typeof useLobbySocial>;

/** Loaded on Chat, Party or lobby entry. Stay on the same
 * socket through Jump In so guest IDs, invites and the private chat survive. */
export default function SocialSession({
    mode,
    open,
    close,
    lobby,
    onUnread,
    onJoined,
}: {
    mode?: SocialMode;
    open: (mode: SocialMode) => void;
    close: () => void;
    lobby?: (connection: SocialConnection) => ReactNode;
    onUnread: (count: number) => void;
    onJoined: (joined: boolean) => void;
}) {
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
    const {
        setLobbyPresence,
        sessionId,
        invitations,
        messages,
        groupMessages,
    } = social;
    const inside = !!lobby;
    const readThrough = useRef(Date.now());
    // A direct invitation can be the first interaction with a party. Keep
    // that connection when its members return from the world to Home.
    useEffect(() => {
        if (social.groups.length) onJoined(true);
    }, [social.groups.length, onJoined]);
    const { updateAvatar } = social;
    useEffect(() => {
        if (inside) return;
        const chosen =
            readTravelAvatar(userData) ||
            accountOutfit(userData?.settings?.vrm).character;
        updateAvatar({
            vrmUrl: chosen.url,
            scale: lobbyAvatarScale(userData?.settings),
        });
        setLobbyPresence(true);
    }, [
        inside,
        setLobbyPresence,
        updateAvatar,
        userData?.settings,
        userData?.walletId,
        sessionId,
    ]);
    useEffect(() => {
        if (inside || mode === "chat") readThrough.current = Date.now();
        const unread = [
            ...messages.filter((m) => !m.recipientId),
            ...groupMessages,
        ].filter(
            (m) => m.sessionId !== sessionId && m.sentAt > readThrough.current
        );
        onUnread(
            inside
                ? 0
                : invitations.length + (mode === "chat" ? 0 : unread.length)
        );
    }, [
        sessionId,
        mode,
        messages,
        groupMessages,
        invitations,
        inside,
        onUnread,
    ]);
    return (
        <>
            {lobby?.(social)}
            <Social
                key={JSON.stringify([member && user?.id, sessionId])}
                social={social}
                mode={inside ? undefined : mode}
                open={open}
                close={close}
            />
        </>
    );
}
