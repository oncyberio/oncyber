import { ChatButton as FacesButton } from "@features/social/ChatButton";
import MicGlass from "@features/social/MicGlass";
import type { ChatPresence } from "@features/social/chatPresence";
import { useId } from "react";
import type { LobbyMic } from "@features/lobby/useLobbyMic";
import Link from "@components/InAppLink";
import { useCyberTranslation } from "@components/context/I18nContext";
import { useLocalPlayers } from "@features/local-players/LocalPlayers";
import ExperienceControlIcon from "@ui/components/ExperienceControlIcon";
import InlineError from "@ui/components/InlineError";
import { setControllerPanelOpen } from "@features/controller/controllerStore";
import { usePadConnected } from "@features/controller/usePadConnected";
import ControllerGlyph from "../components/ControllerGlyph";
import Icon from "../components/Icon";
import type { LandingCard } from "../types";
import Hint from "./Hint";
import type { HomeAction, HomeNote } from "./homeAction";
import type { Navigation } from "./navigation";
import { PadOr } from "@features/controller/PadGlyph";
import { shortcuts } from "./shortcuts";
import { orbitMs } from "./useJump";
import type { PartyFailure } from "./usePartyActions";

type Tab = Navigation["previous"] | "create";
export function Tabs({
    tabs,
    active,
    select,
}: {
    tabs: Navigation["previous"][];
    active: Tab;
    select: (value: Tab) => void;
}) {
    const { t } = useCyberTranslation();
    return (
        <nav aria-label={t("Main")}>
            <Hint name="sections" />
            {tabs.map((value) => (
                <button
                    key={value}
                    className="plain"
                    aria-pressed={value === active}
                    onClick={() => select(value)}
                >
                    {t(value)}
                </button>
            ))}
            <button
                className="plain create-tab"
                aria-pressed={active === "create"}
                onClick={() => select("create")}
            >
                <Icon name="plus" />
                {t("Create")}
            </button>
            <Hint name="sections" part={1} />
        </nav>
    );
}

/** How many wait behind a button. A number for the eye, words for the ear. */
function Badge({
    id,
    count,
    words,
}: Record<"id" | "words", string> & { count: number }) {
    if (!count) return null;
    return (
        <>
            <span hidden id={id}>
                {words}
            </span>
            <span className="unread" aria-hidden="true">
                {count > 99 ? "99+" : count}
            </span>
        </>
    );
}

export function Tools({ search }: { search: () => void }) {
    const { t } = useCyberTranslation();
    return (
        <button
            className="plain find tool-icon"
            aria-label={t("Search")}
            aria-keyshortcuts={shortcuts.search.key}
            title={t("Search")}
            onClick={search}
        >
            <Icon name="search" />
            <Hint name="search" />
        </button>
    );
}

interface ChatProps {
    presence?: ChatPresence;
    open: boolean;
    unread: number;
    toggle: () => void;
}

/** The chat opens out of this button, and it becomes the way out. */
export function ChatButton({ open, unread, toggle, presence }: ChatProps) {
    const { t } = useCyberTranslation();
    const unreadId = useId();
    const label = t(open ? "Close chat" : "Chat");
    // Open, the chat itself says which conversation has something new.
    const waiting = open ? 0 : unread;
    return (
        <FacesButton
            home
            open={open}
            presence={presence}
            className="plain"
            data-console-chat=""
            aria-expanded={open}
            aria-label={
                !open && presence?.count > 1
                    ? label +
                      ", " +
                      t("{count} online", { count: presence.count })
                    : label
            }
            aria-keyshortcuts={shortcuts.chat.key}
            aria-describedby={waiting ? unreadId : undefined}
            onClick={toggle}
        >
            <Badge
                id={unreadId}
                count={waiting}
                words={t("{count} unread", { count: unread })}
            />
            {!open && <Hint name="chat" />}
        </FacesButton>
    );
}

/** The setup guide before pairing, controller settings once connected. */
function ControllerButton() {
    const { t } = useCyberTranslation();
    const connected = usePadConnected();
    const label = t(connected ? "Controller settings" : "Connect a controller");
    return (
        <button
            type="button"
            className="plain"
            data-console-controller=""
            data-connected={connected || undefined}
            aria-label={label}
            title={label}
            aria-haspopup="dialog"
            onClick={() => setControllerPanelOpen(true)}
        >
            <ControllerGlyph size={30} />
        </button>
    );
}

interface PartyButtonProps {
    party: () => void;
    partyOpen: boolean;
    /** A party can already exist while its host is waiting for friends. */
    inParty?: boolean;
    /** Friends in the party, the visitor not among them. */
    friends?: number;
    /** Parties that ask the visitor in. */
    invites?: number;
}

export function PartyButton({
    party,
    partyOpen,
    inParty,
    friends = 0,
    invites = 0,
}: PartyButtonProps) {
    const { t } = useCyberTranslation();
    const guests = useLocalPlayers()?.session.players.length ?? 0;
    const companions = guests + friends;
    const label = t("Party");
    const countId = useId();
    const invitesId = useId();
    // The floor and chat menu already offer invitations. Only show a
    // separate party control once there's a group or an invite to manage.
    if (!inParty && !companions && !invites) return null;
    const descriptions = [companions > 0 && countId, invites > 0 && invitesId]
        .filter(Boolean)
        .join(" ");
    return (
        <button
            type="button"
            className="plain"
            data-console-party=""
            title={label}
            aria-label={label}
            aria-expanded={partyOpen}
            aria-keyshortcuts={shortcuts.party.key}
            aria-describedby={descriptions || undefined}
            aria-haspopup="dialog"
            onClick={party}
        >
            {label}
            {companions > 0 && (
                <span
                    id={countId}
                    className="local-count"
                    aria-label={t(
                        friends ? "{count} in party" : "{count} local players",
                        { count: companions + 1 }
                    )}
                >
                    {companions + 1}
                </span>
            )}
            <Badge
                id={invitesId}
                count={invites}
                words={t(
                    invites === 1 ? "1 invitation" : "{count} invitations",
                    { count: invites }
                )}
            />
        </button>
    );
}

/** The one quiet thing that a party adds beside the main button. */
function PartyNote({
    note,
    busy,
    setReady,
    trip,
}: {
    note: HomeNote;
    busy?: boolean;
    setReady: (ready: boolean) => void;
    trip: () => void;
}) {
    const { t } = useCyberTranslation();
    switch (note.kind) {
        case "join":
            return (
                <Link className="plain party-note" href={note.href}>
                    {t("Join {title}", { title: note.title })}
                </Link>
            );
        case "ready":
            return (
                <button
                    type="button"
                    className="plain party-note"
                    aria-pressed={note.ready}
                    aria-disabled={busy || undefined}
                    onClick={() => setReady(!note.ready)}
                >
                    <Icon name="check" />
                    {t(note.ready ? "Ready" : "I’m ready")}
                    {note.ready && (
                        <small>
                            {t("Waiting for {name}", { name: note.leader })}
                        </small>
                    )}
                </button>
            );
        case "count":
            return (
                <span className="party-note" role="status">
                    {note.ready === note.count
                        ? t("Everyone is ready.")
                        : t("{ready} of {count} ready", {
                              ready: note.ready,
                              count: note.count,
                          })}
                </span>
            );
        case "reason":
            return (
                <span className="party-note" data-reason="">
                    {note.people > 1
                        ? t("{reason}, you are {count}", {
                              reason: t(note.text),
                              count: note.people,
                          })
                        : t(note.text)}
                </span>
            );
        case "trip":
            return (
                <button
                    type="button"
                    className="plain party-note"
                    onClick={trip}
                >
                    <Icon name="plus" />
                    {t("Invite party")}
                </button>
            );
    }
}

interface Props extends PartyButtonProps {
    chat?: ChatProps;
    mic?: LobbyMic;
    /** Where the chat opens, between its button and the controller. */
    chatDock?: (element: HTMLDivElement | null) => void;
    current: LandingCard | null;
    /** What the main button does. A template opens by `launch` instead. */
    plan?: HomeAction;
    /** What it says. */
    action: string;
    /** The party is on its way. */
    starting?: boolean;
    launch: () => void;
    /** The leader takes everyone along. */
    bring: () => void;
    /** The same through the lobby, on a server without lasting parties. */
    trip: () => void;
    setReady: (ready: boolean) => void;
    readying?: boolean;
    /** What the party couldn't do just now. */
    failure?: PartyFailure;
    muted: boolean;
    toggle: () => void;
    showBack?: boolean;
    details: () => void;
    setDeparting?: (active: boolean) => void;
    onTravel?: () => void;
    back: () => void;
}
export function Footer({
    current,
    plan,
    action,
    starting,
    launch,
    bring,
    trip,
    setReady,
    readying,
    failure,
    chat,
    chatDock,
    mic,
    muted,
    toggle,
    showBack = true,
    details,
    setDeparting,
    onTravel,
    back,
    ...party
}: Props) {
    const { t } = useCyberTranslation();
    const sound = t(muted ? "Enable sound" : "Mute sound");
    const primary = (
        <>
            <Hint name="select" />
            {action}
        </>
    );
    return (
        <footer>
            <div className="utility">
                <div className="social">
                    {chat && <ChatButton {...chat} />}
                    <div className="chat-dock" ref={chatDock} />
                    {mic && (
                        <button
                            className="plain"
                            type="button"
                            data-console-mic=""
                            title={t(mic.label)}
                            aria-label={t(mic.label)}
                            aria-pressed={mic.pressed}
                            aria-busy={mic.busy}
                            disabled={mic.busy}
                            onClick={mic.toggle}
                        >
                            <MicGlass />
                            <ExperienceControlIcon
                                name={mic.live ? "mic" : "mic-off"}
                                size={23}
                            />
                        </button>
                    )}
                    <ControllerButton />
                </div>
                <button
                    className="plain"
                    title={sound}
                    aria-label={sound}
                    onClick={toggle}
                >
                    <Icon name={muted ? "muted" : "sound"} strokeWidth="1.7" />
                </button>
                <Link
                    href="/about"
                    className="plain"
                    aria-label={t("About Oncyber")}
                    title={t("About Oncyber")}
                >
                    <ExperienceControlIcon name="info" />
                    <span className="about-label">{t("About")}</span>
                </Link>
                <PartyButton {...party} />
            </div>
            <div className="shortcuts">
                {current ? (
                    <>
                        {failure && (
                            <InlineError
                                className="party-error"
                                message={failure.message}
                                onRetry={failure.retry}
                                retryLabel={t("Retry")}
                            />
                        )}
                        {plan?.note && (
                            <PartyNote
                                note={plan.note}
                                busy={readying}
                                setReady={setReady}
                                trip={trip}
                            />
                        )}
                        <button
                            className="plain details"
                            onClick={details}
                            aria-label={t("Details")}
                            aria-keyshortcuts={shortcuts.details.key}
                        >
                            <Hint name="details" />
                            <span>{t("Details")}</span>
                        </button>
                        {!plan ? (
                            <button
                                className="launch"
                                data-launch=""
                                data-template=""
                                disabled={current.opening}
                                onClick={launch}
                            >
                                {primary}
                            </button>
                        ) : starting || plan.kind !== "go" ? (
                            <button
                                className="launch"
                                data-launch=""
                                aria-disabled={starting || undefined}
                                onClick={() => {
                                    if (starting) return;
                                    if (plan.kind === "trip") trip();
                                    else bring();
                                }}
                            >
                                {primary}
                            </button>
                        ) : (
                            <Link
                                className="launch"
                                data-launch=""
                                href={plan.href}
                                spaceEntrance={
                                    setDeparting && {
                                        title: plan.title ?? current.title,
                                        onStart: onTravel,
                                        departure: {
                                            duration: orbitMs,
                                            setActive: setDeparting,
                                        },
                                    }
                                }
                            >
                                {primary}
                            </Link>
                        )}
                    </>
                ) : (
                    showBack && (
                        <button
                            className="plain"
                            aria-keyshortcuts="Escape"
                            onClick={back}
                        >
                            <Hint name="back" />
                            {t("Back")}
                        </button>
                    )
                )}
            </div>
        </footer>
    );
}
