import { forwardRef, type ButtonHTMLAttributes } from "react";
import styled, { css } from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import PersonPortrait from "@features/lobby/PersonPortrait";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import { chatBadge, type ChatPresence } from "./chatPresence";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
    open: boolean;
    presence?: ChatPresence;
    home?: boolean;
    unread?: boolean;
};

/** The same left edge in both states. Hosts own placement and focus. */
export const ChatButton = forwardRef<HTMLButtonElement, Props>(
    function ChatButton(
        { open, presence, home, unread, children, ...props },
        ref
    ) {
        const { t } = useCyberTranslation();
        const label = t(open ? "Close chat" : "Open chat");
        const count = presence?.count || 0;
        const title =
            !open && count > 1
                ? t(home ? "{count} online" : "{count} here", { count })
                : "";
        const badge = presence && chatBadge(presence);
        return (
            <Toggle
                type="button"
                ref={ref}
                data-chat-toggle=""
                aria-expanded={open}
                title={title ? label + " · " + title : label}
                aria-label={title ? label + ", " + title : label}
                {...props}
            >
                <span aria-hidden="true" className="chat-symbol">
                    <img
                        src="/brand/oncyber-original.svg"
                        alt=""
                        draggable={false}
                    />
                    <span className="chat-cross" />
                </span>
                {!open && !!presence?.faces.length && (
                    <span className="chat-faces" aria-hidden="true">
                        {presence.faces.map(({ id, name, avatar }) => (
                            <PersonPortrait
                                key={id}
                                name={name}
                                avatar={avatar}
                                size={20}
                            />
                        ))}
                    </span>
                )}
                {!open && badge && (
                    <span className="chat-total" aria-hidden="true">
                        {badge}
                    </span>
                )}
                {!open && unread && (
                    <span
                        className="chat-new"
                        aria-label={t("Unread messages")}
                    />
                )}
                {children}
            </Toggle>
        );
    }
);

export const chatGlass = css`
    background: ${lobby.chat.tint};
    border: 0;
    box-shadow: ${lobby.chat.rim};
    -webkit-backdrop-filter: blur(10px) saturate(1.3);
    backdrop-filter: blur(10px) saturate(1.3);
    &:is(html[data-lean-ui] *) {
        backdrop-filter: none;
        -webkit-backdrop-filter: none;
    }
    @media (prefers-reduced-transparency: reduce), (pointer: coarse) {
        backdrop-filter: none;
        -webkit-backdrop-filter: none;
    }
`;

const Toggle = styled.button`
    &&[data-chat-toggle] {
        ${chatGlass}
        --disc: ${lobby.chat.disc}px;
        @media (max-width: 680px), (pointer: coarse) {
            --disc: ${lobby.chat.touchDisc}px;
        }
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: flex-start;
        box-sizing: border-box;
        flex: none;
        width: max-content;
        height: var(--disc);
        min-height: var(--disc);
        min-width: var(--disc);
        padding: 0;
        margin: 0;
        border-radius: 999px;
        color: ${base.color.white};
        cursor: pointer;
        gap: 0;
        font: ${base.font.weight.medium} 12px / 1 var(--oc-font);
        letter-spacing: normal;
        touch-action: manipulation;
        &::before {
            content: "";
            position: absolute;
            inset: calc((var(--disc) - 44px) / 2) 0;
            min-width: 44px;
        }
        &:focus-visible {
            outline: 2px solid currentColor;
            outline-offset: 3px;
        }
        &:hover {
            background-color: ${lobby.control.hover};
        }
        .chat-symbol {
            width: var(--disc);
            display: grid;
            place-items: center;
            img,
            .chat-cross {
                grid-area: 1/1;
                width: 20px;
                transition: opacity 150ms ease,
                    transform 220ms ${base.motion.ease};
            }
        }
        .chat-cross {
            display: grid;
            place-items: center;
            opacity: 0;
            transform: rotate(-45deg) scale(0.65);
            &::before,
            &::after {
                content: "";
                grid-area: 1/1;
                background: currentColor;
                width: 16px;
                height: 1.5px;
                border-radius: 2px;
                transform: rotate(45deg);
            }
            &::after {
                transform: rotate(-45deg);
            }
        }
        &[aria-expanded="true"] {
            background: none;
            box-shadow: none;
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
            .chat-symbol img {
                opacity: 0;
                transform: scale(0.65);
            }
            .chat-cross {
                opacity: 1;
                transform: none;
            }
        }
        .chat-faces {
            display: flex;
            align-items: center;
            padding-right: 9px;
        }
        .chat-faces > span {
            box-shadow: 0 0 0 1px ${base.color.line.selected};
        }
        .chat-faces > span + span {
            margin-left: -7px;
        }
        .chat-faces:has(+ .chat-total) {
            padding-right: 5px;
        }
        .chat-total {
            padding-right: 10px;
            font-variant-numeric: tabular-nums;
        }
        .chat-new {
            position: absolute;
            top: 1px;
            right: 2px;
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: ${lobby.color.live};
        }
        /* In a six-control phone dock, attach the portraits to the rim. */
        &:is([data-dock-action], .dock-button) {
            justify-content: center;
            .chat-symbol {
                flex: none;
            }
            .chat-faces,
            .chat-total {
                position: absolute;
                right: -3px;
                top: -6px;
                padding: 0;
            }
            .chat-faces:has(+ .chat-total) {
                padding: 0;
            }
            .chat-faces > span {
                width: 16px !important;
                height: 16px !important;
            }
            .chat-total {
                top: auto;
                bottom: -1px;
                border-radius: 12px;
                line-height: 15px;
                font-size: 10px;
                padding-inline: 4px;
                background: ${base.color.frame};
            }
            &[aria-expanded="true"] {
                ${chatGlass}
            }
        }
        @media (prefers-reduced-motion: reduce) {
            .chat-symbol img,
            .chat-symbol .chat-cross {
                transition: none;
            }
        }
    }
`;
