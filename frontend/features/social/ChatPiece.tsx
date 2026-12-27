import React from "react";
import styled from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import type { ExperienceShellAction } from "@features/content-host/ExperienceShell";
import {
    chatBar,
    chatBottom,
    chatLeft,
    chatPhoneLeft,
    experienceDockLabel,
    keyboardLift,
} from "@features/content-host/experienceChrome";
import Shortcut, { type ShortcutProps } from "@features/controller/Shortcut";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import { startScreen as start } from "@styles/tokens/startScreen";
import { useKeyboardLift } from "@utils/browser/keyboardLift";
import ExperienceControlIcon from "@ui/components/ExperienceControlIcon";
import { ChatBubble } from "./ChatBubble";
import type { ChatPresence } from "./chatPresence";
import { useFriendsOnline } from "./friendsOnline";

type Piece = Pick<
    ExperienceShellAction,
    | "label"
    | "active"
    | "disabled"
    | "expanded"
    | "controls"
    | "presence"
    | "micStatus"
    | "unread"
    | "buttonRef"
    | "onClick"
> & {
    /** What presses it, drawn beside its label. */
    keys?: Pick<ShortcutProps, "keyboard" | "pad">;
};

/**
 * The chat and the microphone at the bottom left of every place, always
 * there, in a game too: people are asked to play together. The chat is a
 * speech bubble that shows who of the visitor's friends is online
 * (./ChatBubble); the microphone lies on the world itself, as on Home. The
 * page draws both, also around a framed world, where the microphone is the
 * page's own.
 *
 * The chat's bar opens out of the bubble: the same glass grows to the right
 * from under it (`lead` in features/lobby/LobbyChat), and the microphone
 * goes along to its end. The bubble keeps its place, so a second press
 * closes what the first one opened.
 */
export default function ChatPiece({
    chat,
    mic,
}: {
    /** Left out where nobody can write. */
    chat?: Piece;
    /** Left out where nobody can speak. */
    mic?: Piece;
}) {
    const { t } = useCyberTranslation();
    // It rises with the bar it opens.
    useKeyboardLift();
    const friends = useFriendsOnline();
    if (!chat && !mic) return null;
    const open = !!chat?.expanded;
    const live = !!mic && (mic.micStatus === "live" || !!mic.active);
    const { faces, says } = around(friends, chat?.presence, t);
    return (
        <>
            <Shade data-open={open || undefined} aria-hidden="true" />
            <Bottom
                role="group"
                aria-label={t(
                    chat ? (mic ? "Chat and microphone" : "Chat") : "Microphone"
                )}
                data-chat-piece=""
                data-open={open || undefined}
                data-game-overlay="chat"
                data-game-overlay-edge="bottom"
            >
                {chat && (
                    <span className="chat-piece-item" data-chat="">
                        <Label {...chat} says={open ? "" : says} />
                        <ChatBubble
                            ref={chat.buttonRef}
                            open={open}
                            faces={faces}
                            unread={chat.unread}
                            disabled={chat.disabled}
                            data-dock-action="chat"
                            aria-label={[
                                chat.label,
                                !open && says,
                                !open && chat.unread && t("Unread messages"),
                            ]
                                .filter(Boolean)
                                .join(", ")}
                            aria-controls={chat.controls}
                            aria-keyshortcuts={chat.keys?.keyboard}
                            onClick={chat.onClick}
                        />
                    </span>
                )}
                {mic && (
                    <span className="chat-piece-item">
                        <Label {...mic} />
                        <button
                            type="button"
                            ref={mic.buttonRef}
                            className="chat-mic"
                            data-dock-action="voice"
                            aria-label={mic.label}
                            aria-keyshortcuts={mic.keys?.keyboard}
                            aria-pressed={live}
                            disabled={mic.disabled}
                            onClick={mic.onClick}
                        >
                            <span className="chat-mic-mark">
                                <ExperienceControlIcon
                                    name={live ? "mic" : "mic-off"}
                                    size={start.mic.icon}
                                />
                            </span>
                        </button>
                    </span>
                )}
            </Bottom>
        </>
    );
}

/**
 * Whose faces the bubble shows, friends first, and what its label says about
 * them. A friend who is also here is shown once.
 */
function around(
    friends: ChatPresence["faces"],
    presence: ChatPresence | undefined,
    t: ReturnType<typeof useCyberTranslation>["t"]
) {
    const names = new Set(friends.map(({ name }) => name.toLowerCase()));
    const here = (presence?.faces ?? []).filter(
        ({ name }) => !names.has(name.toLowerCase())
    );
    const count = presence?.count ?? 0;
    return {
        faces: [...friends, ...here],
        says: [
            friends.length &&
                t("{names} online", {
                    names: friends.map(({ name }) => name).join(", "),
                }),
            count > 1 && t("{count} here", { count }),
        ]
            .filter(Boolean)
            .join(" · "),
    };
}

/** The dock's own label, over the button it is about. */
function Label({ label, says, keys }: Piece & { says?: string }) {
    return (
        <span className="chat-piece-label" aria-hidden="true">
            {label}
            {says && <small>{says}</small>}
            <Shortcut {...keys} />
        </span>
    );
}

const { button: size } = start;

/** Under the conversation too, whose lines bring a shadow of their own. */
const Shade = styled.div`
    ${chatBar}
    position: absolute;
    left: 0;
    bottom: 0;
    width: 320px;
    height: 190px;
    background: ${start.shade.chat};
    pointer-events: none;
    /* As far as the microphone goes. */
    &[data-open] {
        width: calc(var(--chat-bar) + 190px);
    }
    /* The menu is dark enough by itself. */
    [data-oncyber-menu] & {
        display: none;
    }
`;

const Bottom = styled.div`
    ${chatBar}
    position: absolute;
    /* Over the chat's bar, which opens out from under the bubble. */
    z-index: 22;
    left: ${chatLeft};
    bottom: ${chatBottom};
    display: inline-flex;
    align-items: center;
    gap: ${start.beside}px;
    height: ${start.bubble.size}px;
    color: ${base.color.white};
    font-family: var(--oc-font);
    pointer-events: none;
    ${keyboardLift}
    button {
        pointer-events: auto;
    }
    .chat-piece-item {
        position: relative;
        display: flex;
        flex: none;
    }
    /* The microphone goes along to the end of the open bar. */
    [data-chat] {
        width: ${start.bubble.size}px;
        transition: width ${start.move}ms ${start.easeOut};
        @media (prefers-reduced-motion: reduce) {
            transition: none;
        }
    }
    &[data-open] [data-chat] {
        width: var(--chat-bar);
    }
    .chat-mic {
        position: relative;
        display: grid;
        place-items: center;
        box-sizing: border-box;
        width: ${size.size}px;
        height: ${size.size}px;
        margin: 0;
        padding: 0;
        border: 0;
        border-radius: 50%;
        color: ${start.mic.ink};
        background: none;
        cursor: pointer;
        touch-action: manipulation;
        transition: background ${base.motion.fast}ms ease,
            color ${base.motion.fast}ms ease;
        /* Around the drawing, which is a mask and would cut its shadow off. */
        .chat-mic-mark {
            filter: ${lobby.clear.bare};
        }
        @media (hover: hover) {
            &:hover:not(:disabled) {
                background: ${base.color.line.default};
            }
        }
        /* Only a live microphone is in colour. */
        &[aria-pressed="true"] {
            color: ${start.mic.live};
            background: ${start.mic.ground};
        }
        &:focus-visible {
            outline: ${base.focus.width}px solid currentColor;
            outline-offset: ${base.focus.offset}px;
        }
        &:disabled {
            cursor: default;
            .chat-mic-mark {
                opacity: 0.45;
            }
        }
    }
    .chat-piece-label {
        ${experienceDockLabel}
        position: absolute;
        z-index: 2;
        bottom: calc(100% + 12px);
        left: 0;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        opacity: 0;
        visibility: hidden;
        small {
            color: ${base.color.secondary};
            font-size: inherit;
        }
        @media (hover: none) {
            display: none;
        }
    }
    /* With the bar open there is a conversation where the labels go. */
    &:not([data-open])
        .chat-piece-item:is(:hover, :has(:focus-visible))
        > .chat-piece-label {
        animation: chat-piece-label 2.6s ease forwards;
    }
    @keyframes chat-piece-label {
        0% {
            opacity: 0;
            visibility: visible;
        }
        6%,
        88% {
            opacity: 1;
            visibility: visible;
        }
        100% {
            opacity: 0;
            visibility: hidden;
        }
    }
    @media (max-width: 680px) {
        left: ${chatPhoneLeft};
    }
    /* The parent lobby puts its party's conversation in this same spot. */
    html[data-party-chat-open] & {
        [data-chat] {
            display: none;
        }
        @media (min-width: 681px) {
            left: calc(${chatLeft} + var(--chat-bar) + ${start.beside}px);
        }
    }
`;
