import ImmersiveViewportStyle from "./ImmersiveViewportStyle";
import React, {
    useEffect,
    useId,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";
import { useMediaQuery } from "@components/hooks/useMediaQuery";
import ChatPiece from "@features/social/ChatPiece";
import { chatPresence, type ChatPresence } from "@features/social/chatPresence";
import LobbyChat, { roomLiveCount } from "@features/lobby/LobbyChat";
import LobbyConversationSurface from "@features/lobby/LobbyConversationSurface";
import styled from "styled-components";
import dynamic from "next/dynamic";
import {
    connectionStatusLabel,
    type ConnectionStatusProps,
} from "@ui/components/ConnectionStatus";
import InlineError from "@ui/components/InlineError";
import { brandFoundation } from "@styles/brand";
import { lobbyTokens } from "@styles/tokens";
import { goToLobby } from "@utils/experienceNavigation";
import { returnWithParty } from "@features/party/partyLine";
import { isLobbyDestination } from "@utils/lobbyDestinationBridge";
import { useIsWorldDocument } from "@features/worlds/worldDocument";
import { useWorldDock } from "@features/worlds/useWorldDock";
import {
    useShortcutDevice,
    type ShortcutProps,
} from "@features/controller/Shortcut";
import {
    useMenuPlace,
    useOncyberMenuOpen,
    type MenuPlace,
} from "@features/oncyber-menu/menuPlace";
import { OnlyTheMenu } from "@features/oncyber-menu/onlyTheMenu";
import Pinned from "@features/oncyber-menu/Pinned";
import { useWorldMenu } from "@features/oncyber-menu/worldMenu";
import type { WalletActivity } from "@features/games/commerce/mainnet/WalletActivity";
import {
    aboveDockBottom,
    experienceControl,
    nativePhoneControlsQuery,
    phoneHeaderLeft,
    phoneHeaderRight,
} from "./experienceChrome";
import ExperienceIcon from "./ExperienceIcon";
import PointerLockHint, { usePointerLocked } from "./PointerLockHint";
import {
    useActionShortcuts,
    useWorldControls,
    WorldCorner,
    WorldDock,
    worldDockStyles,
} from "./WorldControls";
import {
    subscribeSoundHint,
    soundHintState,
    type SoundHintState,
} from "@features/sound/soundHint";
import SoundTooltip from "@features/sound/SoundTooltip";
import { watchMuteSoundKey } from "@features/sound/soundKey";

export { ExperienceIcon };

// The site's header, with its account menu. It is drawn by the page: in a
// framed world it is never rendered, and so never fetched.
const Header = dynamic(
    () => import("@features/landing-carousel/components/Header")
);

// Loaded on first open: it pulls in account, bookmark and guestbook code.
const SpaceInfoSidebar = dynamic(
    () => import("@features/space-info/SpaceInfoSidebar"),
    { ssr: false }
);

export interface ExperienceShellAction {
    id: string;
    label: string;
    icon?: string;
    presence?: ChatPresence;
    /** Something new came in, for the chat's button. */
    unread?: boolean;
    active?: boolean;
    expanded?: boolean;
    controls?: string;
    disabled?: boolean;
    /** Keep the dock item mounted while it animates out of view. */
    concealed?: boolean;
    badge?: number | string;
    micStatus?: "live" | "off" | "pending";
    /**
     * A key (`KeyboardEvent.code`) that, with Cmd or Ctrl held, presses this
     * action. Only ever with the modifier: a key on its own is the world's.
     */
    shortcut?: string;
    /**
     * A shortcut that something else here answers (M for the sound, a
     * controller's button for the emotes), drawn beside the label. Only one
     * that works in this place.
     */
    keys?: Pick<ShortcutProps, "keyboard" | "pad">;
    onClick(): void;
    buttonRef?: React.Ref<HTMLButtonElement>;
}

/**
 * Why the last dock action did not go through, said just above the dock
 * (docs/feedback.md). `onRetry` when running it again can help.
 */
export interface ExperienceShellNotice {
    message: React.ReactNode;
    onRetry?(): void;
    /** What the notice's button says when it is not a retry. */
    actionLabel?: string;
}

/** A world supplies its room connection. The lobby owns the conversation UI. */
export type ExperienceShellChat = Omit<
    React.ComponentProps<typeof LobbyChat>,
    "buttonRef" | "lead" | "onUnread"
>;

export interface ExperienceShellProps {
    title: string;
    onExit(): void;
    /**
     * Opens the 2D main page, for a visitor who leaves and did not come
     * from the lobby. `onExit` when omitted.
     */
    onHome?(): void;
    /**
     * Leaves instead of the usual way out, for a page that has its own (a
     * game asks its frame for a last picture first).
     */
    onBack?(): void;
    /** A line about the place itself, such as "Ready to enter". */
    status?: string;
    /**
     * The visitor's link to the people here, in the lobby's words. Shown in
     * the same line when there is no `status`; omit it where nobody else
     * can be present. While offline it can carry why, and the way back.
     */
    connection?: Pick<
        ConnectionStatusProps,
        "state" | "count" | "reason" | "action" | "label"
    >;
    /**
     * What the place's own buttons do. The Start screen has all of them.
     * Over the world stand the menu's button, the chat with the microphone
     * and what is pinned there (features/oncyber-menu/onScreen). None yet
     * means the world isn't in: the menu's button says which one is coming.
     */
    actions?: ExperienceShellAction[];
    /** It goes on saying the place's name, for content not ours. */
    titleStays?: boolean;
    /** A failure of one of `actions`, shown above the dock. */
    notice?: ExperienceShellNotice;
    chat?: ExperienceShellChat;
    children?: React.ReactNode;
    showHeader?: boolean;
    walletActivity?: WalletActivity;
    /** Keep the real account and balance visible through the payment sheet. */
    checkoutOpen?: boolean;
    /**
     * M turns the place's sound off and on (features/sound). A page that
     * takes M through its own key handling (a game) passes false.
     */
    soundKey?: boolean;
    /** Only the page renders the framed world's dock. */
    framedSound?: SoundHintState;
    /**
     * The space connection machine's own state (multiplayerConnection.ts),
     * shown as `data-state` for browser tests and agents to wait on.
     */
    connectionState?: string;
    /** The menu's "About this place" opens the info sidebar of this space. */
    spaceId?: string;
    /** Runs when that sidebar opens (e.g. to close other panels). */
    onTitleClick?(): void;
    /** Native scenes: invite mouse users to click in and look around. */
    lookHint?: boolean;
    /**
     * Something else owns the bottom of the screen (search, the avatar
     * picker), so the dock steps out of its way, as it does unframed.
     */
    dockAway?: boolean;
    /**
     * What the Oncyber menu knows of this place beside its name and its way
     * out, which the shell tells it (features/oncyber-menu).
     */
    menu?: Omit<MenuPlace, "title" | "leave">;
    onConnected?: (
        userData: any,
        account: string,
        token: string
    ) => void | Promise<void>;
}

/** Trusted host UI. Renderers own their scene and lifecycle; this owns no engine. */
export default function ExperienceShell({
    title,
    onExit,
    onHome,
    onBack,
    status,
    connection,
    actions = [],
    titleStays = false,
    notice,
    chat,
    children,
    showHeader = true,
    walletActivity,
    checkoutOpen = false,
    soundKey,
    framedSound,
    connectionState,
    spaceId,
    onTitleClick,
    lookHint = false,
    dockAway = false,
    menu,
    onConnected,
}: ExperienceShellProps) {
    const locked = usePointerLocked();
    const [infoOpen, setInfoOpen] = useState(false);
    const openInfo = () => {
        onTitleClick?.();
        setInfoOpen(true);
    };
    // Inside the site's frame the page draws what stands over the world;
    // the world keeps only what opens inside it (features/worlds).
    const framedWorld = useIsWorldDocument();
    const leaveForLobby = () => {
        returnWithParty("lobby");
        goToLobby(onExit);
    };
    const leaveForHome = () => {
        returnWithParty("home");
        (onHome ?? onExit)();
    };
    // None of it is there while the world is still on its way.
    const inside = actions.length > 0;
    /** The menu's button says where the visitor is, and how it stands. */
    const says = !inside || titleStays;
    const phone = useMediaQuery(nativePhoneControlsQuery);
    const chatId = useId();
    const chatButton = useRef<HTMLButtonElement>(null);
    const switcher = useRef<HTMLButtonElement>(null);
    const [unread, setUnread] = useState(false);
    const chatOpen = !!chat && chat.open && !chat.hidden;
    if (chat && !framedWorld)
        actions = [
            {
                id: "chat",
                label: chatOpen ? "Close chat" : "Open chat",
                icon: "message-circle",
                presence: chatPresence(
                    chat.social,
                    roomLiveCount(chat.social),
                    3
                ),
                unread,
                // From the world: with the chat open, Enter sends.
                keys: chatOpen ? undefined : { keyboard: "Enter" },
                expanded: chatOpen,
                controls: chatId,
                buttonRef: chatButton,
                onClick: () => {
                    document.exitPointerLock?.();
                    // Commit before focusing so iOS opens its keyboard in
                    // this tap.
                    flushSync(() => chat.onOpenChange(!chatOpen));
                    if (chatOpen) chat.returnFocusRef?.current?.focus();
                    else chat.inputRef.current?.focus();
                },
            },
            ...actions,
        ];
    const alone = connection?.state === "connected" && connection.count < 2;
    const place: MenuPlace = {
        title,
        sound: true,
        keyboard: true,
        // Home, by the page's own way out: never the world before this one.
        leave: () =>
            onBack
                ? onBack()
                : isLobbyDestination()
                ? leaveForLobby()
                : leaveForHome(),
        about: spaceId ? openInfo : undefined,
        tools: actions,
        ...menu,
    };
    const standing =
        status ??
        (connection?.state && !alone
            ? connection.label ??
              connectionStatusLabel(connection.state, connection.count)
            : undefined);
    place.line ??= standing;
    // What of it all stands over the world, beside the menu's own button.
    const { piece, beside, shown } = useWorldControls(place, actions);
    place.piece = piece;
    useMenuPlace(framedWorld ? null : place);
    const underMenu = useWorldMenu(framedWorld);
    const menuOpen = useOncyberMenuOpen() || underMenu;
    useActionShortcuts(actions);
    // Framed, the dock: its buttons are drawn by the page, in this place,
    // and a press comes back here. The world's own stays laid out, unseen,
    // so what opens from a button still opens beside it.
    const localSound = useSyncExternalStore(
        subscribeSoundHint,
        soundHintState,
        () => null
    );
    useWorldDock(
        framedWorld ? [...actions, ...shown] : null,
        connection,
        localSound,
        place.kind
    );
    const soundButton = actions.find(({ id }) => id === "sound");
    const hiddenHints =
        menuOpen ||
        checkoutOpen ||
        actions.some(({ expanded }) => expanded) ||
        dockAway ||
        !!notice?.message;
    const soundNow = localSound ?? framedSound;
    const typed = useShortcutDevice() === "keyboard";
    const sound =
        !hiddenHints &&
        !framedWorld &&
        !phone &&
        // The first hint is about a key: only for who has keys.
        (typed || soundNow?.kind !== "hint") &&
        inside &&
        !soundButton?.concealed &&
        !soundButton?.disabled
            ? soundNow
            : null;
    useEffect(
        () => (soundKey === false ? undefined : watchMuteSoundKey()),
        [soundKey]
    );
    return (
        <Shell
            data-experience-chrome
            data-inside={inside || undefined}
            data-chat-open={!!piece.chat?.expanded || undefined}
            aria-label="Oncyber world controls"
            // A camera lock can outlive the frame's input switch. The
            // profile must stay visible while the host owns checkout.
            data-pointer-locked={(locked && !checkoutOpen) || undefined}
            data-checkout={checkoutOpen || undefined}
            data-wallet-activity={!!walletActivity || undefined}
        >
            <ImmersiveViewportStyle />
            {/* Out of sight and still at work: its account and sign-in panels
                are the ones the menu opens. */}
            {showHeader && !framedWorld && (
                <Header
                    menu={null}
                    search={null}
                    immersive
                    walletActivity={walletActivity}
                    onConnected={onConnected}
                />
            )}
            {!framedWorld && (
                <WorldCorner
                    keyboard={place.keyboard}
                    title={says ? title : undefined}
                    line={says ? standing : undefined}
                    offline={
                        inside && connection?.state === "offline"
                            ? connection
                            : undefined
                    }
                />
            )}
            <p
                className="experience-state"
                role="status"
                data-machine={connectionState && "space-connection"}
                data-state={connectionState}
                style={framedWorld ? { display: "none" } : undefined}
            >
                {[title, says && standing].filter(Boolean).join(", ")}
            </p>
            {infoOpen && spaceId && (
                <SpaceInfoSidebar
                    id="space-info"
                    spaceId={spaceId}
                    fallback={{ title }}
                    onClose={() => setInfoOpen(false)}
                />
            )}
            {chat && (
                <LobbyConversationSurface
                    id={chatId}
                    className="experience-chat"
                    data-hidden={chat.hidden || undefined}
                    data-game-overlay="chat"
                    data-game-overlay-edge="bottom"
                    data-game-overlay-box=".chat-composer"
                >
                    <LobbyChat
                        {...chat}
                        buttonRef={switcher}
                        lead
                        onUnread={setUnread}
                    />
                </LobbyConversationSurface>
            )}
            {underMenu && <OnlyTheMenu />}
            {!framedWorld && !dockAway && <ChatPiece {...piece} />}
            {!framedWorld && !dockAway && (
                <Pinned place={place} ready={inside} />
            )}
            {notice?.message && (
                <div className="experience-notice">
                    <InlineError
                        message={notice.message}
                        onRetry={notice.onRetry}
                        retryLabel={notice.actionLabel}
                    />
                </div>
            )}
            {/* Framed, the page draws it: the world only keeps the room. */}
            {inside && (
                <WorldDock beside={beside} away={dockAway || framedWorld} />
            )}
            {sound && <SoundTooltip state={sound} />}
            <PointerLockHint
                locked={locked}
                lookHint={lookHint}
                paused={hiddenHints || !!sound}
            />
            {children}
        </Shell>
    );
}

export const ExperiencePanel = styled.section`
    position: absolute;
    z-index: 6;
    bottom: ${aboveDockBottom};
    left: 50%;
    transform: translateX(-50%);
    width: 390px;
    max-width: calc(100% - 32px);
    max-height: calc(100svh - 190px);
    overflow: auto;
    color: #e8e9ec;
    background: #191919;
    border: 1px solid #ffffff12;
    border-radius: 24px;
    box-shadow: 0 12px 32px #00000026;
    pointer-events: auto;
    padding: 16px;
    box-sizing: border-box;
    h2 {
        font-size: 16px;
        font-weight: 500;
        margin: 0;
    }
    .experience-panel-heading {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 12px;
    }
    .experience-panel-heading > button {
        ${experienceControl} width: 32px;
        height: 32px;
    }
    .experience-panel-actions {
        display: grid;
        gap: 8px;
    }
    .experience-panel-actions > button {
        padding: 12px;
        border-radius: 12px;
        border: 1px solid #ffffff18;
        background: #242424;
        color: inherit;
        text-align: left;
        cursor: pointer;
    }
    @media (max-width: 680px) {
        border-radius: 16px;
    }
`;

const Shell = styled.div`
    ${brandFoundation}
    position: fixed;
    inset: 0;
    z-index: 10010;
    pointer-events: none;
    color: #e8e9ec;
    --landing-header-height: ${lobbyTokens.header.experienceHeight}px;
    --accent: #d3ec42;
    > header {
        margin: 0 ${lobbyTokens.header.experienceGutter}px;
        pointer-events: none;
    }
    /* In a world the menu has the account. It is here for a purchase, also
       for one that settles while the game still owns the pointer. */
    > header {
        transition: opacity 180ms ease, transform 180ms ease;
        @media (prefers-reduced-motion: reduce) {
            transition: none;
        }
    }
    &:not([data-wallet-activity]):not([data-checkout]) > header {
        opacity: 0;
        transform: translateY(-8px);
        visibility: hidden;
        pointer-events: none;
    }
    > header .account-actions {
        pointer-events: auto;
    }
    button,
    input {
        font: inherit;
    }
    button:focus-visible,
    a:focus-visible {
        outline: 2px solid #e8e9ec;
        outline-offset: 3px;
    }
    ${worldDockStyles}
    /* Said, not drawn: where the visitor is and how it stands. */
    .experience-state {
        position: absolute;
        width: 1px;
        height: 1px;
        margin: -1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
    }
    /* Above the dock, where the open panels sit. */
    .experience-notice {
        position: absolute;
        z-index: 7;
        left: 50%;
        bottom: ${aboveDockBottom};
        transform: translateX(-50%);
        width: max-content;
        max-width: min(390px, calc(100% - 32px));
        pointer-events: auto;
    }
    .experience-notice > [role="alert"] {
        background: #14161be6;
    }
    /* The parent lobby puts its party conversation in this same spot. */
    html[data-party-chat-open] & .experience-chat {
        display: none;
    }
    @media (max-width: 680px) {
        > header {
            margin: 0 ${phoneHeaderRight} 0 ${phoneHeaderLeft};
        }
    }
`;
