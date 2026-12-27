import styled from "styled-components";
import { clearGlass } from "@features/content-host/clearGlass";
import { lobbyTokens as lobby } from "@styles/tokens";
import { conversationStyles } from "./conversationStyles";
import {
    aboveDockBottom,
    chatPhoneLeft,
    conversationColumn,
    keyboardLift,
    nativeChatBottom,
    nativePhoneControlsQuery,
    nativePhoneRow,
} from "@features/content-host/experienceChrome";

/** Shared conversation placement for the lobby and visiting game worlds. */
const LobbyConversationSurface = styled.div`
    position: absolute;
    z-index: 21;
    ${conversationColumn}
    pointer-events: auto;
    color: #fff;
    font-family: var(--oc-font);
    font-size: 14px;
    ${keyboardLift}
    &[data-hidden] {
        display: none;
    }
    &[data-search] {
        pointer-events: none;
    }
    &[data-search] .chat-composer,
    &[data-search] .chat-view-viewport,
    &[data-search] .destination-group-toggle {
        pointer-events: auto;
    }
    .lobby-chat {
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        max-height: 58vh;
    }
    button {
        font: inherit;
        cursor: pointer;
        color: inherit;
    }
    button:focus-visible {
        outline: 2px solid #ffffff65;
        outline-offset: 2px;
    }
    ${conversationStyles}
    .chat-composer {
        width: 100%;
    }
    .destination-party {
        display: flex;
        align-items: center;
        gap: 8px;
    }
    [data-lobby-mic] {
        ${clearGlass}
        width: ${lobby.chat.disc}px;
        height: ${lobby.chat.disc}px;
        border-radius: 50%;
        display: grid;
        place-items: center;
        flex: none;
        padding: 0;
        border: none;
        pointer-events: auto;
        &[aria-pressed="true"] {
            color: ${lobby.control.dockPressedBorder};
        }
        &:disabled {
            opacity: 0.6;
        }
        > * {
            width: 22px;
            height: 22px;
        }
    }
    .destination-group-toggle {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 11px;
        background: #17191ee8;
        border: 1px solid #ffffff15;
        border-radius: 11px;
        font-size: 12px;
        margin: 5px 0;
    }
    @media (max-width: 550px) {
        .chat-input-bar input {
            font-size: 16px;
        }
        .chat-log {
            max-height: 32vh;
        }
    }
    /* Only the party toggle sits over a destination's own chat. Keep
       the party input mounted for its draft, but out of the tab order. */
    &[data-collapsed] {
        bottom: ${aboveDockBottom};
    }
    &[data-collapsed] .lobby-chat {
        display: none;
    }
    @media ${nativePhoneControlsQuery} {
        left: ${chatPhoneLeft};
        max-width: calc(100% - 32px);
        /* The destination keeps its own buttons below the party. */
        &[data-entered] {
            bottom: calc(
                ${nativeChatBottom} + ${lobby.control.dockTouchSize}px + 12px
            );
        }
        /* Open, the bar takes the whole row. */
        &:not([data-entered]):has(> .lobby-chat[data-open]) {
            ${nativePhoneRow}
        }
    }
`;

export default LobbyConversationSurface;
