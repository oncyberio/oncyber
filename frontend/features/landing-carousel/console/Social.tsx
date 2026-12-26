import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useCyberTranslation } from "@components/context/I18nContext";
import { useIsoLayoutEffect } from "@components/hooks/useIsoLayoutEffect";
import { useKeyboardLift } from "@utils/browser/keyboardLift";
import { lobbyErrorMessage } from "@features/lobby/lobbyErrors";
import {
    lobbyPortraitUrl,
    LOBBY_GUEST_PORTRAIT,
} from "@features/lobby/lobbyIdentity";
import { ActionButton } from "@styles/brand";
import InlineError from "@ui/components/InlineError";
import Icon from "../components/Icon";
import type { SocialConnection, SocialMode } from "./SocialSession";
import { ChatDialog } from "./SocialStyles";
import { contacts, groupKey, latestMessage, threadFor } from "./SocialThreads";

type Party = SocialConnection["groups"][number];
interface Props {
    /** Open on "chat". On anything else only the last message shows. */
    mode: SocialMode | undefined;
    openSocial: (mode: SocialMode) => void;
    close: () => void;
    social: SocialConnection;
    /** The conversation (SocialThreads.ts), or none picked yet. */
    thread?: string;
    onThread: (thread: string) => void;
    /** Where Home shows the last message while the chat is closed. */
    chatDock?: HTMLElement | null;
    /** Invitations, above the conversation. */
    notices?: ReactNode;
    unread?: Record<string, number>;
    /** The conversation in view, or "" when none is. */
    onView?: (thread: string) => void;
}

/**
 * The chat over Home's lower corner, like the one in a game: the last lines
 * and a field. It is no window, so a press on the page beside it closes it
 * and also does what it does there.
 */
export default function Social({
    mode,
    openSocial,
    close,
    social,
    thread,
    onThread,
    chatDock,
    notices,
    unread = {},
    onView,
}: Props) {
    const { t } = useCyberTranslation();
    const dialog = useRef<HTMLDialogElement>(null);
    const chips = useRef<HTMLDivElement>(null);
    useKeyboardLift();
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");
    const { groups, sessionId, players, messages } = social;
    const open = mode === "chat";
    const connected = social.status === "connected";
    const people = useMemo(
        () => (open ? contacts(social) : null),
        [open, players, sessionId, messages]
    );
    // With friends in the party, they are who this visitor talks to.
    const friends = groups.find((group) => group.members.length > 1);
    const channel = thread ?? (friends ? groupKey(friends.id) : "global");
    const party = groups.find((group) => groupKey(group.id) === channel);
    const privateChat = channel.startsWith("direct:");
    const direct = privateChat
        ? people?.get(channel.slice("direct:".length))
        : undefined;
    const draft = drafts[channel] || "";

    // Pin the selected thread even if membership or presence changes.
    useIsoLayoutEffect(() => {
        if (open && connected && thread === undefined) onThread(channel);
        onView?.(open && connected ? channel : "");
    }, [open, connected, thread, channel, onThread, onView]);
    useIsoLayoutEffect(() => setError(""), [channel, open]);
    useIsoLayoutEffect(() => {
        if (!open) return;
        const el = dialog.current;
        // Touch browsers can leave focus on the document when a button opens
        // the chat.
        const opener =
            document.activeElement === document.body
                ? document.querySelector<HTMLElement>("[data-console-chat]")
                : document.activeElement;
        el.show();
        return () => {
            el.close();
            if (
                opener instanceof HTMLElement &&
                opener.isConnected &&
                (document.activeElement === document.body ||
                    el.contains(document.activeElement))
            )
                opener.focus({ preventScroll: true });
        };
    }, [open]);
    // The same tap can close the chat and select a thumbnail. A nested
    // controller dialog owns its own input.
    useEffect(() => {
        if (!open) return;
        function outside(event: Event) {
            const target = event.target;
            if (
                !(target instanceof Node) ||
                !dialog.current?.open ||
                dialog.current.contains(target) ||
                document.querySelector("[data-player-setup][open]")
            )
                return;
            close();
        }
        document.addEventListener("pointerdown", outside, true);
        document.addEventListener("focusin", outside);
        return () => {
            document.removeEventListener("pointerdown", outside, true);
            document.removeEventListener("focusin", outside);
        };
    }, [open, close]);
    useIsoLayoutEffect(() => {
        if (document.querySelector("[data-player-setup][open]")) return;
        dialog.current
            ?.querySelector<HTMLElement>("form input")
            ?.focus({ preventScroll: true });
    }, [open, connected, channel]);
    // Leaving a party or losing the connection can remove what had focus.
    useIsoLayoutEffect(() => {
        if (dialog.current?.open && document.activeElement === document.body)
            (
                chips.current?.querySelector<HTMLElement>(
                    '[aria-pressed="true"]'
                ) ?? dialog.current.querySelector<HTMLElement>(".dismiss")
            )?.focus({ preventScroll: true });
    });
    useIsoLayoutEffect(() => {
        chips.current
            ?.querySelector('[aria-pressed="true"]')
            ?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }, [open, channel]);

    const last = useMemo(
        () => (chatDock && connected ? latestMessage(social) : undefined),
        [chatDock, connected, groups, messages, sessionId]
    );
    const preview =
        last &&
        createPortal(
            <button
                className="plain last-message"
                type="button"
                data-last-message=""
                hidden={!!mode}
                onClick={() => {
                    onThread(last.thread);
                    openSocial("chat");
                }}
            >
                <Portrait url={last.message.avatar} />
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
            </button>,
            chatDock
        );
    if (!open) return preview ?? null;

    // A direct conversation stays among the others once it has a message.
    const directs = new Set(
        [
            ...messages.map((message) => threadFor(message, sessionId)),
            channel,
        ].filter((id) => id?.startsWith("direct:"))
    );
    const threads = [
        { id: "global", icon: "globe" as const, name: t("Global") },
        ...groups.map((group) => ({
            id: groupKey(group.id),
            icon: "people" as const,
            name: group.name,
        })),
        ...[...directs].map((id) => ({
            id,
            icon: "user" as const,
            name:
                people.get(id.slice("direct:".length))?.name ??
                t("Direct message"),
        })),
    ];

    async function send() {
        const text = draft.trim();
        if (!text || sending || !connected) return;
        setError("");
        const wrong = t("Message not sent. Wait a moment and try again.");
        if (party) {
            setSending(true);
            try {
                await social.groupAction({
                    action: "message",
                    groupId: party.id,
                    text,
                });
            } catch (reason) {
                return setError(lobbyErrorMessage(reason, wrong));
            } finally {
                setSending(false);
            }
        } else {
            // A missing party or peer must never redirect its draft to Global.
            if (channel !== "global" && !direct?.online) return;
            const sent = direct
                ? social.sendMessage(text, direct.id)
                : social.sendMessage(text);
            if (!sent) return setError(wrong);
        }
        setDrafts((previous) => ({ ...previous, [channel]: "" }));
    }

    function conversation() {
        if (social.status === "connecting")
            return <p role="status">{t("Connecting…")}</p>;
        if (!connected)
            return (
                <InlineError
                    message={lobbyErrorMessage(
                        social.error,
                        t("You’re offline.")
                    )}
                    onRetry={
                        social.stopped === "removed" ? undefined : social.retry
                    }
                    retryLabel={t("Retry")}
                />
            );
        if (channel !== "global" && !privateChat && !party)
            return (
                <p role="status">
                    {t("That party is unavailable. Choose a conversation.")}
                </p>
            );
        const log = (
            <ChatLog
                key={channel}
                social={social}
                messages={
                    party
                        ? party.messages
                        : messages.filter(
                              (message) =>
                                  threadFor(message, sessionId) === channel
                          )
                }
                label={
                    direct?.name ??
                    party?.name ??
                    t(privateChat ? "Direct message" : "Global chat")
                }
            />
        );
        // An outgoing message can outlive a peer who left before replying.
        // Keep it readable without offering to send another.
        if (privateChat && !direct?.online)
            return (
                <>
                    {log}
                    <p role="status">
                        {t("This person is no longer in the lobby.")}
                    </p>
                </>
            );
        const to = direct ?? party;
        return (
            <>
                {log}
                <form
                    className="composer"
                    onSubmit={(event) => {
                        event.preventDefault();
                        // The send button goes off once the draft clears.
                        event.currentTarget.querySelector("input").focus();
                        void send();
                    }}
                >
                    <input
                        readOnly={sending}
                        autoComplete="off"
                        maxLength={500}
                        value={draft}
                        aria-label={
                            to
                                ? t("Message {name}", { name: to.name })
                                : t("Message everyone in the lobby")
                        }
                        placeholder={t(
                            direct
                                ? "Direct message"
                                : party
                                ? "Message party"
                                : "Message the lobby"
                        )}
                        onChange={({ target }) =>
                            setDrafts({ ...drafts, [channel]: target.value })
                        }
                    />
                    <ActionButton
                        type="submit"
                        aria-label={t("Send")}
                        $shape="pill"
                        $variant="white"
                        disabled={sending || !draft.trim()}
                    >
                        <Icon name="up" strokeWidth="2" size={20} />
                    </ActionButton>
                </form>
                <InlineError message={error} />
            </>
        );
    }

    return (
        <>
            {preview}
            <ChatDialog
                data-console-dialog="chat"
                ref={dialog}
                aria-label={t("Chat")}
                onKeyDown={(event) => {
                    if (event.key !== "Escape" || event.nativeEvent.isComposing)
                        return;
                    event.preventDefault();
                    close();
                }}
            >
                <div className="threads">
                    <div
                        className="chips"
                        role="group"
                        aria-label={t("Conversation")}
                        ref={chips}
                    >
                        {threads.map(({ id, icon, name }) => (
                            <button
                                key={id}
                                type="button"
                                className="plain"
                                title={name}
                                aria-pressed={id === channel}
                                onClick={() => onThread(id)}
                            >
                                <Icon name={icon} size={16} />
                                <bdi>{name}</bdi>
                                {unread[id] > 0 && <b>{unread[id]}</b>}
                            </button>
                        ))}
                    </div>
                    <button
                        type="button"
                        className="plain round"
                        aria-label={t("Party")}
                        title={t("Party")}
                        onClick={() => openSocial("party")}
                    >
                        <Icon name="people" size={18} />
                    </button>
                    <button
                        type="button"
                        className="plain round dismiss"
                        aria-label={t("Close")}
                        onClick={close}
                    >
                        <Icon name="close" size={20} />
                    </button>
                </div>
                {notices && <div className="notices">{notices}</div>}
                {conversation()}
            </ChatDialog>
        </>
    );
}

function Portrait({ url }: { url: string }) {
    return (
        <img
            width={20}
            height={20}
            alt=""
            src={lobbyPortraitUrl(url)}
            onError={({ currentTarget }) => {
                if (currentTarget.getAttribute("src") !== LOBBY_GUEST_PORTRAIT)
                    currentTarget.src = LOBBY_GUEST_PORTRAIT;
            }}
        />
    );
}

function ChatLog({
    social: { sessionId },
    messages,
    label,
}: {
    social: SocialConnection;
    messages: SocialConnection["messages"] | Party["messages"];
    label: string;
}) {
    const { t } = useCyberTranslation();
    const log = useRef<HTMLDivElement>(null);
    const latest = messages.at(-1);
    const follow = useRef(true);
    useIsoLayoutEffect(() => {
        if (follow.current || latest?.sessionId === sessionId)
            log.current.scrollTop = log.current.scrollHeight;
    }, [latest?.id, sessionId]);
    // Keep the latest line in view when text reflows or the keyboard opens.
    // Leave readers who scrolled back at their chosen position.
    useEffect(() => {
        const el = log.current;
        if (typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver(() => {
            if (follow.current) el.scrollTop = el.scrollHeight;
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, []);
    return (
        <div
            className="log"
            role="log"
            ref={log}
            onScroll={({ currentTarget: el }) => {
                follow.current =
                    el.scrollHeight - el.clientHeight - el.scrollTop < 24;
            }}
            aria-label={label}
            tabIndex={0}
        >
            {messages.map((message) => (
                <div
                    className="line"
                    key={message.id}
                    data-self={message.sessionId === sessionId || undefined}
                >
                    <Portrait url={message.avatar} />
                    <div>
                        <strong>
                            <bdi>
                                {message.sessionId === sessionId
                                    ? t("You")
                                    : message.name}
                            </bdi>
                        </strong>{" "}
                        <bdi className="text" dir="auto">
                            {message.text}
                        </bdi>
                    </div>
                </div>
            ))}
        </div>
    );
}
