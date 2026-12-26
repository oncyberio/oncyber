import {
    Fragment,
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from "react";
import styled from "styled-components";
import Link from "@components/InAppLink";
import { useCyberTranslation } from "@components/context/I18nContext";
import { lobbyErrorMessage } from "@features/lobby/lobbyErrors";
import { groupLocationLabel } from "@features/lobby/lobbyGroupPresence";
import PersonPortrait from "@features/lobby/PersonPortrait";
import { useLocalPlayers } from "@features/local-players/LocalPlayers";
import { copyLink } from "@features/party-ui/copyLink";
import { partyInviteHref } from "@features/party-ui/partyLinks";
import type { PartyLine, PartyPerson } from "@features/party/partyLine";
import { ActionButton } from "@styles/brand";
import { sidebarRows } from "@styles/brand/sidebar";
import { baseTokens as base, landingTokens } from "@styles/tokens";
import EmptyState from "@ui/components/EmptyState";
import InlineError from "@ui/components/InlineError";
import Sidebar from "@ui/components/Sidebar";
import Icon from "../components/Icon";
import { faceOf } from "./AvatarLooks";
import { readyCount } from "./homeAction";
import { InviteCards } from "./PartyCards";
import type { SocialConnection } from "./SocialSession";
import { contacts, directKey, groupKey, type Contact } from "./SocialThreads";
import { usePartyActions, type PartyActions } from "./usePartyActions";

/** An invitation lapses after this long. It can then be sent again. */
const INVITE_MS = 120_000;
/** A name is found by eye among this many. Past them there is a search. */
const FEW = 6;
/** "Link copied" stays this long. */
const COPIED_MS = 2800;

interface Props {
    line: PartyLine | null;
    social: SocialConnection;
    /** The visitor's own picture, known before the lobby answers. */
    face?: string;
    /** Unread messages by conversation (SocialThreads.ts). */
    unread?: Record<string, number>;
    /** Someone on the stage was picked: `online-<id>` or `local-<pad>`. */
    person?: string;
    onPerson?: (id: string) => void;
    controls?: () => void;
    /** Opens the chat on a conversation (SocialThreads.ts). */
    chat: (thread: string) => void;
    /** An offered lobby trip, on a lobby that has them. */
    notice?: ReactNode;
    close: () => void;
}

/**
 * The Party page: who is in, how to bring someone, and who is around. It
 * leaves the stage in view beside it, so a friend who joins is seen arriving.
 */
export default function PartySidebar({
    line,
    social,
    face,
    unread = {},
    person,
    onPerson,
    controls,
    chat,
    notice,
    close,
}: Props) {
    const { t } = useCyberTranslation();
    // A lobby without parties still has people, a chat and a public link.
    const party = line?.supported ? line : null;
    const view = party?.view;
    useStagePresses(onPerson);
    // An empty ID gains its first value while the visitor may already be
    // tabbing or copying a link. Reset private controls only when leaving
    // an established session, and never restart the dialog's entrance.
    const [session, setSession] = useState({
        id: social.sessionId,
        revision: 0,
    });
    if (session.id !== social.sessionId)
        setSession({
            id: social.sessionId,
            revision: session.id ? session.revision + 1 : session.revision,
        });
    return (
        <Sidebar
            title={t("Party")}
            note={
                view &&
                t("{count} of {limit}", {
                    count: view.members.length,
                    limit: party.limit,
                })
            }
            side="left"
            shade={false}
            onClose={close}
            data-console-dialog="party"
        >
            <Party
                key={session.revision}
                {...{ party, social, face, unread, person, controls, chat }}
                notice={notice}
            />
        </Sidebar>
    );
}

/** The sidebar lies over the whole page. A press on someone beside it shows
 * that person here, where any other press outside closes it. */
function useStagePresses(show?: (id: string) => void) {
    const latest = useRef(show);
    latest.current = show;
    useEffect(() => {
        function press(event: PointerEvent) {
            const surface = event.target;
            if (
                !latest.current ||
                !(surface instanceof Element) ||
                !surface.matches('dialog[data-console-dialog="party"]')
            )
                return;
            const under = document
                .elementsFromPoint(event.clientX, event.clientY)
                .map((el) => el.closest<HTMLElement>("[data-console-person]"))
                .find(Boolean);
            if (!under) return;
            event.stopPropagation();
            latest.current(under.dataset.consolePerson);
        }
        window.addEventListener("pointerdown", press, true);
        return () => window.removeEventListener("pointerdown", press, true);
    }, []);
}

function Party({
    party,
    social,
    face,
    unread,
    person,
    controls,
    chat,
    notice,
}: Pick<
    Props,
    "social" | "face" | "unread" | "person" | "controls" | "chat" | "notice"
> & { party: PartyLine | null }) {
    const { t } = useCyberTranslation();
    const body = useRef<HTMLDivElement>(null);
    const actions = usePartyActions(party);
    const { ask, waiting, failure } = actions;
    const { players, sessionId, messages, status } = social;
    const people = useMemo(
        () => contacts(social),
        [players, sessionId, messages]
    );
    const view = party?.view;
    const members = view?.members ?? [];
    const self = members.find((member) => member.self);
    const leader = members.find((member) => member.leader);
    const others = members.length > 1;
    const faceFor = (member: PartyPerson) =>
        member.self ? face : faceOf(member);
    const welcoming = !!party && !others;
    const full = !!view && members.length >= party.limit;
    const play = view?.play?.joined === false ? view.play : undefined;
    // On an older server nobody waits for anyone, so nobody says it.
    const follows = !!party?.lasting && others && !view.leader && !play;
    const ready = readyCount(members);
    // One white button. An invitation above asks its own question first.
    const main = party?.invites.length ? undefined : ("white" as const);
    const preferred = person ? undefined : "";

    // A control can go away with what it did. Keep keys and controllers in
    // the sidebar: on what most people come for.
    useEffect(() => {
        if (
            document.activeElement === document.body &&
            !document.querySelector("[data-player-setup][open]")
        )
            (
                body.current?.querySelector<HTMLElement>("[data-preferred]") ??
                body.current?.querySelector<HTMLElement>("button")
            )?.focus({ preventScroll: true });
    });
    const beside = (at: string) =>
        failure?.at === at && (
            <InlineError
                message={failure.message}
                onRetry={failure.retry}
                retryLabel={t("Retry")}
            />
        );

    function state() {
        if (!party)
            return t(
                "Parties aren’t available here right now. You can still share the lobby."
            );
        if (!others) return t("Play together");
        if (!party.lasting) return t("Go to a game together from the lobby.");
        if (play)
            return t("The party is playing {title}.", {
                title: play.destination.title,
            });
        if (view.leader)
            return ready === members.length
                ? t("Everyone is ready.")
                : t("{ready} of {count} ready", {
                      ready,
                      count: members.length,
                  });
        return t(
            self?.ready
                ? "Waiting for {name} to pick a game."
                : "{name} picks the game.",
            { name: leader?.name ?? view.name }
        );
    }

    return (
        <Body ref={body}>
            {notice}
            <InviteCards line={party} preferred={!person} />
            <div className="intro" data-welcome={welcoming || undefined}>
                <Faces
                    people={
                        members.length
                            ? members.map((member) => ({
                                  id: member.id,
                                  name: member.name,
                                  face: faceFor(member),
                              }))
                            : [{ id: sessionId, name: t("You"), face }]
                    }
                    full={full}
                    welcoming={welcoming}
                />
                <p role="status">
                    {others && (
                        <strong>
                            <bdi>{view.name}</bdi>
                        </strong>
                    )}
                    {state()}
                </p>
            </div>
            {play && (
                <div className="main">
                    <ActionButton
                        as={Link}
                        href={play.href}
                        $variant={main}
                        $shape="pill"
                        data-preferred={preferred}
                    >
                        {t("Join {title}", { title: play.destination.title })}
                    </ActionButton>
                </div>
            )}
            {follows && (
                <div className="main">
                    <ActionButton
                        $variant={self?.ready ? undefined : main}
                        $shape="pill"
                        data-preferred={preferred}
                        aria-pressed={!!self?.ready}
                        aria-disabled={waiting("ready") || undefined}
                        onClick={() =>
                            ask("ready", (line) => line.setReady(!self?.ready))
                        }
                    >
                        <Icon name="check" size={18} />
                        {t(self?.ready ? "Ready" : "I’m ready")}
                    </ActionButton>
                    {beside("ready")}
                </div>
            )}
            <InviteLink
                {...{ party, actions, full }}
                variant={follows || play ? undefined : main}
                preferred={follows || play ? undefined : preferred}
            />
            {others && (
                <Section title={t("In the party")}>
                    {members.map((member) => (
                        <Member
                            key={member.id}
                            {...{ member, party, social, actions, chat }}
                            face={faceFor(member)}
                            reachable={!!people.get(member.id)?.online}
                            unread={unread[directKey(member.id)]}
                            picked={person === "online-" + member.id}
                        />
                    ))}
                    <button
                        type="button"
                        className="option"
                        onClick={() => chat(groupKey(view.id))}
                    >
                        <Icon name="chat" />
                        <span>{t("Party chat")}</span>
                        <small>{unread[groupKey(view.id)] || null}</small>
                    </button>
                </Section>
            )}
            <LocalPlayers controls={controls} person={person} />
            {/* Connection progress occupies the space where the lobby list
                will appear. The invitation and local controls stay put. */}
            <Connection social={social} />
            {status === "connected" && (
                <LobbyPeople
                    {...{ party, people, unread, actions, full, chat }}
                />
            )}
            {view && (
                <section>
                    <button
                        type="button"
                        className="option more"
                        aria-disabled={waiting("leave") || undefined}
                        onClick={() => ask("leave", (line) => line.leave())}
                    >
                        <Icon name="signout" />
                        <span>{t("Leave party")}</span>
                    </button>
                    {beside("leave")}
                </section>
            )}
        </Body>
    );
}

/** Who is in, and an empty place for whoever comes next. */
function Faces({
    people,
    full,
    welcoming,
}: {
    people: readonly { id: string; name: string; face?: string }[];
    full: boolean;
    welcoming: boolean;
}) {
    const shown = people.slice(0, 3);
    const more = people.length - shown.length;
    return (
        <span className="faces" aria-hidden="true">
            {welcoming ? (
                <PersonPortrait
                    name={shown[0].name}
                    avatar={shown[0].face}
                    size={64}
                />
            ) : (
                shown.map(({ id, name, face }) => (
                    <PersonPortrait
                        key={id}
                        name={name}
                        avatar={face}
                        size={44}
                    />
                ))
            )}
            {more > 0 && <b>+{more}</b>}
            {!full && (
                <i>
                    <Icon name="plus" size={welcoming ? 24 : 18} />
                </i>
            )}
        </span>
    );
}

function Connection({ social }: { social: SocialConnection }) {
    const { t } = useCyberTranslation();
    if (social.status === "connected") return null;
    if (social.status === "connecting")
        return (
            <p className="connection" role="status">
                {t("Connecting…")}
            </p>
        );
    return (
        <InlineError
            message={lobbyErrorMessage(social.error, t("You’re offline."))}
            // Someone who was asked to leave can't come back by trying again.
            onRetry={social.stopped === "removed" ? undefined : social.retry}
            retryLabel={t("Retry")}
        />
    );
}

/** One press starts a party when there is none, and copies its link. */
function InviteLink({
    party,
    actions,
    full,
    variant,
    preferred,
}: {
    party: PartyLine | null;
    actions: PartyActions;
    full: boolean;
    variant?: "white";
    preferred?: string;
}) {
    const { t } = useCyberTranslation();
    const [state, setState] = useState<"making" | "copied">();
    const [manual, setManual] = useState("");
    const [failed, setFailed] = useState("");
    const open = useRef(true);
    const code = party?.view?.joinCode;
    useEffect(() => {
        open.current = true;
        return () => void (open.current = false);
    }, []);
    useEffect(() => {
        if (state !== "copied") return;
        const timer = setTimeout(() => setState(undefined), COPIED_MS);
        return () => clearTimeout(timer);
    }, [state]);
    const lobby = () => window.location.origin + "/?lobby=1";
    async function copy() {
        if (state === "making") return;
        setState("making");
        setFailed("");
        setManual("");
        const link = party
            ? actions.party().then(({ view }) => partyInviteHref(view.joinCode))
            : Promise.resolve(lobby());
        try {
            await copyLink(link);
            if (open.current) setState("copied");
        } catch (error) {
            // The link may be there although the browser wouldn't copy it.
            const href = await link.catch(() => "");
            if (!open.current) return;
            setState(undefined);
            if (href) setManual(href);
            else
                setFailed(
                    lobbyErrorMessage(
                        error,
                        t("Couldn’t start a party. Try again.")
                    )
                );
        }
    }
    async function share() {
        const url = party ? partyInviteHref(code) : lobby();
        try {
            await navigator.share({
                title: party?.view?.name || t("Oncyber lobby"),
                url,
            });
        } catch (error) {
            if (error?.name !== "AbortError") setManual(url);
        }
    }
    if (full)
        return (
            <p className="connection" role="status">
                {t("The party is full.")}
            </p>
        );
    const made = !party || !!code;
    const shares =
        made && typeof navigator !== "undefined" && !!navigator.share;
    return (
        <div className="main">
            <div className="row">
                <ActionButton
                    $variant={variant}
                    $shape="pill"
                    data-preferred={preferred}
                    data-invite-link=""
                    aria-disabled={state === "making" || undefined}
                    onClick={copy}
                >
                    <Icon
                        name={state === "copied" ? "check" : "link"}
                        size={18}
                    />
                    <span aria-live="polite">
                        {t(
                            state === "copied"
                                ? "Link copied"
                                : state === "making" && !made
                                ? "Starting a party…"
                                : !party
                                ? "Copy lobby link"
                                : code
                                ? "Copy invite link"
                                : "Invite with a link"
                        )}
                    </span>
                </ActionButton>
                {shares && (
                    <ActionButton
                        $shape="pill"
                        className="round"
                        aria-label={t("Share link")}
                        title={t("Share link")}
                        onClick={share}
                    >
                        <Icon name="share" size={18} />
                    </ActionButton>
                )}
            </div>
            <InlineError
                message={failed}
                onRetry={copy}
                retryLabel={t("Retry")}
            />
            {manual ? (
                <label>
                    {t("Copy this link manually")}
                    <input
                        readOnly
                        value={manual}
                        onFocus={(event) => event.currentTarget.select()}
                    />
                </label>
            ) : (
                <small>
                    {t(
                        party
                            ? "Anyone with this link can join."
                            : "It opens the public lobby."
                    )}
                </small>
            )}
        </div>
    );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
    const id = useId();
    return (
        <section aria-labelledby={id}>
            <h3 id={id}>{title}</h3>
            {children}
        </section>
    );
}

/** A friend in the party. A press opens what can be done with them. */
function Member({
    member,
    face,
    party: { lasting, view },
    social,
    actions: { ask, waiting, failure },
    chat,
    reachable,
    unread = 0,
    picked,
}: {
    member: PartyPerson;
    face?: string;
    party: PartyLine;
    social: SocialConnection;
    actions: PartyActions;
    chat: Props["chat"];
    /** They are in the lobby's own list, so a direct message gets there. */
    reachable: boolean;
    unread?: number;
    picked: boolean;
}) {
    const { t } = useCyberTranslation();
    const row = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(picked);
    const controls = useId();
    const { id, name, self, leader, ready, away, playing } = member;
    useEffect(() => {
        if (!picked) return;
        setOpen(true);
        row.current?.focus({ preventScroll: true });
        row.current?.scrollIntoView?.({ block: "nearest" });
    }, [picked]);
    const place = groupLocationLabel(
        social.groups
            .find((group) => group.id === view.id)
            ?.members.find((other) => other.id === id)?.location
    );
    const state = [
        self && t("You"),
        lasting && leader && t("Leader"),
        away
            ? t("Away")
            : playing
            ? t("Playing")
            : lasting && ready && !leader && t("Ready"),
    ]
        .filter(Boolean)
        .join(" · ");
    const who = (
        <>
            <PersonPortrait name={name} avatar={face} size={32} />
            <span>
                <bdi title={name}>{name}</bdi>
                {place && !away && <small>{t(place)}</small>}
            </span>
            <small data-ready={(lasting && ready && !away) || undefined}>
                {state}
            </small>
        </>
    );
    if (self) return <div className="option still">{who}</div>;
    const lead = "leader-" + id;
    return (
        <div data-away={away || undefined}>
            <button
                type="button"
                className="option"
                ref={row}
                data-preferred={picked ? "" : undefined}
                aria-expanded={open}
                aria-controls={open ? controls : undefined}
                onClick={() => setOpen(!open)}
            >
                {who}
            </button>
            {open && (
                <div className="doing" id={controls}>
                    <ActionButton
                        $shape="pill"
                        onClick={() =>
                            chat(reachable ? directKey(id) : groupKey(view.id))
                        }
                    >
                        <Icon name="chat" size={16} />
                        {t(reachable ? "Message" : "Party chat")}
                        {reachable && unread > 0 && <b>{unread}</b>}
                    </ActionButton>
                    {lasting && view.leader && !away && (
                        <ActionButton
                            $shape="pill"
                            aria-disabled={waiting(lead) || undefined}
                            onClick={() =>
                                ask(lead, (line) => line.makeLeader(id))
                            }
                        >
                            {t("Make leader")}
                        </ActionButton>
                    )}
                    {failure?.at === lead && (
                        <InlineError
                            message={failure.message}
                            onRetry={failure.retry}
                            retryLabel={t("Retry")}
                        />
                    )}
                </div>
            )}
        </div>
    );
}

/** Players with their own controller on this screen. Setting one up has its
 * own window (features/local-players). */
function LocalPlayers({
    controls,
    person,
}: {
    controls?: () => void;
    person?: string;
}) {
    const { t } = useCyberTranslation();
    const local = useLocalPlayers();
    const picked = useRef<HTMLButtonElement>(null);
    useEffect(() => picked.current?.focus(), [person]);
    if (!local) return null;
    const { session, devices, nextSlot, open } = local;
    return (
        <Section title={t("On this screen")}>
            {session.players.map((player, seat) => {
                const connected = devices.includes(player.controller);
                const here = person === "local-" + player.controller;
                return (
                    <button
                        key={player.controller}
                        type="button"
                        className="option"
                        aria-haspopup="dialog"
                        ref={here ? picked : undefined}
                        data-preferred={here ? "" : undefined}
                        onClick={() => open(player.controller)}
                    >
                        <b className="seat">P{seat + 2}</b>
                        <span>
                            <bdi title={player.name}>{player.name}</bdi>
                            {!connected && (
                                <small>{t("Controller disconnected")}</small>
                            )}
                        </span>
                        <small>{t(connected ? "Manage" : "Reconnect")}</small>
                    </button>
                );
            })}
            {!!nextSlot && (
                <button
                    type="button"
                    className="option"
                    data-local-launch=""
                    aria-haspopup="dialog"
                    onClick={() => open()}
                >
                    <Icon name="plus" />
                    <span>
                        {t(
                            session.players.length
                                ? "Add another player"
                                : "Play locally"
                        )}
                    </span>
                    <Icon name="forward" size={18} />
                </button>
            )}
            {controls && (
                <button
                    type="button"
                    className="option"
                    aria-haspopup="dialog"
                    onClick={controls}
                >
                    <Icon name="game" />
                    <span>{t("Controls")}</span>
                    <Icon name="forward" size={18} />
                </button>
            )}
        </Section>
    );
}

/** Everyone else who is around: to write to, and to ask into the party. */
function LobbyPeople({
    party,
    people,
    unread,
    actions: { ask, party: start, waiting, failure },
    full,
    chat,
}: {
    party: PartyLine | null;
    people: ReadonlyMap<string, Contact>;
    unread: Record<string, number>;
    actions: PartyActions;
    full: boolean;
    chat: Props["chat"];
}) {
    const { t } = useCyberTranslation();
    const [query, setQuery] = useState("");
    /** Until when each invitation is open. */
    const [invited, setInvited] = useState<Record<string, number>>({});
    const view = party?.view;
    // Only the leader adds people by name. Everyone can pass on the link.
    const invites = !!party && !full && (!view || view.leader);
    const count = (id: string) => unread[directKey(id)] || 0;
    const others = [...people.values()]
        .filter(({ id }) => !view?.members.some((member) => member.id === id))
        .sort((a, b) => count(b.id) - count(a.id));
    const found = others.filter(({ name }) =>
        name.toLowerCase().includes(query.trim().toLowerCase())
    );
    useEffect(() => {
        const next = Math.min(...Object.values(invited));
        if (!Number.isFinite(next)) return;
        const timer = setTimeout(
            () =>
                setInvited((old) =>
                    Object.fromEntries(
                        Object.entries(old).filter(([, end]) => end > next)
                    )
                ),
            next - Date.now()
        );
        return () => clearTimeout(timer);
    }, [invited]);
    async function invite({ id }: Contact) {
        // The first invitation starts the party.
        const sent = await ask(id, async (line) =>
            (view ? line : await start()).invite(id)
        );
        if (sent)
            setInvited((old) => ({ ...old, [id]: Date.now() + INVITE_MS }));
    }
    return (
        <Section title={t("In the lobby")}>
            {(others.length > FEW || query) && (
                <input
                    type="search"
                    aria-label={t("Find people")}
                    placeholder={t("Search by name")}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                />
            )}
            {!found.length && (
                <EmptyState
                    icon={<Icon name="people" size={20} />}
                    title={t(
                        query
                            ? "No people match your search."
                            : "No one else is here yet."
                    )}
                    detail={
                        !query && party && !full
                            ? t("Send a friend your link.")
                            : undefined
                    }
                />
            )}
            {found.map((peer) => {
                const { id, name, online } = peer;
                const asked = !!invited[id];
                return (
                    <Fragment key={id}>
                        <div className="option still">
                            <PersonPortrait
                                name={name}
                                avatar={faceOf(peer)}
                                size={32}
                            />
                            <span>
                                <bdi title={name}>{name}</bdi>
                                {!online && <small>{t("Away")}</small>}
                            </span>
                            <span className="buttons">
                                <button
                                    type="button"
                                    className="message"
                                    aria-label={t("Message {name}", { name })}
                                    title={t("Message {name}", { name })}
                                    onClick={() => chat(directKey(id))}
                                >
                                    <Icon name="chat" size={18} />
                                    {count(id) > 0 && <b>{count(id)}</b>}
                                </button>
                                {invites && online && (
                                    <ActionButton
                                        $shape="pill"
                                        aria-disabled={
                                            asked || waiting(id) || undefined
                                        }
                                        aria-label={t(
                                            asked
                                                ? "{name} is invited"
                                                : "Invite {name}",
                                            { name }
                                        )}
                                        onClick={() => {
                                            if (!asked) void invite(peer);
                                        }}
                                    >
                                        {t(asked ? "Invited" : "Invite")}
                                    </ActionButton>
                                )}
                            </span>
                        </div>
                        {failure?.at === id && (
                            <InlineError
                                message={failure.message}
                                onRetry={failure.retry}
                                retryLabel={t("Retry")}
                            />
                        )}
                    </Fragment>
                );
            })}
        </Section>
    );
}

const Body = styled.div`
    ${sidebarRows}
    display: flex;
    flex-direction: column;
    gap: 12px;
    section {
        margin-top: 12px;
    }
    .intro {
        padding-bottom: 12px;
        border: 0;
        strong {
            display: block;
            color: var(--oc-ink);
            font-weight: ${base.font.weight.medium};
        }
    }
    .faces {
        display: flex;
        flex: none;
        > * {
            box-shadow: 0 0 0 3px var(--oc-panel);
        }
        > :not(:first-child) {
            margin-inline-start: -12px;
        }
        > :is(b, i) {
            box-sizing: border-box;
            display: grid;
            place-items: center;
            width: 44px;
            height: 44px;
            border-radius: 50%;
            background: var(--oc-surface);
            color: var(--oc-secondary);
        }
        > i {
            border: 1.5px dashed ${base.color.line.selected};
            background: var(--oc-panel);
        }
    }
    .intro[data-welcome] {
        flex-direction: column;
        text-align: center;
        gap: 12px;
        padding-block: 16px 4px;
        .faces > i {
            width: 64px;
            height: 64px;
            color: var(--oc-ink);
            background: var(--oc-surface);
        }
        p {
            color: var(--oc-ink);
            font-size: ${landingTokens.console.type.panel.title};
            font-weight: ${base.font.weight.medium};
            letter-spacing: ${landingTokens.console.type.panel.titleTracking};
        }
        + .main > small {
            text-align: center;
        }
        @media (max-height: ${base.breakpoint.phone}px) {
            flex-direction: row;
            padding-block: 0;
        }
    }
    b {
        font-weight: ${base.font.weight.medium};
        font-variant-numeric: tabular-nums;
    }
    .connection {
        padding: 0 8px;
    }
    .main {
        display: grid;
        gap: 8px;
        > small {
            padding: 0 8px;
            color: var(--oc-muted);
            font-size: ${base.font.size.md}px;
        }
        label {
            margin: 0 8px;
            color: var(--oc-secondary);
            font-weight: ${base.font.weight.regular};
        }
        input {
            margin-top: 8px;
        }
    }
    .main > :is(button, a),
    .main > .row > * {
        min-height: 46px;
        font-size: 15px;
    }
    .main > .row {
        display: flex;
        gap: 8px;
        > :first-child {
            flex: 1;
        }
        > .round {
            width: 46px;
            padding: 0;
        }
    }
    /* Portraits, seats and icons share one column, so the names line up. */
    .option {
        gap: 12px;
        margin: 0;
        padding-block: 8px;
        > svg:first-child {
            box-sizing: content-box;
            padding-inline: 5px;
        }
        bdi,
        > span > small {
            display: block;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        > span > small {
            color: var(--oc-muted);
            font-size: ${base.font.size.sm}px;
            font-weight: ${base.font.weight.regular};
        }
        > .seat:first-child {
            display: grid;
            place-items: center;
            width: 32px;
            height: 32px;
            border-radius: 50%;
            background: ${base.color.line.soft};
            font-size: ${base.font.size.md}px;
        }
        > .buttons {
            flex: none;
            display: flex;
            align-items: center;
            gap: 6px;
        }
    }
    .option.still {
        cursor: default;
        &:hover {
            background: none;
        }
    }
    .option > [data-ready] {
        color: ${landingTokens.console.active};
    }
    [data-away] .option {
        opacity: 0.6;
    }
    .doing {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        padding: 2px 12px 10px 56px;
    }
    .message {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        min-width: 40px;
        height: 40px;
        padding: 0 8px;
        border: 0;
        border-radius: 20px;
        background: none;
        color: var(--oc-secondary);
        font: inherit;
        cursor: pointer;
        &:hover {
            color: var(--oc-ink);
            background: var(--oc-hover);
        }
        b {
            color: var(--oc-ink);
        }
    }
`;
