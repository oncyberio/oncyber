import { UserContext } from "@components/context/UserContext";
import { CHAT_TYPES } from "@components/_3DExhibit-v2/context/hooks/useChat";
import {
    KICK_COMMAND,
    SUMMON_COMMAND,
    useMultiplayer,
} from "@components/_3DExhibit-v2/context/MultiplayerProvider";
import { useWorld } from "@components/_3DExhibit-v2/hooks/useWorld";
import {
    DEFAULT_SUMMON_RADIUS,
    TELEPORT_TO_USER,
} from "@components/_3DExhibit-v2/three/factory/multiplayer/constants";
import { KeyboardEvent, useContext, useLayoutEffect } from "react";
import styled from "styled-components";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import { dockSurface, dockFocus } from "@features/content-host/dockPanelStyles";
import { usePanel } from "../../context/PanelProvider";
import ReactDOM from "react-dom";
import { IS_MOBILE } from "@components/_3DExhibit-v2/three/constants";
import { useCyberTranslation } from "@components/context/I18nContext";
import IconImg from "@ui/components/IconImg";

export default function UserDropdown({
    clickRef,
    dropTargetRef = null,
    addModalTogglerRef,
    sceneContainer,
    user,
    onClose = undefined as (() => void) | undefined,
}) {
    const { chat, room, MultiplayerService } = useMultiplayer();

    const { t } = useCyberTranslation();

    const { setCurrentTab, setSelectedUser } = usePanel();

    const world = useWorld();

    const { user: _user } = useContext(UserContext);

    const { pushMessage } = chat;

    useLayoutEffect(() => {
        const menu = clickRef.current;
        if (!menu) return;
        const place = () => {
            const anchor = dropTargetRef?.current?.getBoundingClientRect();
            const x = anchor?.right ?? user.offset?.x ?? 0;
            const top = anchor?.top ?? user.offset?.y ?? 0;
            const below = (anchor?.bottom ?? top) + 6;
            const y =
                below + menu.offsetHeight < window.innerHeight - 8
                    ? below
                    : top - menu.offsetHeight - 6;
            menu.style.left =
                Math.max(
                    8,
                    Math.min(x, window.innerWidth - 8) - menu.offsetWidth
                ) + "px";
            menu.style.top =
                Math.max(
                    8,
                    Math.min(y, window.innerHeight - menu.offsetHeight - 8)
                ) + "px";
        };
        place();
        if (onClose) focusFirstMenuItem(menu);
        window.addEventListener("resize", place);
        window.addEventListener("scroll", place, true);
        return () => {
            window.removeEventListener("resize", place);
            window.removeEventListener("scroll", place, true);
        };
    }, [clickRef, dropTargetRef, user.sessionId]);

    const { isMod } = room;

    // Our own row (shown in "active mods"): the only action that makes sense
    // is summoning everyone to us — teleport/kick/report to self are no-ops.
    const isSelf = user.sessionId === room.sessionId;

    const isAnon = user?.userData?.username === user?.userData?.walletId;

    function handleTeleport() {
        const response = world.current.handleCommand({
            type: TELEPORT_TO_USER,
            payload: {
                username: user?.userData?.username,

                sessionId: user.sessionId,
            },
        });

        if (!response.success) {
            pushMessage(response.message, CHAT_TYPES.ALERT.label);
        } else {
            setCurrentTab("");

            if (response.summon) {
                pushMessage(
                    t`SUCCESSFULLY_TELEPORTED_TO_SPACE`,
                    CHAT_TYPES.INFO.label
                );
            } else {
                pushMessage(t`SUCCESSFULLY_TELEPORTED`, CHAT_TYPES.INFO.label);
            }
        }
    }

    function handleSummonAll() {
        if (!isMod) return;

        MultiplayerService.current.sendCommand(SUMMON_COMMAND, {
            sessionId: user.sessionId,
            username: user?.userData?.username,
            radius: DEFAULT_SUMMON_RADIUS,
        });

        pushMessage(t`TELEPORT_ALL_SENT`, CHAT_TYPES.INFO.label);

        setCurrentTab("");
    }

    function handleKick() {
        if (isMod) {
            MultiplayerService.current.sendCommand(KICK_COMMAND, {
                userId: user.userId,
            });
        }
    }
    function handleReport() {
        if (IS_MOBILE) {
            chat.setIsChatDisplayed(false);
        }

        setSelectedUser(user);

        setCurrentTab("report");
    }

    function handleOpenProfile() {
        if (IS_MOBILE) {
            chat.setIsChatDisplayed(false);
        }

        setSelectedUser(user);

        setCurrentTab("profile-explore");
    }

    return (
        typeof window !== "undefined" &&
        ReactDOM.createPortal(
            <DropdownWrapper
                ref={(el) => {
                    clickRef.current = el;
                    addModalTogglerRef("menu-dropdown", el);
                }}
                data-person-menu=""
                data-pad-plain=""
                role="menu"
                onKeyDown={menuKeyDown(onClose)}
            >
                {isSelf ? (
                    isMod ? (
                        <DropdownItem
                            icon="users"
                            label={t`TELEPORT_ALL_HERE`}
                            onClick={handleSummonAll}
                        />
                    ) : null
                ) : (
                    <>
                        {!isAnon ? (
                            <DropdownItem
                                icon="user"
                                label={t`PROFILE`}
                                onClick={handleOpenProfile}
                            />
                        ) : null}

                        <DropdownItem
                            icon="navigation-2"
                            label={t`TELEPORT`}
                            onClick={handleTeleport}
                        />

                        {isMod ? (
                            <DropdownItem
                                icon="users"
                                label={t`TELEPORT_ALL_HERE`}
                                onClick={handleSummonAll}
                            />
                        ) : null}

                        {isMod ? (
                            <DropdownItem
                                icon="user-x"
                                label={t`KICK`}
                                onClick={handleKick}
                                danger
                            />
                        ) : null}

                        {_user.id ? (
                            <DropdownItem
                                icon="flag"
                                label={t`REPORT`}
                                onClick={handleReport}
                            />
                        ) : null}
                    </>
                )}
            </DropdownWrapper>,
            sceneContainer?.current || document.body
        )
    );
}

const menuItems = (menu: Element | null) =>
    Array.from(menu?.querySelectorAll<HTMLElement>('[role="menuitem"]') || []);

/** Put the keyboard on a menu's first row. */
export function focusFirstMenuItem(menu: Element | null) {
    menuItems(menu)[0]?.focus({ preventScroll: true });
}

/**
 * A menu's keys (docs/brand: menus): Up and Down move through the rows and
 * wrap, Home and End jump to the ends, Escape and Tab close it. `onClose`
 * closes the menu and returns focus to what opened it.
 */
export function menuKeyDown(onClose?: () => void) {
    return (event: KeyboardEvent<HTMLElement>) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === "Escape" || event.key === "Tab") {
            if (!onClose) return;
            // Escape must not also close the panel the menu belongs to.
            event.preventDefault();
            event.stopPropagation();
            onClose();
            return;
        }
        const items = menuItems(event.currentTarget);
        const index = items.indexOf(document.activeElement as HTMLElement);
        let next: number;
        if (event.key === "ArrowDown") next = (index + 1) % items.length;
        else if (event.key === "ArrowUp")
            next = (index <= 0 ? items.length : index) - 1;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = items.length - 1;
        else return;
        event.preventDefault();
        event.stopPropagation();
        items[next]?.focus();
    };
}

export function DropdownItem({
    icon,
    label,
    onClick,
    danger = false,
}: {
    icon?: string;
    label: string;
    onClick: () => void;
    danger?: boolean;
}) {
    return (
        <li
            className={danger ? "danger" : ""}
            role="menuitem"
            tabIndex={-1}
            onClick={onClick}
            onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                event.stopPropagation();
                onClick();
            }}
        >
            {icon ? (
                <IconImg
                    size={15}
                    name={icon}
                    mode="light"
                    className="item-icon"
                />
            ) : null}
            <span>{label}</span>
        </li>
    );
}

export const DropdownWrapper = styled.ul`
    ${dockSurface}
    position: absolute;
    right: 0;
    top: calc(100% + 4px);
    z-index: 10021;
    pointer-events: auto;
    width: max-content;
    min-width: min(190px, 75vw);
    max-width: min(280px, 85vw);
    max-height: calc(100dvh - 16px);
    overflow: auto;
    overscroll-behavior: contain;
    margin: 0;
    padding: 6px;
    list-style: none;
    border-radius: ${base.radius.card}px;
    &[data-person-menu] {
        position: fixed;
        right: auto;
    }
    & > li {
        display: flex;
        align-items: center;
        gap: 8px;

        min-height: 40px;
        padding: 0 10px;
        box-sizing: border-box;
        border-radius: ${base.radius.control}px;

        font-size: 14px;
        font-weight: 400;
        line-height: 1.3;
        cursor: pointer;
        overflow-wrap: anywhere;
        transition: background ${base.motion.fast}ms ${base.motion.ease};

        & > span {
            flex: 1;
        }

        & .item-icon {
            opacity: 0.7;
            transition: opacity ${base.motion.fast}ms ${base.motion.ease};
        }

        ${dockFocus}

        &:hover,
        &:focus-visible {
            background: ${base.color.line.soft};

            & .item-icon {
                opacity: 1;
            }
        }

        &.danger {
            color: ${lobby.color.micOff};
        }
    }
`;
