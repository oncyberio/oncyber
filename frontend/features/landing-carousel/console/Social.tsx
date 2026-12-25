import { useRef, useState } from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import { useIsoLayoutEffect } from "@components/hooks/useIsoLayoutEffect";
import { useKeyboardLift } from "@utils/browser/keyboardLift";
import { lobbyErrorMessage } from "@features/lobby/lobbyErrors";
import { groupLocationLabel } from "@features/lobby/lobbyGroupPresence";
import {
    lobbyPortraitUrl,
    LOBBY_GUEST_PORTRAIT,
} from "@features/lobby/lobbyIdentity";
import type {
    SocialMode as Mode,
    SocialConnection as Connection,
} from "./SocialSession";
import { ActionButton } from "@styles/brand";
import Icon from "../components/Icon";
import { SocialDialog } from "./SocialStyles";
import PlayersButton from "@features/local-players/PlayersButton";

type Party = Connection["groups"][number];
interface Props {
    mode: Mode | undefined;
    social: Connection;
    close: () => void;
    open: (mode: Mode) => void;
}

function Portrait({ url }: { url: string }) {
    return (
        <img
            width={32}
            height={32}
            alt=""
            src={lobbyPortraitUrl(url)}
            onError={({ currentTarget }) => {
                if (currentTarget.getAttribute("src") !== LOBBY_GUEST_PORTRAIT)
                    currentTarget.src = LOBBY_GUEST_PORTRAIT;
            }}
        />
    );
}

function Share({ party }: { party?: Party }) {
    const { t } = useCyberTranslation();
    const [copied, setCopied] = useState(false);
    const [manual, setManual] = useState("");
    async function share(native: boolean) {
        const link = new URL("/", window.location.origin);
        link.searchParams.set("lobby", "1");
        if (party) link.searchParams.set("group", party.joinCode);
        try {
            if (native)
                await navigator.share({
                    title: party?.name || t("Oncyber lobby"),
                    url: link.href,
                });
            else await navigator.clipboard.writeText(link.href);
            setManual("");
            setCopied(!native);
        } catch (error) {
            if (error?.name === "AbortError") return;
            setCopied(false);
            setManual(link.href);
        }
    }
    return (
        <>
            <div className="row">
                <button
                    type="button"
                    className="plain"
                    onClick={() => share(false)}
                >
                    <Icon name={copied ? "check" : "copy"} />
                    <span aria-live="polite">
                        {party
                            ? t(
                                  copied
                                      ? "Invite link copied"
                                      : "Copy invite link"
                              )
                            : t(
                                  copied
                                      ? "Lobby link copied"
                                      : "Copy lobby link"
                              )}
                    </span>
                </button>
                {typeof navigator !== "undefined" && navigator.share && (
                    <button
                        type="button"
                        className="plain"
                        onClick={() => share(true)}
                    >
                        {t("Share")}
                        <Icon name="arrow" />
                    </button>
                )}
            </div>
            {manual && (
                <label>
                    {t("Copy this link manually")}
                    <input
                        readOnly
                        value={manual}
                        onFocus={(e) => e.currentTarget.select()}
                    />
                </label>
            )}
        </>
    );
}

function ChatLog({ social, party }: { social: Connection; party?: Party }) {
    const { t } = useCyberTranslation();
    useKeyboardLift();
    const log = useRef<HTMLDivElement>(null);
    const messages = party
        ? party.messages
        : social.messages.filter((m) => !m.recipientId);
    const latest = messages.at(-1);
    const follow = useRef(true);
    useIsoLayoutEffect(() => {
        if (follow.current || latest?.sessionId === social.sessionId)
            log.current.scrollTop = log.current.scrollHeight;
    }, [latest?.id, social.sessionId]);
    return (
        <>
            <p>
                {party
                    ? t("Only members of {name} can read this chat.", {
                          name: party.name,
                      })
                    : t("Everyone in the lobby can read this chat.")}
            </p>
            <div
                className="chat-log"
                role="log"
                ref={log}
                onScroll={({ currentTarget: el }) => {
                    follow.current =
                        el.scrollHeight - el.clientHeight - el.scrollTop < 24;
                }}
                aria-label={party?.name || t("Global chat")}
                tabIndex={0}
            >
                {!messages.length && <p>{t("No messages yet.")}</p>}
                {messages.map((message) => (
                    <div className="person" key={message.id}>
                        <Portrait url={message.avatar} />
                        <div>
                            <strong>
                                <bdi>
                                    {message.sessionId === social.sessionId
                                        ? t("You")
                                        : message.name}
                                </bdi>
                            </strong>
                            <div dir="auto">{message.text}</div>
                        </div>
                    </div>
                ))}
            </div>
        </>
    );
}

function People({
    party,
    social,
    invite,
    busy,
}: {
    party: Party;
    social: Connection;
    invite: (id: string) => void;
    busy: boolean;
}) {
    const { t } = useCyberTranslation();
    const [query, setQuery] = useState("");
    const members = new Set(party.members.map((m) => m.id));
    const online = social.players.filter(
        (person) =>
            !person.isLocal &&
            person.id !== social.sessionId &&
            !members.has(person.id)
    );
    const candidates = online.filter((person) =>
        person.name.toLowerCase().includes(query.trim().toLowerCase())
    );
    return (
        <>
            <h3>
                {t("Members")} · {members.size}/8
            </h3>
            <div className="roster">
                {party.members.map((member) => (
                    <div className="person" key={member.id}>
                        <Portrait url={member.avatar} />
                        <div>
                            <bdi>{member.name}</bdi>
                            {member.id === social.sessionId && (
                                <> · {t("You")}</>
                            )}
                            {member.location && (
                                <small>
                                    {groupLocationLabel(member.location)}
                                </small>
                            )}
                        </div>
                        {member.id === party.ownerId && (
                            <span>{t("Host")}</span>
                        )}
                    </div>
                ))}
            </div>
            {social.sessionId === party.ownerId && members.size < 8 && (
                <>
                    <h3>{t("Invite people in the lobby")}</h3>
                    {(online.length > 5 || query) && (
                        <input
                            type="search"
                            aria-label={t("Find people")}
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={t("Search by name")}
                        />
                    )}
                    <div className="roster">
                        {!candidates.length && (
                            <p>
                                {t(
                                    query
                                        ? "No people match your search."
                                        : "Share your invite link to bring friends along."
                                )}
                            </p>
                        )}
                        {candidates.map((person) => (
                            <div className="person" key={person.id}>
                                <Portrait url={person.avatar} />
                                <bdi>{person.name}</bdi>
                                <ActionButton
                                    $shape="pill"
                                    disabled={busy}
                                    aria-label={t("Invite {name}", {
                                        name: person.name,
                                    })}
                                    onClick={() => invite(person.id)}
                                >
                                    {t("Invite")}
                                </ActionButton>
                            </div>
                        ))}
                    </div>
                </>
            )}
        </>
    );
}

export default function Social({ mode, social, close, open }: Props) {
    const { t } = useCyberTranslation();
    const dialog = useRef<HTMLDialogElement>(null);
    const [channel, setChannel] = useState("");
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const [creating, setCreating] = useState(false);
    const [name, setName] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    useIsoLayoutEffect(() => {
        if (!mode) return;
        const el = dialog.current;
        el.showModal();
        return () => el.close();
    }, [mode]);
    useIsoLayoutEffect(() => {
        if (document.querySelector("[data-player-setup][open]")) return;
        dialog.current
            ?.querySelector<HTMLElement>("[data-local-launch], form input")
            ?.focus();
    }, [mode, social.status]);

    if (!mode) return null;
    const chat = mode === "chat";
    const { groups, invitations } = social;
    const selected = groups.find((group) => group.id === channel);
    const party = chat
        ? selected
        : creating
        ? undefined
        : selected || groups[0];
    const draft = drafts[channel] || "";
    const connected = social.status === "connected";
    const recipient = selected
        ? t("Message {name}", { name: selected.name })
        : t("Message everyone in the lobby");
    function choose(id: string) {
        setChannel(id);
        setCreating(false);
        setError("");
        setNotice("");
    }

    async function request(command: Parameters<Connection["groupAction"]>[0]) {
        if (busy) return;
        setBusy(true);
        setError("");
        setNotice("");
        try {
            const result = await social.groupAction(command);
            if (command.action === "create" || command.accepted) {
                if (result.groupId) choose(result.groupId);
                setName("");
            }
            if (command.action === "leave") {
                choose("");
                setNotice(t("You left the party."));
            }
            if (command.action === "invite") setNotice(t("Invitation sent"));
            return true;
        } catch (err) {
            setError(
                lobbyErrorMessage(
                    err,
                    t("Couldn’t update the party. Try again.")
                )
            );
            return false;
        } finally {
            setBusy(false);
        }
    }

    async function send() {
        const text = draft.trim();
        if (!text || busy || !connected) return;
        setError("");
        // A party disappearing must never redirect its draft to Global.
        if (channel) {
            if (
                !selected ||
                !(await request({ action: "message", groupId: channel, text }))
            )
                return;
        } else if (!social.sendMessage(text)) {
            setError(t("Message not sent. Wait a moment and try again."));
            return;
        }
        setDrafts((previous) => ({ ...previous, [channel]: "" }));
    }

    function connectionStatus() {
        if (social.status === "connecting")
            return <p role="status">{t("Connecting…")}</p>;
        if (!connected)
            return (
                <>
                    <p role="alert">
                        {lobbyErrorMessage(social.error, t("You’re offline."))}
                    </p>
                    {social.stopped !== "removed" && (
                        <ActionButton $shape="pill" onClick={social.retry}>
                            {t("Retry")}
                        </ActionButton>
                    )}
                </>
            );
        if (!chat && !social.groupsSupported)
            return (
                <>
                    <p role="status">
                        {t(
                            "This lobby doesn’t support private parties. You can still share the public lobby link."
                        )}
                    </p>
                    <Share />
                </>
            );
    }

    function invitation(invite: Connection["invitations"][number]) {
        const respond = (accepted: boolean) =>
            request({
                action: "respond-invite",
                invitationId: invite.id,
                accepted,
            });
        return (
            <article key={invite.id}>
                <p>
                    {t("{name} invited you to {party}.", {
                        name: invite.inviter.name,
                        party: invite.groupName,
                    })}
                </p>
                <div className="row">
                    <ActionButton
                        disabled={busy}
                        $shape="pill"
                        $variant="white"
                        onClick={() => respond(true)}
                    >
                        {t("Join party")}
                    </ActionButton>
                    <ActionButton
                        disabled={busy}
                        $shape="pill"
                        onClick={() => respond(false)}
                    >
                        {t("Decline")}
                    </ActionButton>
                </div>
            </article>
        );
    }

    const composer = (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                if (chat) void send();
                else if (name.trim())
                    void request({
                        action: "create",
                        name: name.trim(),
                        memberIds: [],
                    });
            }}
        >
            <input
                readOnly={busy}
                autoComplete="off"
                maxLength={chat ? 500 : 40}
                value={chat ? draft : name}
                aria-label={chat ? recipient : t("Party name")}
                placeholder={
                    chat
                        ? selected
                            ? recipient
                            : t("Message the lobby")
                        : t("Party name")
                }
                onChange={({ target }) => {
                    if (chat) setDrafts({ ...drafts, [channel]: target.value });
                    else setName(target.value);
                }}
            />
            <ActionButton
                type="submit"
                data-match=""
                $shape="pill"
                $variant="white"
                disabled={busy || !(chat ? draft : name).trim()}
            >
                {t(chat ? "Send" : "Create party")}
            </ActionButton>
        </form>
    );

    function conversation() {
        if (channel && !selected)
            return (
                <p role="status">
                    {t("That party is unavailable. Choose a conversation.")}
                </p>
            );
        return (
            <>
                <ChatLog key={channel} social={social} party={selected} />
                {composer}
            </>
        );
    }

    function manage() {
        if (!party)
            return (
                <>
                    <p>{t("Invite up to seven people to a private chat.")}</p>
                    {composer}
                </>
            );
        const groupId = party.id;
        return (
            <>
                <Share key={party.joinCode} party={party} />
                <People
                    key={groupId}
                    party={party}
                    social={social}
                    busy={busy}
                    invite={(inviteeId) =>
                        request({ action: "invite", groupId, inviteeId })
                    }
                />
                <button
                    className="plain leave"
                    type="button"
                    disabled={busy}
                    onClick={() => request({ action: "leave", groupId })}
                >
                    {t("Leave party")}
                </button>
            </>
        );
    }

    function switchPanel() {
        choose(party?.id || "");
        open(chat ? "party" : "chat");
    }
    const destination = chat ? "Party" : party ? "Party chat" : "Global chat";
    const channels = (chat || groups.length > 0) && (
        <div
            className="panel-actions"
            role="group"
            aria-label={t(chat ? "Conversation" : "Your parties")}
        >
            {chat && (
                <ActionButton
                    $shape="pill"
                    aria-pressed={!channel}
                    onClick={() => choose("")}
                >
                    {t("Global")}
                </ActionButton>
            )}
            {groups.map((group) => (
                <ActionButton
                    key={group.id}
                    $shape="pill"
                    aria-pressed={party?.id === group.id}
                    onClick={() => choose(group.id)}
                >
                    <Icon name="people" />
                    <bdi>{group.name}</bdi>
                </ActionButton>
            ))}
            {!chat && groups.length < 4 && (
                <ActionButton
                    $shape="pill"
                    aria-pressed={creating}
                    onClick={() => setCreating(true)}
                >
                    <Icon name="plus" />
                    {t("New party")}
                </ActionButton>
            )}
        </div>
    );

    return (
        <SocialDialog
            data-console-dialog={mode}
            ref={dialog}
            aria-labelledby="social-title"
            onCancel={close}
            onClick={(e) => {
                if (e.target === e.currentTarget) close();
            }}
            onKeyDown={(e) => {
                if (e.key === "Escape" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    close();
                }
            }}
        >
            <div className="body">
                <button
                    type="button"
                    aria-label={t("Close")}
                    className="plain dismiss"
                    onClick={close}
                >
                    <Icon name="close" size={24} />
                </button>
                <div className="social-heading">
                    <h2 id="social-title">{t(chat ? "Chat" : "Party")}</h2>
                    <button
                        className="plain"
                        type="button"
                        onClick={switchPanel}
                    >
                        <Icon name={chat ? "people" : "back"} />
                        {t(destination)}
                        {chat &&
                            invitations.length > 0 &&
                            ` · ${invitations.length}`}
                    </button>
                </div>
                {!chat && (
                    <>
                        <PlayersButton />
                        <h3>{t("Online party")}</h3>
                    </>
                )}
                {connectionStatus() ?? (
                    <>
                        {!chat && invitations.map(invitation)}
                        {channels}
                        {chat ? conversation() : manage()}
                        {error && <p role="alert">{error}</p>}
                        {notice && <p role="status">{notice}</p>}
                    </>
                )}
            </div>
        </SocialDialog>
    );
}
