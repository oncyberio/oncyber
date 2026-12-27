import { chatPresence } from "@features/social/chatPresence";
import { useChatUnread } from "@features/social/chatUnread";
import { claimPad } from "@features/controller/pagePad";
import { useWorldButton } from "@features/controller/useWorldButton";
import {
    SPACE_EMOTE_KEYS,
    useOncyberMenuOpen,
    usePins,
} from "@features/oncyber-menu/menuPlace";
import { passwordRefusalMessage } from "@components/_3DExhibit-v2/utils/gating";
import { goToExperience } from "@utils/experienceNavigation";
import { requestLobbyPartyTravel } from "@utils/lobbyDestinationBridge";
import {
    askTravelChoice,
    asksTravelChoice,
    clearTravelChoice,
} from "@features/social/TravelChoice";
import React, { useEffect, useRef, useState } from "react";
import { useVrm } from "@components/context/VrmContext";
import { worldDocument } from "@features/worlds/worldDocument";
import {
    AVATAR_KIND,
    AVATAR_PICKER_KIND,
    readAvatarMessage,
} from "@features/avatar-picker/pageAvatar";
import { flushSync } from "react-dom";
import { useRouter } from "next/router";
import dynamic from "next/dynamic";
import styled, { createGlobalStyle } from "styled-components";
import { readVoiceDebug } from "@utils/voiceChat/levels";
import { useMultiplayer } from "@components/_3DExhibit-v2/context/MultiplayerProvider";
import {
    connectionRecovery,
    isEndReason,
    type MultiplayerConnection,
} from "@components/_3DExhibit-v2/context/multiplayerConnection";
import { useWorld } from "@components/_3DExhibit-v2/hooks/useWorld";
import {
    Mode,
    usePanel,
} from "@components/_3DExhibit-v2/ui/ControlPanel/context/PanelProvider";
import type { SpacePanel } from "@components/_3DExhibit-v2/ui/ControlPanel/context/spacePanelMachine";
import { EMOTES } from "@components/_3DExhibit-v2/three/factory/player/instanceavatarvrm/constants";
import { showPrompt } from "@components/Dialogs";
import { useMediaQuery } from "@components/hooks/useMediaQuery";
import { nativePhoneControlsQuery, sharedRowQuery } from "./experienceChrome";
import AdminControlsPanel, { ADMIN_CONTROLS } from "./AdminControlsPanel";
import EmotePanel from "@features/lobby/EmotePanel";
import {
    DockMoreAction as MoreAction,
    DockMoreClose as MoreClose,
    DockMoreBody as MoreBody,
    DockMoreGroup as MoreGroup,
    DockMorePanel as MorePanel,
    DockMoreTop as MoreTop,
    useMoreFocus,
} from "./DockMorePanel";
import LobbyExplorePanel from "@features/lobby/LobbyExplorePanel";
import {
    TRAVEL_ALL_COMMAND,
    TRAVEL_ALL_LEAD_MS,
    TRAVEL_ALL_OWN_EVENT,
    travelDestinationOf,
    type TravelDestination,
} from "@features/social/travelAll";
import SpaceTravelAll from "./SpaceTravelAll";
import type { LobbyDestination } from "@features/lobby/sceneTypes";
import NativeVisitorPanel, { nativePanelTitles } from "./NativeVisitorPanel";
import SpaceOnScreenPeople from "./SpaceOnScreenPeople";
import { spaceKind } from "./spaceKind";
import {
    offersAiSidebar,
    setWorldScripts,
    useWorldScripts,
    WORLD_SCRIPTS_ENABLED,
} from "@features/world-scripts/store";
import ExperienceShell, {
    ExperienceIcon,
    ExperienceShellAction,
    ExperienceShellProps,
} from "./ExperienceShell";
import { AboveDock } from "./WorldControls";

/**
 * Why the visitor is offline, for each way a connection can end. The action
 * that goes with it comes from `connectionRecovery`.
 */
const OFFLINE_REASON: Partial<Record<MultiplayerConnection, string>> = {
    failed: "Couldn’t connect.",
    lost: "Connection lost.",
    removed: "The owner removed you from this world.",
    "password-changed": "The password changed. Enter the new one.",
    inactive: "You were away for a while.",
};

// How long a notice above the dock stays when nothing else clears it.
const NOTICE_MS = 8000;

// The lobby's avatar picker and People panel, each loaded the first time a
// visitor opens it.
const SpaceAvatarPicker = dynamic(() => import("./SpaceAvatarPicker"), {
    ssr: false,
});
const SpacePeoplePanel = dynamic(() => import("./SpacePeoplePanel"), {
    ssr: false,
});

// The voice level readout, for tuning who counts as speaking. Loaded only
// for a visit whose URL has `?voiceDebug`; every other visit never fetches it.
const VoiceLevelDebug = dynamic(
    () => import("@utils/voiceChat/VoiceLevelDebug"),
    { ssr: false }
);

/** Adapt native gallery controls without replacing its engine, panels or admission. */
export default function NativeExperienceChrome({
    exhibit,
    children,
    mobile = false,
    onEmote,
}: {
    exhibit: {
        id?: string;
        info?: { headline?: string; room?: string; tags?: string[] };
    };
    children?: React.ReactNode;
    mobile?: boolean;
    onEmote?: (index: number, name: string) => Promise<void> | void;
}) {
    const router = useRouter();
    // Where an open chat and a panel in the middle don't both fit.
    const narrow = useMediaQuery(sharedRowQuery);
    const phoneControls = useMediaQuery(nativePhoneControlsQuery);
    const world = useWorld();
    const {
        voice,
        room,
        chat,
        onConnect,
        connection,
        rejoin,
        enterPassword,
        MultiplayerService,
    } = useMultiplayer();
    const {
        currentTab,
        setCurrentTab,
        spacePanel,
        dispatchSpacePanel,
        selectedMode,
        settings,
        handleSettings,
        addTogglerRef,
        setActiveProfileTab,
    } = usePanel();
    // One value says which panel is open, so opening one closes the others.
    const worldScripts = useWorldScripts();
    const emotesOpen = spacePanel === "emotes";
    // Over-world layers (a world script's HUD) step aside while a panel is
    // open: they sit above this interface and would show through its glass.
    useEffect(() => {
        const root = document.documentElement;
        root.toggleAttribute("data-space-panel", !!spacePanel);
        return () => root.removeAttribute("data-space-panel");
    }, [spacePanel]);
    const moreOpen = spacePanel === "more";
    const adminOpen = spacePanel === "admin";
    const [adminReturn, setAdminReturn] = useState<
        "users" | "voiceRequests" | null
    >(null);
    const focusOnReturn = useMoreFocus(moreOpen, "native-more-options");
    const searchOpen = spacePanel === "search";
    const avatarsOpen = spacePanel === "avatars";
    const peopleOpen = spacePanel === "people";
    const setDockPanel =
        (panel: "avatars" | "emotes" | "people" | "more" | "search") =>
        (open: boolean) =>
            dispatchSpacePanel(
                open ? { type: "open", panel } : { type: "close", panel }
            );
    const setEmotesOpen = setDockPanel("emotes");
    const setMoreOpen = setDockPanel("more");
    const setSearchOpen = setDockPanel("search");
    const setAvatarsOpen = setDockPanel("avatars");
    const setPeopleOpen = setDockPanel("people");
    // Stays mounted after the first open so the query and results survive.
    useEffect(() => claimPad(), []);
    const [searchMounted, setSearchMounted] = useState(false);
    const searchButton = useRef<HTMLButtonElement>(null);
    const searchPanel = useRef<HTMLDivElement>(null);
    const restoreSearchFocus = useRef(false);
    const emoteButton = useRef<HTMLButtonElement>(null);
    const avatarButton = useRef<HTMLButtonElement>(null);
    const moreButton = useRef<HTMLButtonElement>(null);
    const chatButton = useRef<HTMLButtonElement>(null);
    const emotePanel = useRef<HTMLElement>(null);
    const restoreEmoteFocus = useRef(false);
    const morePanel = useRef<HTMLDivElement>(null);
    const closeEmotes = () => {
        restoreEmoteFocus.current = true;
        setEmotesOpen(false);
    };
    useEffect(() => {
        if (!emotesOpen && restoreEmoteFocus.current) {
            restoreEmoteFocus.current = false;
            emoteButton.current?.focus();
        }
    }, [emotesOpen]);
    const makeRoom = () => {
        if (!narrow) return;
        chat.setIsChatOpen(false);
        chat.setIsTyping(false);
    };
    useEffect(() => {
        if (narrow && chat.isChatOpen) dispatchSpacePanel({ type: "close" });
    }, [narrow, chat.isChatOpen]);
    const menuOpen = useOncyberMenuOpen();
    useEffect(() => {
        if (menuOpen) dispatchSpacePanel({ type: "close" });
    }, [menuOpen]);
    const emotesPad = useWorldButton("button-y");
    const searchPad = useWorldButton("button-select");
    // The AI sidebar takes the side a panel would: opened here, from the
    // studio, or by the page around a framed world.
    useEffect(() => {
        if (!worldScripts.panelOpen) return;
        makeRoom();
        dispatchSpacePanel({ type: "close" });
    }, [worldScripts.panelOpen]);
    // Search, opened by a moderator to choose where everyone goes.
    const [searchForEveryone, setSearchForEveryone] = useState(false);
    useEffect(() => {
        if (!searchOpen) setSearchForEveryone(false);
    }, [searchOpen]);
    const openSearchForEveryone = () => {
        openSearch();
        setSearchForEveryone(true);
    };
    const openSearch = () => {
        makeRoom();
        document.exitPointerLock?.();
        setSearchMounted(true);
        dispatchSpacePanel({ type: "open", panel: "search" });
    };
    const closeSearch = () => {
        // The dock is hidden while search is open; focus it once it returns.
        restoreSearchFocus.current = true;
        setSearchOpen(false);
    };
    useEffect(() => {
        if (!searchOpen && restoreSearchFocus.current) {
            restoreSearchFocus.current = false;
            searchButton.current?.focus();
        }
    }, [searchOpen]);
    // A moderator travelling from a room with people in it is asked first:
    // take everyone, or go alone (TravelChoice).
    const travelOthers = Math.max(0, (room.numOfUsers || 0) - 1);
    const travelEveryone = (
        destination: LobbyDestination,
        everyone: TravelDestination
    ) => {
        MultiplayerService.current?.sendCommand(TRAVEL_ALL_COMMAND, {
            destination: everyone,
        });
        // The moderator counts down with the room, so every trip starts
        // together (SpaceTravelAll answers by cancelling the event).
        // Unanswered, they go along once the room has the message.
        const counting = !window.dispatchEvent(
            new CustomEvent(TRAVEL_ALL_OWN_EVENT, {
                detail: everyone,
                cancelable: true,
            })
        );
        if (!counting)
            setTimeout(
                () =>
                    goToExperience(destination.href, (href) =>
                        router.push(href)
                    ),
                TRAVEL_ALL_LEAD_MS
            );
    };
    const travelAlone = (destination: LobbyDestination) => {
        // In a party, the lobby takes the trip and asks the party along.
        if (requestLobbyPartyTravel(destination)) return;
        goToExperience(destination.href, (href) => router.push(href));
    };
    // A question left in the chat goes when this room does.
    useEffect(() => clearTravelChoice, []);
    const selectDestination = (destination: LobbyDestination) => {
        setSearchOpen(false);
        clearTravelChoice();
        const everyone = room.isMod ? travelDestinationOf(destination) : null;
        if (searchForEveryone && everyone)
            return travelEveryone(destination, everyone);
        if (
            asksTravelChoice({
                moderator: !!room.isMod,
                others: travelOthers,
                destination: everyone,
                forEveryone: searchForEveryone,
            })
        ) {
            return askTravelChoice({
                destination: everyone,
                others: travelOthers,
                onEveryone: () => travelEveryone(destination, everyone),
                onAlone: () => travelAlone(destination),
            });
        }
        travelAlone(destination);
    };
    useEffect(() => {
        if (!searchOpen) return;
        const dismiss = (event: PointerEvent) => {
            const target = event.target as Node;
            if (
                [searchPanel, searchButton].some((ref) =>
                    ref.current?.contains(target)
                )
            )
                return;
            setSearchOpen(false);
        };
        document.addEventListener("pointerdown", dismiss);
        return () => document.removeEventListener("pointerdown", dismiss);
    }, [searchOpen]);
    useEffect(() => {
        if (!peopleOpen) return;
        const dismiss = (event: PointerEvent) => {
            const target = event.target as Element | null;
            if (target?.closest?.("#lobby-people, [data-people-on-screen]"))
                return;
            setPeopleOpen(false);
        };
        document.addEventListener("pointerdown", dismiss);
        return () => document.removeEventListener("pointerdown", dismiss);
    }, [peopleOpen]);
    // Why the last voice or sharing request could not be sent, said above
    // the dock (docs/feedback.md). It goes on the next dock action, when a
    // moderator arrives, or after a while.
    const [notice, setNotice] = useState("");
    const hasModerator = chat.admins?.length > 0;
    useEffect(() => {
        if (hasModerator) setNotice("");
    }, [hasModerator]);
    useEffect(() => {
        if (!notice) return;
        const timer = setTimeout(() => setNotice(""), NOTICE_MS);
        return () => clearTimeout(timer);
    }, [notice]);
    // Read after the first render, so the server and the browser agree.
    const [voiceDebug, setVoiceDebug] = useState(false);
    useEffect(() => {
        setVoiceDebug(readVoiceDebug(window.location.search) != null);
    }, []);
    const multiplayer = selectedMode === Mode.MULTIPLAYER;
    const canModerate = multiplayer && room.isMod;
    const chatOpen = !!chat.isChatOpen;
    const unread = useChatUnread();
    const place = {
        id: exhibit.id ?? "",
        kind: spaceKind(exhibit.info),
        emoteKeys: SPACE_EMOTE_KEYS,
    };
    const pin = usePins(place);
    // U also opens the visitor list for non-moderators. Only the queue
    // is restricted. Each row updates its actions when the role changes.
    const hideQueue = currentTab === "voiceRequests" && !canModerate;
    const panelTitle =
        currentTab === "users" && !canModerate
            ? "People"
            : nativePanelTitles[currentTab];
    const requestCount = voice?.voiceRequests?.length;
    useEffect(() => {
        if (hideQueue) setCurrentTab("");
        if (adminOpen && !canModerate)
            dispatchSpacePanel({ type: "close", panel: "admin" });
        if (!canModerate || (!adminOpen && currentTab !== adminReturn))
            setAdminReturn(null);
    }, [
        hideQueue,
        setCurrentTab,
        adminOpen,
        canModerate,
        currentTab,
        adminReturn,
        dispatchSpacePanel,
    ]);
    // The prompt stays open across renders: it calls the latest one.
    const submitPassword = useRef(enterPassword);
    submitPassword.current = enterPassword;
    const askPassword = () => {
        document.exitPointerLock?.();
        void showPrompt({
            type: "password",
            message: OFFLINE_REASON["password-changed"],
            onSubmit: async (value) => {
                const refused = await submitPassword.current(value);
                if (refused)
                    throw new Error(
                        refused === "password-error" ||
                        refused === "too-many-attempts-error"
                            ? passwordRefusalMessage(refused)
                            : "Couldn’t check the password. Try again."
                    );
            },
        });
    };
    const recovery = connectionRecovery(connection);
    const offline = OFFLINE_REASON[connection];
    // Solo has no connection, and "idle" has not tried one: say nothing
    // there rather than a false "offline". An ending the visitor did not
    // choose is explained in any mode: being away leaves the panel in solo.
    const presence: ExperienceShellProps["connection"] =
        !multiplayer && !isEndReason(connection)
            ? undefined
            : connection === "connected"
            ? { state: "connected", count: Math.max(1, room.numOfUsers || 0) }
            : connection === "connecting"
            ? { state: "connecting" }
            : offline
            ? {
                  state: "offline",
                  reason: offline,
                  action:
                      recovery === "password"
                          ? { label: "Enter password", onClick: askPassword }
                          : recovery === "rejoin"
                          ? {
                                label:
                                    connection === "failed"
                                        ? "Try again"
                                        : "Rejoin",
                                onClick: () => void rejoin(),
                            }
                          : undefined,
              }
            : undefined;
    const micOn =
        voice?.voiceState?.type === "enabled" &&
        !voice.voiceState.state.isMuted;
    // The avatar the visitor chose in the page's picker: worn here.
    const { wearVrm, activeVrm } = useVrm();
    useEffect(
        () =>
            worldDocument()?.listen((kind, data) => {
                if (kind !== AVATAR_KIND) return;
                const avatar = readAvatarMessage(data, window.location.origin);
                if (avatar) wearVrm(avatar);
            }),
        []
    );
    const toggleTab = (panel: Exclude<SpacePanel, "">) => {
        makeRoom();
        document.exitPointerLock?.();
        // In the site's frame the avatar picker is the page's: it holds
        // the account whose avatars are listed and where the choice is
        // saved. The page tells this space what was chosen (below).
        const framed = panel === "avatars" ? worldDocument() : null;
        if (framed)
            return framed.send(AVATAR_PICKER_KIND, {
                // What this space has on now, so the picker opens on it.
                avatarId: activeVrm?.id,
            });
        dispatchSpacePanel({ type: "toggle", panel });
    };
    const openAdminTool = (tab: "users" | "voiceRequests") => {
        setAdminReturn(tab);
        toggleTab(tab);
    };
    const closeMore = () => {
        setMoreOpen(false);
        moreButton.current?.focus();
    };
    useEffect(() => {
        if (!emotesOpen && !moreOpen) return;
        const close = (event: KeyboardEvent) => {
            if (
                event.key !== "Escape" ||
                event.isComposing ||
                event.defaultPrevented
            )
                return;
            event.preventDefault();
            if (emotesOpen) closeEmotes();
            else closeMore();
        };
        const dismiss = (event: PointerEvent) => {
            const target = event.target as Node;
            if (
                [morePanel, emotePanel, moreButton, emoteButton].some((ref) =>
                    ref.current?.contains(target)
                )
            )
                return;
            dispatchSpacePanel({
                type: "close",
                panel: emotesOpen ? "emotes" : "more",
            });
        };
        window.addEventListener("keydown", close);
        document.addEventListener("pointerdown", dismiss);
        return () => {
            window.removeEventListener("keydown", close);
            document.removeEventListener("pointerdown", dismiss);
        };
    }, [emotesOpen, moreOpen]);
    const togglePeople = () => {
        makeRoom();
        setPeopleOpen(!peopleOpen);
    };
    const actions: ExperienceShellAction[] = [
        {
            id: "voice",
            label: !multiplayer
                ? "Voice is available in Multiplayer mode"
                : voice?.voiceState?.type === "pending"
                ? "Request sent · Cancel"
                : voice?.voiceState?.type === "disabled"
                ? "Request to speak"
                : micOn
                ? "Mute microphone"
                : "Enable microphone",
            icon: multiplayer && micOn ? "mic" : "mic-off",
            active: multiplayer && micOn,
            // Cmd or Ctrl with M; M on its own is the world's.
            shortcut: "KeyM",
            disabled: !multiplayer || !voice || voice.loading,
            onClick: () => {
                if (!multiplayer || !voice) return;
                if (voice.voiceState.type === "disabled") {
                    if (!chat.admins.length) {
                        setNotice(
                            "No moderator is available to allow voice right now."
                        );
                        return;
                    }
                    void voice.requestVoicePermission("mic");
                } else if (voice.voiceState.type === "pending")
                    void voice.cancelVoicePermissionRequest();
                else if (voice.voiceState.type === "enabled")
                    void voice.toggleMuted();
            },
        },
        ...(multiplayer
            ? [
                  {
                      id: "chat",
                      presence: chatPresence(
                          {
                              sessionId: room.sessionId,
                              players: (chat.users || []).map((user) => ({
                                  id: user.sessionId,
                                  name: user.userData?.username || "Visitor",
                                  avatar: user.userData?.avatar,
                              })),
                              status:
                                  chat.active === false
                                      ? "offline"
                                      : "connected",
                          },
                          room.numOfUsers || 0,
                          3
                      ),
                      unread,
                      label: chatOpen ? "Close chat" : "Open chat",
                      icon: "message-circle",
                      keys: chatOpen ? undefined : { keyboard: "Enter" },
                      expanded: chatOpen,
                      controls: "native-room-chat",
                      disabled: chat.active === false,
                      buttonRef: chatButton,
                      onClick: () => {
                          document.exitPointerLock?.();
                          // Commit before focusing so iOS opens its keyboard in this tap.
                          flushSync(() => {
                              if (narrow) dispatchSpacePanel({ type: "close" });
                              chat.setIsChatDisplayed(true);
                              chat.setIsChatOpen(!chatOpen);
                              if (chatOpen) chat.setIsTyping(false);
                          });
                          if (!chatOpen)
                              document
                                  .querySelector<HTMLInputElement>(
                                      ".chat-container input"
                                  )
                                  ?.focus();
                      },
                  },
              ]
            : []),
        {
            id: "avatar",
            label: phoneControls && avatarsOpen ? "Close avatars" : "Avatars",
            icon: phoneControls && avatarsOpen ? "x" : "user",
            active: avatarsOpen,
            expanded: avatarsOpen,
            buttonRef: avatarButton,
            onClick: () => toggleTab("avatars"),
        },
        {
            id: "emotes",
            label: phoneControls && emotesOpen ? "Close animations" : "Emotes",
            icon: phoneControls && emotesOpen ? "x" : "smile",
            active: emotesOpen,
            expanded: emotesOpen,
            controls: "native-emotes",
            keys: { pad: emotesPad },
            buttonRef: emoteButton,
            onClick: () => {
                makeRoom();
                document.exitPointerLock?.();
                dispatchSpacePanel({ type: "toggle", panel: "emotes" });
            },
        },
        ...(multiplayer
            ? [
                  {
                      // Who is here, and everything there is to do with
                      // them. A pin keeps the list alone on the screen.
                      id: "people",
                      label: "People",
                      icon: "users",
                      expanded: peopleOpen,
                      // Agrees with the line under the title: a count only
                      // while connected, a dash as in the lobby otherwise.
                      badge: !presence
                          ? room.numOfUsers
                          : presence.state === "connected"
                          ? presence.count
                          : "—",
                      onClick: togglePeople,
                  },
              ]
            : []),
        {
            id: "search",
            label: "Search worlds",
            icon: "search",
            active: searchOpen,
            expanded: searchOpen,
            controls: "lobby-explore",
            keys: { pad: searchPad },
            buttonRef: searchButton,
            onClick: () => (searchOpen ? closeSearch() : openSearch()),
        },
        // The owner's and editors' AI sidebar (docs/world-scripts.md).
        ...(WORLD_SCRIPTS_ENABLED && offersAiSidebar(worldScripts)
            ? [
                  {
                      id: "ai",
                      label: worldScripts.panelOpen
                          ? "Close AI"
                          : "Build with AI",
                      icon: "multi-star",
                      active: worldScripts.panelOpen,
                      expanded: worldScripts.panelOpen,
                      onClick: () => {
                          document.exitPointerLock?.();
                          setWorldScripts({
                              panelOpen: !worldScripts.panelOpen,
                          });
                      },
                  },
              ]
            : []),
        // These two are only ever in the Start screen.
        {
            id: "settings",
            label: "Space settings",
            onClick: () => toggleTab("settings"),
        },
        ...(canModerate
            ? [
                  {
                      id: "admin",
                      label: ADMIN_CONTROLS,
                      onClick: () => toggleTab("admin"),
                  },
              ]
            : []),
        {
            id: "more",
            label: phoneControls && moreOpen ? "Close More" : "More",
            icon: phoneControls && moreOpen ? "x" : "dashboard",
            active: moreOpen,
            expanded: moreOpen,
            controls: "native-more-options",
            buttonRef: moreButton,
            onClick: () => {
                makeRoom();
                document.exitPointerLock?.();
                dispatchSpacePanel({ type: "toggle", panel: "more" });
            },
        },
    ];
    return (
        <NativeChromeFrame
            data-machine="space-panel"
            data-state={spacePanel || "none"}
            data-avatars-open={avatarsOpen || undefined}
        >
            <ExperienceShell
                title={exhibit.info?.headline || "Untitled world"}
                spaceId={exhibit.id}
                onTitleClick={() => {
                    makeRoom();
                    dispatchSpacePanel({ type: "close" });
                }}
                onExit={() => void router.push("/")}
                menu={place}
                connection={presence}
                connectionState={connection}
                onConnected={onConnect}
                lookHint
                notice={notice ? { message: notice } : undefined}
                // Search and the avatar picker own the bottom of the screen.
                dockAway={searchOpen || avatarsOpen}
                actions={actions.map((action) => ({
                    ...action,
                    // Any other step replaces the old message.
                    onClick: () => {
                        setNotice("");
                        action.onClick();
                    },
                    buttonRef:
                        action.buttonRef ||
                        ((element) =>
                            addTogglerRef(`visitor-${action.id}`, element)),
                }))}
            >
                {adminOpen && canModerate && (
                    <AdminControlsPanel
                        returnFocusRef={moreButton}
                        initialAction={
                            adminReturn
                                ? nativePanelTitles[adminReturn]
                                : undefined
                        }
                        onClose={() =>
                            dispatchSpacePanel({
                                type: "close",
                                panel: "admin",
                            })
                        }
                        onBack={() => {
                            focusOnReturn(ADMIN_CONTROLS);
                            setMoreOpen(true);
                        }}
                        actions={[
                            {
                                label: nativePanelTitles.users,
                                icon: "users",
                                onClick: () => openAdminTool("users"),
                            },
                            {
                                label: nativePanelTitles.voiceRequests,
                                icon: "mic",
                                count: requestCount,
                                onClick: () => openAdminTool("voiceRequests"),
                            },
                        ]}
                    />
                )}
                {children &&
                    !hideQueue &&
                    [
                        "explore",
                        "audioSharing",
                        "select-media-placeholder",
                        "feedback",
                        "report",
                        "dashboard",
                        "settings",
                        "users",
                        "voiceRequests",
                    ].includes(currentTab) && (
                        <NativeVisitorPanel
                            key={currentTab}
                            className="visitor-native-panel"
                            title={panelTitle || "Space options"}
                            returnFocusRef={moreButton}
                            // A report or feedback being written is not
                            // thrown away by a stray click on the world.
                            closeOnClickAway={
                                !["feedback", "report"].includes(currentTab)
                            }
                            onClose={() => setCurrentTab("")}
                            backLabel={
                                adminReturn === currentTab && canModerate
                                    ? "Back to Admin controls"
                                    : undefined
                            }
                            onBack={() => {
                                if (adminReturn === currentTab && canModerate) {
                                    toggleTab("admin");
                                    return;
                                }
                                focusOnReturn(panelTitle);
                                setCurrentTab("");
                                setMoreOpen(true);
                            }}
                        >
                            {children}
                        </NativeVisitorPanel>
                    )}
                {/* Someone picked in the space: the person sidebar. */}
                {currentTab === "profile-explore" && children}
                {emotesOpen && (
                    <AboveDock>
                        <EmotePanel
                            id="native-emotes"
                            pin={pin("emotes")}
                            mobile={phoneControls}
                            items={EMOTES}
                            panelRef={emotePanel}
                            returnFocusRef={emoteButton}
                            onClose={closeEmotes}
                            onStop={() => {
                                world.current?.playEmote(-1);
                                closeEmotes();
                            }}
                            onSelect={async (index, name) => {
                                if (onEmote) await onEmote(index, name);
                                else {
                                    if (settings.camera !== "third_person")
                                        await handleSettings(
                                            "camera",
                                            "third_person"
                                        );
                                    world.current?.playEmote(index);
                                }
                                closeEmotes();
                            }}
                        />
                    </AboveDock>
                )}
                {avatarsOpen && (
                    <SpaceAvatarPicker
                        onClose={() => {
                            setAvatarsOpen(false);
                            requestAnimationFrame(() =>
                                avatarButton.current?.focus()
                            );
                        }}
                    />
                )}
                {multiplayer && (
                    <SpaceOnScreenPeople
                        on={pin("people").on}
                        onOpen={togglePeople}
                        onTakeOff={pin("people").turn}
                    />
                )}
                {peopleOpen && (
                    <SpacePeoplePanel
                        status={connection}
                        pin={pin("people")}
                        onClose={() => setPeopleOpen(false)}
                        onTravelAll={openSearchForEveryone}
                    />
                )}
                {multiplayer && <SpaceTravelAll />}
                {voiceDebug && (
                    <VoiceLevelDebug voiceService={voice?.voiceService} />
                )}
                {(searchOpen || avatarsOpen) && <HideSearchObstructions />}
                {searchMounted && (
                    <SearchPanelPosition
                        ref={searchPanel}
                        data-active={searchOpen || undefined}
                    >
                        <LobbyExplorePanel
                            active={searchOpen}
                            context="space"
                            cards={[]}
                            heading={
                                searchForEveryone
                                    ? "Take everyone to another world"
                                    : undefined
                            }
                            onClose={closeSearch}
                            onSelect={selectDestination}
                        />
                    </SearchPanelPosition>
                )}
                {moreOpen && (
                    <MorePanel
                        id="native-more-options"
                        aria-label="More options"
                        ref={morePanel}
                        onWheel={(event) => event.stopPropagation()}
                        onTouchMove={(event) => event.stopPropagation()}
                        onPointerDown={(event) => event.stopPropagation()}
                        onMouseDown={(event) => event.stopPropagation()}
                    >
                        <MoreClose onClose={closeMore} />
                        <MoreBody>
                            <MoreTop
                                close={closeMore}
                                items={[
                                    {
                                        art: "gear",
                                        label: "Settings",
                                        onClick: () => toggleTab("settings"),
                                    },
                                    {
                                        art: "avatar",
                                        label: "Avatar settings",
                                        onClick() {
                                            setActiveProfileTab("profile");
                                            toggleTab("profile");
                                        },
                                    },
                                ]}
                            />
                            <MoreGroup name="This space" tone="main">
                                {!mobile && (
                                    <MoreAction
                                        label="Space controls"
                                        onClick={() => toggleTab("dashboard")}
                                    />
                                )}
                                <MoreAction
                                    label="Take a photo"
                                    onClick={() => {
                                        setMoreOpen(false);
                                        world.current?.takeScreenshot({
                                            color: null,
                                            download: true,
                                        });
                                    }}
                                />
                                {multiplayer &&
                                    !mobile &&
                                    typeof navigator !== "undefined" &&
                                    typeof navigator.mediaDevices
                                        ?.getDisplayMedia === "function" && (
                                        <MoreAction
                                            label={
                                                voice.voiceState.type ===
                                                    "enabled" &&
                                                voice.voiceState.state.isPlaying
                                                    ? "Stop sharing"
                                                    : "Share screen or audio"
                                            }
                                            disabled={
                                                voice.loading ||
                                                voice.voiceState.type ===
                                                    "pending"
                                            }
                                            onClick={() => {
                                                if (
                                                    voice.voiceState.type ===
                                                    "disabled"
                                                ) {
                                                    if (!chat.admins.length) {
                                                        // Said above the
                                                        // dock, where More
                                                        // was opened.
                                                        setMoreOpen(false);
                                                        setNotice(
                                                            "No moderator is available to allow sharing right now."
                                                        );
                                                        return;
                                                    }
                                                    void voice.requestVoicePermission(
                                                        "broadcast"
                                                    );
                                                    setMoreOpen(false);
                                                } else if (
                                                    voice.voiceState.type ===
                                                    "enabled"
                                                ) {
                                                    if (
                                                        voice.voiceState.state
                                                            .isPlaying
                                                    ) {
                                                        void voice.togglePlaying(
                                                            false
                                                        );
                                                        setMoreOpen(false);
                                                    } else
                                                        toggleTab(
                                                            "audioSharing"
                                                        );
                                                }
                                            }}
                                        />
                                    )}
                                {multiplayer &&
                                    !mobile &&
                                    voice.voiceState.type === "enabled" &&
                                    voice.voiceState.state.videoStreamState
                                        ?.hasVideo && (
                                        <MoreAction
                                            label="Choose screen display"
                                            onClick={() =>
                                                toggleTab(
                                                    "select-media-placeholder"
                                                )
                                            }
                                        />
                                    )}
                                {canModerate && (
                                    <MoreAction
                                        icon="shield"
                                        label={
                                            requestCount
                                                ? `${ADMIN_CONTROLS} · ${requestCount}`
                                                : ADMIN_CONTROLS
                                        }
                                        onClick={() => toggleTab("admin")}
                                    />
                                )}
                            </MoreGroup>
                            <MoreGroup tone="quiet">
                                <MoreAction
                                    icon="send"
                                    label="Send feedback"
                                    onClick={() => toggleTab("feedback")}
                                />
                            </MoreGroup>
                        </MoreBody>
                    </MorePanel>
                )}
            </ExperienceShell>
        </NativeChromeFrame>
    );
}

const NativeChromeFrame = styled.div`
    display: contents;
    /* A utility panel (settings, people in this space, ...) stands on the
       dock too, though no dock button is marked as open for it. */
    &:has([data-native-utility-panel]) .experience-tooltip {
        animation: none;
        opacity: 0;
        visibility: hidden;
    }
    /* The avatar picker owns the bottom of the screen, as in the lobby. */
    &[data-avatars-open] .experience-notice {
        visibility: hidden;
        pointer-events: none;
    }
`;

const SearchPanelPosition = styled.div`
    position: absolute;
    left: 0;
    right: 0;
    bottom: max(20px, calc(env(safe-area-inset-bottom) + 8px));
    pointer-events: none;
    &:not([data-active]) {
        visibility: hidden;
        transition: visibility 0s 240ms;
    }
`;

// Search and the avatar picker own the bottom of the viewport; unmounting
// restores normal controls.
const HideSearchObstructions = createGlobalStyle`
    .chat-container,
    [data-game-overlay="movement"],
    .mobile-joystick,
    .jump-btn {
        visibility: hidden;
        pointer-events: none;
    }
`;
