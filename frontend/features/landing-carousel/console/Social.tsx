import {
    useRef,
    useState,
    useMemo,
    useEffect,
    type MutableRefObject,
    type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useCyberTranslation } from "@components/context/I18nContext";
import { useIsoLayoutEffect } from "@components/hooks/useIsoLayoutEffect";
import { useKeyboardLift } from "@utils/browser/keyboardLift";
import { lobbyErrorMessage } from "@features/lobby/lobbyErrors";
import { groupLocationLabel } from "@features/lobby/lobbyGroupPresence";
import {
    lobbyPortraitUrl,
    LOBBY_GUEST_PORTRAIT,
} from "@features/lobby/lobbyIdentity";
import type { PartyMember } from "./PartyFigures";
import type {
    SocialMode as Mode,
    SocialConnection as Connection,
} from "./SocialSession";
import { ActionButton } from "@styles/brand";
import Icon from "../components/Icon";
import { SocialDialog } from "./SocialStyles";
import { useLocalPlayers } from "@features/local-players/LocalPlayers";
import { useSheetDrag } from "@features/local-players/useSheetDrag";
import PlayersButton from "@features/local-players/PlayersButton";
import PartyJoin from "./PartyJoin";
import {
    contacts,
    groupKey,
    directKey,
    threadFor,
    latestMessage,
    type Contact,
} from "./SocialThreads";

type Party = Connection["groups"][number];
export interface PartyTools {
    joinPad?: number;
    finishJoin?: () => void;
    controls?: () => void;
}
interface Props extends PartyTools {
    mode: Mode | undefined;
    chatDock?: HTMLElement | null;
    openSocial: (mode: Mode) => void;
    tripNotice?: ReactNode;
    social: Connection;
    close: () => void;
    unread?: Record<string, number>;
    onView?: (channel: string) => void;
    onPartyMembers?: (members: readonly PartyMember[]) => void;
}

// The stage follows the last selected party even while chat is closed or
// showing another conversation. Only membership snapshots can add a player.
function usePartyRoster(
    { groups, sessionId, players, status }: Connection,
    selected: Party | undefined,
    publish: Props["onPartyMembers"]
) {
    const lastParty = useRef<string>(undefined);
    const previous = useRef<readonly PartyMember[]>([]);
    useIsoLayoutEffect(() => {
        if (!publish) return;
        const choice =
            selected || groups.find((group) => group.id === lastParty.current);
        lastParty.current = choice?.id;
        const party =
            choice || groups.find((group) => group.members.length > 1);
        const next: PartyMember[] = [];
        if (
            status === "connected" &&
            sessionId &&
            party?.members.some((member) => member.id === sessionId)
        ) {
            for (const { id, name, vrmUrl, avatar } of party.members) {
                if (id === sessionId) continue;
                const player = players.find((player) => player.id === id);
                if (player?.isLocal) continue;
                // Large party snapshots can omit avatar URLs.
                next.push({
                    id,
                    name,
                    avatar: avatar || player?.avatar,
                    vrmUrl: vrmUrl || player?.vrmUrl,
                });
            }
        }
        // Chat and movement also refresh snapshots. Keep the stage stable.
        if (
            previous.current.length === next.length &&
            previous.current.every(
                (member, i) =>
                    member.id === next[i].id &&
                    member.name === next[i].name &&
                    member.avatar === next[i].avatar &&
                    member.vrmUrl === next[i].vrmUrl
            )
        )
            return;
        previous.current = next;
        publish(next);
    }, [groups, sessionId, players, status, selected, publish]);
    useIsoLayoutEffect(
        () => () => {
            if (previous.current.length) {
                previous.current = [];
                publish?.([]);
            }
        },
        [publish]
    );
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

function PartyActions({
    party,
    create,
    pending,
    busy,
    publicLobby,
}: {
    party?: Party;
    create?: () => void;
    pending?: MutableRefObject<string>;
    busy?: boolean;
    publicLobby?: boolean;
}) {
    const { t } = useCyberTranslation();
    const [copied, setCopied] = useState(false);
    const [manual, setManual] = useState("");
    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), 2800);
        return () => clearTimeout(timer);
    }, [copied]);
    async function share(native: boolean) {
        if (!party?.joinCode && !publicLobby) return;
        const link = new URL("/", window.location.origin);
        link.searchParams.set("lobby", "1");
        if (!publicLobby) link.searchParams.set("group", party.joinCode);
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
    // The server sends the private join code in a membership snapshot, which
    // may arrive after the create response. Only copy the requested party.
    useIsoLayoutEffect(() => {
        if (party?.joinCode && pending?.current === party.id) {
            pending.current = "";
            void share(false);
        }
    });

    const label = create
        ? t("Create & copy link")
        : publicLobby
        ? t(copied ? "Lobby link copied" : "Copy lobby link")
        : t(copied ? "Invite link copied" : "Copy invite link");
    return (
        <>
            <div
                className="quick-actions"
                role="group"
                aria-label={t("Play together")}
            >
                {(party || publicLobby || create) && (
                    <button
                        type="button"
                        className="plain"
                        aria-description={party?.name}
                        disabled={busy || (party && !party.joinCode)}
                        onClick={create || (() => share(false))}
                    >
                        <span className="play-art">
                            {party?.members.length > 1 ? (
                                <span className="members" aria-hidden="true">
                                    {party.members.slice(0, 3).map((m) => (
                                        <Portrait key={m.id} url={m.avatar} />
                                    ))}
                                    {party.members.length > 3 && (
                                        <b>+{party.members.length - 3}</b>
                                    )}
                                </span>
                            ) : (
                                <Icon name="globe" size={27} />
                            )}
                            <Icon name={copied ? "check" : "copy"} size={17} />
                        </span>
                        <strong>
                            {t(publicLobby ? "Public lobby" : "Invite online")}
                        </strong>
                        <span className="play-sub" aria-live="polite">
                            {label}
                        </span>
                    </button>
                )}
                <PlayersButton compact />
            </div>
            {(party?.joinCode || publicLobby) &&
                typeof navigator !== "undefined" &&
                navigator.share && (
                    <button
                        type="button"
                        className="plain native-share"
                        onClick={() => share(true)}
                    >
                        {t(
                            publicLobby
                                ? "Share lobby link"
                                : "Share invite link"
                        )}
                        <Icon name="arrow" />
                    </button>
                )}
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

function ChatLog({
    social,
    party,
    direct,
    channel,
}: {
    social: Connection;
    party?: Party;
    direct?: Contact;
    channel: string;
}) {
    const { t } = useCyberTranslation();
    const log = useRef<HTMLDivElement>(null);
    const messages = party
        ? party.messages
        : social.messages.filter(
              (m) => threadFor(m, social.sessionId) === channel
          );
    const privateChat = channel.startsWith("direct:");
    const latest = messages.at(-1);
    const follow = useRef(true);
    const unavailable = privateChat && !direct && !messages.length;
    useIsoLayoutEffect(() => {
        if (
            log.current &&
            (follow.current || latest?.sessionId === social.sessionId)
        )
            log.current.scrollTop = log.current.scrollHeight;
    }, [latest?.id, social.sessionId]);
    // Keep the latest line in view when text reflows or the keyboard opens.
    // Leave readers who scrolled back at their chosen position.
    useEffect(() => {
        const el = log.current;
        if (!el || typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver(() => {
            if (follow.current) el.scrollTop = el.scrollHeight;
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, [unavailable]);
    if (unavailable) return null;
    return (
        <>
            <p className="audience">
                {direct ? (
                    <Portrait url={direct.avatar} />
                ) : (
                    <Icon
                        name={privateChat ? "user" : party ? "people" : "globe"}
                        size={16}
                    />
                )}
                <span>
                    {direct
                        ? t("Direct message with {name}", { name: direct.name })
                        : privateChat
                        ? t("Direct message")
                        : party
                        ? t("Only members of {name} can read this chat.", {
                              name: party.name,
                          })
                        : t("Everyone in the lobby can read this chat.")}
                </span>
            </p>
            <div
                className="chat-log"
                role="log"
                ref={log}
                onScroll={({ currentTarget: el }) => {
                    follow.current =
                        el.scrollHeight - el.clientHeight - el.scrollTop < 24;
                }}
                aria-label={
                    direct?.name ||
                    party?.name ||
                    t(privateChat ? "Direct message" : "Global chat")
                }
                tabIndex={0}
            >
                {!messages.length && (
                    <div className="empty-chat">
                        <svg
                            viewBox="0 0 32 28"
                            width="32"
                            height="28"
                            stroke="currentColor"
                            fill="none"
                            strokeWidth="1.5"
                            strokeLinejoin="round"
                            aria-hidden="true"
                        >
                            <path d="M8 3h11a6 6 0 0 1 6 6v4a6 6 0 0 1-6 6h-8l-6 4v-5a6 6 0 0 1-3-5V9a6 6 0 0 1 6-6Z" />
                            <path
                                d="M27 9a5 5 0 0 1 3 5v4a5 5 0 0 1-3 4v4l-5-3h-9"
                                opacity=".55"
                            />
                            <path
                                d="M9 11h.1m4.3 0h.1m4.3 0h.1"
                                strokeWidth="2.5"
                                strokeLinecap="round"
                            />
                        </svg>
                        {t(
                            direct
                                ? "Say hello"
                                : party
                                ? "Start the conversation"
                                : "Be the first to say hello"
                        )}
                    </div>
                )}
                {messages.map((message) => (
                    <div
                        className="person"
                        key={message.id}
                        data-self={
                            message.sessionId === social.sessionId || undefined
                        }
                    >
                        <Portrait url={message.avatar} />
                        <div>
                            <strong>
                                <bdi>
                                    {message.sessionId === social.sessionId
                                        ? t("You")
                                        : message.name}
                                </bdi>
                            </strong>{" "}
                            <bdi className="chat-text" dir="auto">
                                {message.text}
                            </bdi>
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
    peers,
    invite,
    message,
    unread,
    busy,
}: {
    party?: Party;
    social: Connection;
    peers: Map<string, Contact>;
    invite: (id: string) => void;
    message: (id: string) => void;
    unread: Record<string, number>;
    busy: boolean;
}) {
    const { t } = useCyberTranslation();
    const local = useLocalPlayers();
    const [query, setQuery] = useState("");
    const members = new Set(party?.members.map((m) => m.id));
    const canInvite =
        party && social.sessionId === party.ownerId && members.size < 8;
    const others = [...peers.values()].filter(
        (person) => !members.has(person.id)
    );
    const matches = others
        .filter((person) =>
            person.name.toLowerCase().includes(query.trim().toLowerCase())
        )
        .sort(
            (a, b) =>
                (unread[directKey(b.id)] || 0) - (unread[directKey(a.id)] || 0)
        );

    function dm(id: string) {
        const peer = peers.get(id);
        if (!peer) return null;
        return (
            <button
                type="button"
                className="plain"
                aria-label={t("Message {name}", { name: peer.name })}
                onClick={() => message(id)}
            >
                {t("Message")}
                {unread[directKey(id)] || null}
            </button>
        );
    }
    return (
        <>
            {party && (
                <>
                    <h3>
                        {t("Online party")} · {members.size}/8
                    </h3>
                    <div className="roster">
                        {party.members.map((member) => (
                            <div className="person" key={member.id}>
                                <Portrait url={member.avatar} />
                                <div>
                                    <div className="identity">
                                        <bdi title={member.name}>
                                            {member.name}
                                        </bdi>
                                        {member.id === social.sessionId && (
                                            <span className="self">
                                                · {t("You")}
                                            </span>
                                        )}
                                        {member.id === party.ownerId && (
                                            <span className="host">
                                                {t("Host")}
                                            </span>
                                        )}
                                    </div>
                                    {member.location && (
                                        <small>
                                            {groupLocationLabel(
                                                member.location
                                            )}
                                        </small>
                                    )}
                                </div>
                                {dm(member.id)}
                            </div>
                        ))}
                    </div>
                </>
            )}
            {!!local?.session.players.length && (
                <>
                    <h3>{t("On this screen")}</h3>
                    {local.session.players.map((player, i) => {
                        const connected = local.devices.includes(
                            player.controller
                        );
                        return (
                            <div className="person" key={player.controller}>
                                <span className="seat-id">P{i + 2}</span>
                                <div>
                                    <bdi title={player.name}>{player.name}</bdi>
                                    <small>
                                        {t(
                                            connected
                                                ? "Local player"
                                                : "Controller disconnected"
                                        )}
                                    </small>
                                </div>
                                <button
                                    type="button"
                                    className="plain"
                                    aria-haspopup="dialog"
                                    onClick={() =>
                                        local.open(player.controller)
                                    }
                                >
                                    {t(connected ? "Manage" : "Reconnect")}
                                </button>
                            </div>
                        );
                    })}
                </>
            )}
            <h3>
                {t(
                    canInvite
                        ? "Invite people in the lobby"
                        : "People in the lobby"
                )}
            </h3>
            {(others.length > 5 || query) && (
                <input
                    type="search"
                    aria-label={t("Find people")}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t("Search by name")}
                />
            )}
            <div className="roster">
                {!matches.length && (
                    <p>
                        {t(
                            query
                                ? "No people match your search."
                                : "No one else is here yet."
                        )}
                    </p>
                )}
                {matches.map((person) => (
                    <div className="person" key={person.id}>
                        <Portrait url={person.avatar} />
                        <div>
                            <bdi title={person.name}>{person.name}</bdi>
                            {!person.online && <small>{t("Away")}</small>}
                        </div>
                        {dm(person.id)}
                        {canInvite && person.online && (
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
                        )}
                    </div>
                ))}
            </div>
        </>
    );
}

export default function Social({
    joinPad,
    finishJoin,
    controls,
    mode,
    social,
    chatDock,
    openSocial,
    tripNotice,
    close,
    unread = {},
    onView,
    onPartyMembers,
}: Props) {
    const { t } = useCyberTranslation();
    const dialog = useRef<HTMLDialogElement>(null);
    const { grip, dismiss } = useSheetDrag(dialog, close);
    useKeyboardLift();
    const [selected, setChannel] = useState<string>();
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const [view, setView] = useState<"chat" | "people" | "new">("chat");
    const pendingCopy = useRef("");
    const [name, setName] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const {
        groups,
        invitations,
        groupsSupported,
        sessionId,
        players,
        messages,
    } = social;
    const peers = useMemo(
        () => (mode ? contacts(social) : null),
        [mode, players, sessionId, messages]
    );
    const connected = social.status === "connected";
    const joining = mode === "party" && joinPad != null;
    const channel =
        selected ??
        (mode === "party" && groups[0] ? groupKey(groups[0].id) : "global");
    const party = groups.find((group) => groupKey(group.id) === channel);
    usePartyRoster(social, party, onPartyMembers);
    const privateChat = channel.startsWith("direct:");
    const direct = privateChat
        ? peers?.get(channel.slice("direct:".length))
        : undefined;
    const draft = drafts[channel] || "";
    const floating = mode === "chat";
    const creating = view === "new";
    const recipient = direct || party;

    // Pin the selected thread even if membership or presence changes.
    useIsoLayoutEffect(() => {
        if (mode && connected && selected === undefined) setChannel(channel);
        onView?.(
            mode && !joining && connected && view === "chat" ? channel : ""
        );
    }, [mode, joining, connected, selected, channel, view, onView]);
    useIsoLayoutEffect(() => {
        if (!mode) {
            setView("chat");
            return;
        }
        const el = dialog.current;
        // Touch browsers can leave focus on the document when a button opens a dialog.
        const opener =
            document.activeElement === document.body
                ? document.querySelector<HTMLElement>("[data-console-chat]")
                : document.activeElement;
        if (mode === "chat") el.show();
        else el.showModal();
        return () => {
            pendingCopy.current = "";
            el.close();
            if (
                opener instanceof HTMLElement &&
                opener.isConnected &&
                (document.activeElement === document.body ||
                    el.contains(document.activeElement))
            ) {
                opener.focus({ preventScroll: true });
            }
        };
    }, [mode]);
    // The on-screen conversation has no backdrop. The same tap can close it
    // and select a thumbnail. A nested controller dialog owns its own input.
    useEffect(() => {
        if (!floating) return;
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
    }, [floating, close]);
    useIsoLayoutEffect(() => {
        if (document.querySelector("[data-player-setup][open]")) return;
        if (joining) {
            dialog.current
                ?.querySelector<HTMLElement>("[data-join-primary]")
                ?.focus({ preventScroll: true });
            return;
        }
        const target =
            mode === "chat" || privateChat || creating
                ? "form input"
                : ".quick-actions button:enabled";
        dialog.current?.querySelector<HTMLElement>(target)?.focus();
    }, [mode, connected, privateChat, creating, joining]);
    // Joining, leaving or copying a new invite can remove the focused button.
    // Keep keyboard and controller navigation inside the active sheet.
    useIsoLayoutEffect(() => {
        const panel = dialog.current;
        if (panel?.open && document.activeElement === document.body)
            (
                panel.querySelector<HTMLElement>(
                    'button[aria-pressed="true"]'
                ) || panel.querySelector<HTMLElement>(".dismiss")
            )?.focus({ preventScroll: true });
    });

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
                    choose(last.thread);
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
    if (!mode) return preview ?? null;
    function choose(id: string, panel: typeof view = "chat") {
        pendingCopy.current = "";
        setChannel(id);
        setView(panel);
        setError("");
        setNotice("");
    }

    async function request(
        command: Parameters<Connection["groupAction"]>[0],
        copyLink = false
    ) {
        if (busy) return;
        const origin = dialog.current;
        setBusy(true);
        setError("");
        setNotice("");
        try {
            const result = await social.groupAction(command);
            if (command.action === "create" || command.accepted) {
                if (result.groupId) {
                    choose(groupKey(result.groupId));
                    if (copyLink && origin?.open && origin === dialog.current)
                        pendingCopy.current = result.groupId;
                }
                setName("");
            }
            if (command.action === "leave") {
                choose("global");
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
        if (party) {
            if (
                !(await request({ action: "message", groupId: party.id, text }))
            )
                return;
        } else {
            // A missing party or peer must never redirect its draft to Global.
            if (channel !== "global" && !direct?.online) return;
            const sent = direct
                ? social.sendMessage(text, direct.id)
                : social.sendMessage(text);
            if (!sent) {
                setError(t("Message not sent. Wait a moment and try again."));
                return;
            }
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

    function create(copyLink: boolean) {
        const self = players.find((p) => p.id === sessionId);
        const fallback = self?.name
            ? t("{name}’s party", { name: self.name })
            : t("My party");
        void request(
            {
                action: "create",
                name: ((creating && name.trim()) || fallback).slice(0, 40),
                memberIds: [],
            },
            copyLink
        );
    }

    function composer() {
        const label = creating
            ? t("Party name")
            : recipient
            ? t("Message {name}", { name: recipient.name })
            : t("Message everyone in the lobby");
        const value = creating ? name : draft;
        return (
            <form
                className="composer"
                data-creating={creating || undefined}
                onSubmit={(e) => {
                    e.preventDefault();
                    if (creating) create(false);
                    else {
                        // The send button becomes disabled once the draft clears.
                        e.currentTarget.querySelector("input")?.focus();
                        void send();
                    }
                }}
            >
                <input
                    readOnly={busy}
                    autoComplete="off"
                    maxLength={creating ? 40 : 500}
                    value={value}
                    aria-label={label}
                    placeholder={
                        creating
                            ? label
                            : direct
                            ? t("Direct message")
                            : party
                            ? t("Message party")
                            : t("Message the lobby")
                    }
                    onChange={({ target }) => {
                        if (creating) setName(target.value);
                        else setDrafts({ ...drafts, [channel]: target.value });
                    }}
                />
                <ActionButton
                    type="submit"
                    data-match=""
                    aria-label={t(creating ? "Create party" : "Send")}
                    $shape="pill"
                    $variant="white"
                    disabled={busy || !value.trim()}
                >
                    {creating ? (
                        t("Create party")
                    ) : (
                        <Icon name="up" strokeWidth="2" size={20} />
                    )}
                </ActionButton>
            </form>
        );
    }

    function conversation() {
        if (creating)
            return (
                <>
                    <p>
                        {t(
                            "Name your private party and invite up to seven friends."
                        )}
                    </p>
                    {composer()}
                </>
            );
        if (view === "people")
            return (
                <>
                    <People
                        key={channel}
                        party={party}
                        social={social}
                        peers={peers}
                        busy={busy}
                        unread={unread}
                        invite={(inviteeId) =>
                            request({
                                action: "invite",
                                groupId: party.id,
                                inviteeId,
                            })
                        }
                        message={(id) => choose(directKey(id))}
                    />
                    {party && (
                        <button
                            className="plain leave"
                            type="button"
                            disabled={busy}
                            onClick={() =>
                                request({ action: "leave", groupId: party.id })
                            }
                        >
                            {t("Leave party")}
                        </button>
                    )}
                </>
            );
        if (channel !== "global" && !privateChat && !party)
            return (
                <p role="status">
                    {t("That party is unavailable. Choose a conversation.")}
                </p>
            );
        // An outgoing DM can outlive a peer who left before replying.
        // Keep its history readable without creating a send target.
        return (
            <>
                <ChatLog
                    key={channel}
                    social={social}
                    channel={channel}
                    party={party}
                    direct={direct}
                />
                {privateChat && !direct?.online ? (
                    <p role="status">
                        {t("This person is no longer in the lobby.")}
                    </p>
                ) : (
                    composer()
                )}
            </>
        );
    }

    const directUnread = Object.entries(unread).reduce(
        (sum, [id, count]) => (id.startsWith("direct:") ? sum + count : sum),
        0
    );
    const channels = (
        <div
            className="panel-actions"
            role="group"
            aria-label={t("Conversation")}
        >
            <ActionButton
                $shape="pill"
                aria-pressed={view === "chat" && channel === "global"}
                onClick={() => choose("global")}
            >
                {t("Global")} {unread.global || null}
            </ActionButton>
            {groups.map((group) => (
                <ActionButton
                    key={group.id}
                    className="party-chip"
                    title={group.name}
                    $shape="pill"
                    aria-pressed={view === "chat" && party?.id === group.id}
                    onClick={() => choose(groupKey(group.id))}
                >
                    <Icon name="people" />
                    <bdi>{group.name}</bdi> {unread[groupKey(group.id)] || null}
                </ActionButton>
            ))}
            {groupsSupported && groups.length < 4 && (
                <ActionButton
                    $shape="pill"
                    className={groups.length ? "compact-new" : undefined}
                    aria-label={t("New party")}
                    title={t("New party")}
                    aria-pressed={creating}
                    onClick={() => choose(channel, creating ? "chat" : "new")}
                >
                    <Icon name="plus" size={16} />
                    {!groups.length && t("New party")}
                </ActionButton>
            )}
        </div>
    );

    function quickChat() {
        return (
            <>
                <button
                    type="button"
                    className="plain chat-thread"
                    id="social-title"
                    onClick={() => openSocial("party")}
                    title={t("Open party and chat")}
                >
                    <Icon
                        name={privateChat ? "user" : party ? "people" : "globe"}
                        size={17}
                    />
                    <bdi>
                        {recipient?.name ||
                            t(
                                channel === "global"
                                    ? "Global"
                                    : privateChat
                                    ? "Direct message"
                                    : "Conversation unavailable"
                            )}
                    </bdi>
                    <Icon name="up" size={15} />
                </button>
                {connectionStatus() ?? conversation()}
            </>
        );
    }

    function sidebar() {
        return (
            <>
                <div className="social-heading">
                    <h2 id="social-title">{t("Party and chat")}</h2>
                    {controls && (!connected || view === "people") && (
                        <button
                            className="plain float-chat"
                            type="button"
                            aria-label={t("Controls")}
                            title={t("Controls")}
                            onClick={controls}
                        >
                            <Icon name="game" size={20} />
                        </button>
                    )}
                    {view === "chat" && connected && (
                        <button
                            type="button"
                            className="plain float-chat"
                            title={t("Chat on screen")}
                            aria-label={t("Chat on screen")}
                            onClick={() => openSocial("chat")}
                        >
                            <svg
                                aria-hidden="true"
                                width="19"
                                height="19"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.65"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <path d="M7 4h10a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-7l-5 3v-3.5A4 4 0 0 1 3 14V8a4 4 0 0 1 4-4zM8 11h.1M12 11h.1M16 11h.1" />
                            </svg>
                        </button>
                    )}
                    {connected && (
                        <button
                            type="button"
                            className="plain people-toggle"
                            aria-label={t("People")}
                            aria-pressed={view === "people"}
                            onClick={() =>
                                choose(
                                    channel,
                                    view === "people" ? "chat" : "people"
                                )
                            }
                        >
                            <Icon name="people" />
                            {t("People")}{" "}
                            {directUnread > 0 && (
                                <span className="new-count">
                                    {directUnread}
                                </span>
                            )}
                        </button>
                    )}
                </div>
                {!connected && <PartyActions />}
                {connectionStatus() ?? (
                    <>
                        {tripNotice}
                        {invitations.map(invitation)}
                        {!groupsSupported && (
                            <p>
                                {t(
                                    "This lobby doesn’t support private parties. You can still share the public lobby link."
                                )}
                            </p>
                        )}
                        <PartyActions
                            key={creating ? "new" : party?.joinCode || channel}
                            party={
                                creating
                                    ? undefined
                                    : party ||
                                      (groups.length === 1
                                          ? groups[0]
                                          : undefined)
                            }
                            publicLobby={!groupsSupported && !party}
                            create={
                                groupsSupported &&
                                (creating ||
                                    (!groups.length && channel === "global"))
                                    ? () => create(true)
                                    : undefined
                            }
                            pending={pendingCopy}
                            busy={busy}
                        />
                        {channels}
                        {view === "people" ? (
                            <section
                                className="people-list"
                                aria-label={t("People")}
                            >
                                {conversation()}
                            </section>
                        ) : (
                            conversation()
                        )}
                    </>
                )}
            </>
        );
    }

    function back() {
        const qrBack =
            dialog.current?.querySelector<HTMLButtonElement>(
                "[data-pair-back]"
            );
        if (joining && qrBack) qrBack.click();
        else dismiss();
    }
    return (
        <>
            {preview}
            <SocialDialog
                data-console-dialog={mode}
                data-join-pad={joining ? joinPad : undefined}
                ref={dialog}
                aria-labelledby="social-title"
                onCancel={(event) => {
                    event.preventDefault();
                    back();
                }}
                onClick={(e) => {
                    if (e.target === e.currentTarget) dismiss();
                }}
                onKeyDown={(e) => {
                    if (e.key === "Escape" && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        back();
                    }
                }}
            >
                <div className="body" data-view={view}>
                    <div aria-hidden="true" className="grip" {...grip} />
                    <button
                        type="button"
                        aria-label={t("Close")}
                        className="plain dismiss"
                        onClick={dismiss}
                    >
                        <Icon name="close" size={24} />
                    </button>
                    {joining ? (
                        <PartyJoin
                            key={joinPad}
                            controller={joinPad}
                            close={close}
                            complete={() => {
                                choose(channel, "people");
                                finishJoin?.();
                            }}
                        />
                    ) : floating ? (
                        quickChat()
                    ) : (
                        sidebar()
                    )}
                    {!joining && connected && error && (
                        <p role="alert">{error}</p>
                    )}
                    {!joining && connected && !floating && notice && (
                        <p role="status">{notice}</p>
                    )}
                </div>
            </SocialDialog>
        </>
    );
}
