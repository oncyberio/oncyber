import { chatGlass } from "@features/social/ChatButton";
import { useHomeFriends } from "./HomeFriends";
import FriendSuggestions from "./FriendSuggestions";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styled, { keyframes } from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import { useIsoLayoutEffect } from "@components/hooks/useIsoLayoutEffect";
import LobbyChat from "@features/lobby/LobbyChat";
import PersonPortrait from "@features/lobby/PersonPortrait";
import { conversationStyles } from "@features/lobby/conversationStyles";
import { lobbyErrorMessage } from "@features/lobby/lobbyErrors";
import {
    baseTokens as base,
    landingTokens,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { consoleCreate } from "@styles/tokens/consoleCreate";
import { useKeyboardLift } from "@utils/browser/keyboardLift";
import type { SocialConnection, SocialMode } from "./SocialSession";
import { directKey, groupKey, latestMessage } from "./SocialThreads";
import { InvitePerson, InviteFailure, useChatParty } from "./PartyInvitations";
import { portraitStage } from "./display";

/** `thread` is asked for once, each time this object is a new one. */
export interface HomeChatState {
    open: boolean;
    thread?: string;
}

interface Props {
    social: SocialConnection;
    /** In the footer, between the round button and the controller. */
    dock: HTMLElement;
    chat?: HomeChatState;
    unread: Record<string, number>;
    openSocial: (mode: SocialMode, thread?: string) => void;
    closeChat: () => void;
    /** The conversation the visitor is reading now, if any. */
    onReading: (thread?: string) => void;
}

// The lobby's chat names a person by their id alone, and the room by null.
const conversation = (thread: string) =>
    thread === "global" ? null : thread.replace(/^direct:/, "");
const threadOf = (id: string) =>
    id === "global" || id.startsWith("group:") ? id : directKey(id);

/**
 * The lobby's own chat, on Home: its newest line above the footer, and the
 * conversations over the screen once the round button opens them. It stays
 * mounted while closed, so a draft is still there.
 */
export default function HomeChat({
    social,
    dock,
    chat,
    unread,
    openSocial,
    closeChat,
    onReading,
}: Props) {
    const { t } = useCyberTranslation();
    useKeyboardLift();
    const open = !!chat?.open;
    const invitations = useChatParty();
    const friends = useHomeFriends();
    const { status, sessionId, messages, groups, groupMessages } = social;
    const connected = status === "connected";
    // With nobody to invite yet, Party shows how to bring a friend. Only
    // asking for a link or explicitly choosing Create party starts one.
    const partyEntry = invitations?.showCreate
        ? "Create party"
        : invitations?.party?.view || groups.length
        ? "Manage party"
        : "Party";
    const input = useRef<HTMLInputElement>(null);
    const switcher = useRef<HTMLButtonElement>(null);
    // Reconnecting is the same visit: it keeps the conversation and drafts.
    const visit = useRef({}).current;

    // Where the chat opens: on what was asked for, else on what waits
    // unread, else on a party that is new here. Otherwise it stays put.
    const [request, setRequest] = useState<{
        id: string | null;
        nonce: number;
    }>();
    const currentThread = useRef<string>();
    const answered = useRef<HomeChatState>();
    const [visited, setVisited] = useState<string[]>([]);
    const fresh = groups.filter(({ id }) => !visited.includes(id)).at(-1)?.id;
    useEffect(() => {
        // A party left behind is a new one if they come back to it.
        setVisited((ids) => {
            const kept = ids.filter((id) => groups.some((g) => g.id === id));
            return kept.length === ids.length ? ids : kept;
        });
    }, [groups]);
    useIsoLayoutEffect(() => {
        if (!open) return;
        const asked = answered.current !== chat;
        answered.current = chat;
        const thread =
            (asked &&
                (chat.thread ??
                    latestMessage(social, (id) => unread[id] > 0)?.thread)) ||
            // Starting a party from a DM must not take its draft into the group.
            (fresh &&
                !currentThread.current?.startsWith("direct:") &&
                groupKey(fresh));
        if (fresh) setVisited(groups.map((group) => group.id));
        if (thread)
            setRequest((last) => ({
                id: conversation(thread),
                nonce: (last?.nonce ?? 0) + 1,
            }));
    }, [chat, fresh]);

    // Closing gives focus back to where it was: a tile, or the round button.
    const opener = useRef<HTMLElement>(null);
    const back = useMemo(
        () => ({
            get current() {
                return opener.current?.isConnected
                    ? opener.current
                    : dock
                          .closest("footer")
                          ?.querySelector<HTMLElement>("[data-console-chat]");
            },
        }),
        [dock]
    );
    useIsoLayoutEffect(() => {
        const active = document.activeElement;
        const inChat = dock.contains(active);
        if (open)
            opener.current =
                active instanceof HTMLElement &&
                active !== document.body &&
                !inChat
                    ? active
                    : null;
        else if (inChat) back.current?.focus({ preventScroll: true });
    }, [open, dock, back]);

    const read = useCallback(
        (id?: string) => {
            currentThread.current = id && threadOf(id);
            onReading(currentThread.current);
        },
        [onReading]
    );
    useEffect(() => () => onReading(undefined), [onReading]);

    const last = useMemo(
        () => (connected ? latestMessage(social) : undefined),
        [connected, groups, messages, sessionId]
    );
    const [peek, setPeek] = useState(false);
    const lastKey = last && JSON.stringify([last.thread, last.message.id]);
    const seen = useRef<string>();
    useEffect(() => {
        const fresh = lastKey && seen.current !== lastKey;
        seen.current = lastKey;
        if (!fresh || open) {
            setPeek(false);
            return;
        }
        setPeek(true);
        const timer = setTimeout(() => setPeek(false), 5000);
        return () => clearTimeout(timer);
    }, [lastKey, open]);
    const offline = !connected && status !== "connecting" && !social.retrying;
    const error = lobbyErrorMessage(social.error, t("You’re offline."));
    // The card says why, and how to come back. The field says it shortly.
    const card = offline && social.stopped !== "removed";
    const reason = card
        ? t("You’re offline.")
        : offline
        ? error
        : connected
        ? ""
        : t(social.retrying ? "Reconnecting…" : "Connecting…");
    return createPortal(
        <>
            {last && (
                <button
                    className="plain last-message"
                    type="button"
                    data-last-message=""
                    hidden={open || !peek}
                    onClick={() => openSocial("chat", last.thread)}
                >
                    <PersonPortrait
                        name={last.message.name}
                        avatar={last.message.avatar}
                        size={20}
                    />
                    <strong>
                        <bdi>
                            {last.message.sessionId === sessionId
                                ? t("You")
                                : last.message.name}
                        </bdi>
                    </strong>
                    <span dir="auto">
                        {last.thread.startsWith("direct:")
                            ? t("Direct message")
                            : last.message.text}
                    </span>
                </button>
            )}
            <Bar
                data-home-chat=""
                data-open={open || undefined}
                data-offline={card || undefined}
            >
                <LobbyChat
                    layout="home"
                    suggestions={
                        friends?.suggestions.people.length ? (
                            <FriendSuggestions {...friends} compact />
                        ) : null
                    }
                    social={{ ...social, visit }}
                    open={open}
                    hidden={!open}
                    onOpenChange={(next) => {
                        if (next === open) return;
                        if (next) openSocial("chat");
                        else closeChat();
                    }}
                    inputRef={input}
                    buttonRef={switcher}
                    returnFocusRef={back}
                    directRequest={request}
                    directActions={(id) => (
                        <>
                            <InvitePerson id={id} />
                            <InviteFailure id={id} />
                        </>
                    )}
                    onReading={read}
                    disabledReason={reason}
                    groupConversations={
                        social.groupsSupported
                            ? {
                                  groups,
                                  messages: groupMessages || [],
                                  onSelect: () => {},
                                  entryLabel: t(partyEntry),
                                  onCreate: () => {
                                      if (invitations?.showCreate)
                                          void invitations.actions.ask(
                                              "new-party",
                                              () => invitations.actions.party()
                                          );
                                      openSocial("party");
                                  },
                                  onManage: () => openSocial("party"),
                                  sendMessage: async (groupId, text) => {
                                      await social.groupAction({
                                          action: "message",
                                          groupId,
                                          text,
                                      });
                                      return true;
                                  },
                              }
                            : undefined
                    }
                    notices={
                        card && (
                            <article className="group-notice">
                                <p role="alert">{error}</p>
                                <div>
                                    <button
                                        type="button"
                                        className="notice-primary"
                                        onClick={social.retry}
                                    >
                                        {t("Retry")}
                                    </button>
                                </div>
                            </article>
                        )
                    }
                />
            </Bar>
        </>,
        dock
    );
}

const rise = keyframes`
    from { opacity: 0; transform: translateY(12px); }
`;
const { ease, standard, enter } = base.motion;
const { glass } = landingTokens.console;
const { line, white } = base.color;
const besideButton = "var(--chat-disc)";

/* The bar opens out of the round button, on the footer's own line and in
   its glass. The lines stand above both, from the edge that everything on
   Home lines up with. */
const Bar = styled.div`
    position: relative;
    flex: none;
    width: 0;
    height: var(--chat-disc);
    visibility: hidden;
    font: ${base.font.weight.regular} ${base.font.size.body}px / 1.5
        var(--oc-font);
    letter-spacing: normal;
    color: ${white};
    text-shadow: ${lobby.chat.textShadow};
    transition: width ${standard}ms ${ease}, margin ${standard}ms ${ease},
        visibility 0s linear ${standard}ms;
    &[data-open] {
        width: var(--chat-bar);

        visibility: visible;
        transition-delay: 0s;
    }
    button {
        font: inherit;
        color: inherit;
        cursor: pointer;
    }
    ${conversationStyles}
    .lobby-chat {
        position: absolute;
        bottom: 0;
        left: calc(-1 * ${besideButton});
        width: calc(var(--chat-bar) + ${besideButton});
        display: flex;
        flex-direction: column;
        /* The round button is under its corner. */
        pointer-events: none;
    }
    .chat-view,
    .chat-composer,
    .send-error {
        pointer-events: auto;
    }
    .chat-view-viewport {
        /* Room for what a row shows under the pointer. */
        box-sizing: border-box;
        width: calc(100% + 8px);
        margin-left: -8px;
        padding-left: 8px;
    }
    &[data-open] .chat-view-viewport {
        animation: ${rise} ${enter}ms ${ease};
    }
    .chat-log,
    .chat-contacts,
    .group-notices {
        /* Short enough to stay under a world's title. */
        max-height: clamp(80px, 42dvh - 114px, 245px);
    }
    .chat-log {
        padding: 10px 4px 6px 0;
        /* The oldest line in view goes out softly instead of being cut. */
        mask-image: linear-gradient(transparent, ${white} 14px);
    }
    .chat-message {
        font-size: ${base.font.size.body}px;
        padding-inline: 0;
    }
    &[data-offline] .chat-empty {
        display: none;
    }
    .chat-avatar {
        width: 20px;
        height: 20px;
        flex-basis: 20px;
    }
    .chat-group-heading,
    .chat-thread-heading {
        padding: 6px 0;
        font-size: ${base.font.size.md}px;
        small {
            font-size: ${base.font.size.xs}px;
        }
    }
    .chat-thread-heading:has([data-invite-person]) {
        flex-wrap: wrap;
        .chat-thread-name {
            flex: 1;
        }
        small {
            display: none;
        }
        [data-invite-person] {
            font-size: ${base.font.size.sm}px;
            font-weight: ${base.font.weight.medium};
        }
        [role="alert"] {
            flex-basis: 100%;
        }
    }
    /* Beside the round button's cross, a second one would say too little. The
       list of chats leads back to everyone. */
    .chat-group-heading .chat-thread-close,
    .chat-thread-close {
        display: none;
    }
    .chat-group-heading button:first-child {
        margin-left: -6px;
        font-size: ${base.font.size.md}px;
        font-weight: ${base.font.weight.medium};
    }
    .chat-composer,
    .chat-composer:focus-within,
    .chat-picker {
        text-shadow: none;
        border-color: ${line.hover};
        background: linear-gradient(${line.soft}, transparent), ${glass};
        backdrop-filter: blur(18px);
    }
    .chat-composer {
        width: auto;
        height: var(--chat-disc);
        margin-left: 0;
        padding: 3px 5px 3px var(--chat-disc);
        border-radius: 99px;
        clip-path: inset(0 100% 0 0 round 99px);
        transition: clip-path ${standard}ms ${ease},
            border-color ${standard}ms ease;
    }
    &[data-open] .chat-composer {
        /* Past its edges, for the shadow. */
        clip-path: inset(-24px round 48px);
    }
    && .chat-composer,
    && .chat-composer:focus-within {
        ${chatGlass}
        border-radius: 99px;
    }
    .chat-picker {
        margin-bottom: 4px;
        border-radius: 18px;
    }
    .chat-contact {
        font-size: ${base.font.size.md}px;
    }
    .chat-switcher,
    .chat-create-group {
        border-radius: 17px;
    }
    .chat-switcher {
        gap: 5px;
        padding: 0 7px;
    }
    .chat-input-glyph {
        width: 22px;
        height: 22px;
    }
    /* A long name goes out softly too. */
    .chat-composer input:placeholder-shown {
        mask-image: linear-gradient(to left, transparent, ${white} 32px);
    }
    .chat-send {
        flex: none;
        width: 32px;
        height: 32px;
        border-radius: 50%;
    }
    .chat-input-bar {
        padding-right: 0;
    }
    button:focus-visible {
        outline: ${base.focus.width}px solid ${white};
        outline-offset: -2px;
    }
    /* No tiles beside it here: the bar takes the footer's room. */
    @media ${portraitStage}, (max-width: ${consoleCreate.phone}px) {
        &[data-open] {
            flex: 1;
            min-width: 0;
            max-width: var(--chat-bar);
        }
        .lobby-chat {
            width: calc(100% + ${besideButton});
        }
        /* The lines can extend across the controls beside the chat. */
        .chat-view-viewport {
            width: min(calc(100vw - 2 * var(--pad) + 8px), 560px);
        }
        &,
        .chat-composer {
            transition: none;
        }
    }
    @media (max-width: 680px) {
        .chat-switcher {
            min-width: 0;
        }
        .chat-switcher .chat-live {
            display: none;
        }
    }
    @media (prefers-reduced-motion: reduce) {
        &,
        .chat-composer,
        &[data-open] .chat-view-viewport {
            animation: none;
            transition: none;
        }
    }
`;
