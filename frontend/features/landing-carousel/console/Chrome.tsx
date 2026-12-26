import { useId } from "react";
import Link from "@components/InAppLink";
import { useCyberTranslation } from "@components/context/I18nContext";
import Icon from "../components/Icon";
import type { LandingCard } from "../types";
import { orbitMs } from "./useJump";
import type { Navigation } from "./navigation";
import { useLocalPlayers } from "@features/local-players/LocalPlayers";
import { PadGlyph, PadOr } from "@features/controller/PadGlyph";
import { buttonLabel, type PadFamily } from "../../../../games/runtime/src/pad";

type Tab = Navigation["previous"] | "create";
export function Tabs({
    tabs,
    hints,
    family = "generic",
    active,
    select,
}: {
    tabs: Navigation["previous"][];
    hints: boolean;
    family?: PadFamily;
    active: Tab;
    select: (value: Tab) => void;
}) {
    const { t } = useCyberTranslation();
    return (
        <nav aria-label={t("Main")}>
            {hints && (
                <kbd aria-hidden="true">
                    {buttonLabel("left-bumper", family, { exact: true })}
                </kbd>
            )}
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
            {hints && (
                <kbd aria-hidden="true">
                    {buttonLabel("right-bumper", family, { exact: true })}
                </kbd>
            )}
        </nav>
    );
}

export function Tools({
    search,
    warm,
    enter,
}: {
    search: () => void;
    warm: () => void;
    enter: () => void;
}) {
    const { t } = useCyberTranslation();
    return (
        <>
            <button
                className="plain find tool-icon"
                aria-label={t("Search")}
                onClick={search}
            >
                <Icon name="search" />
            </button>
            <button
                className="portal plain"
                onPointerEnter={warm}
                onPointerDown={warm}
                onFocus={warm}
                onClick={enter}
                aria-label={t("Jump In")}
                title={t("Join the shared lobby")}
            >
                <span aria-hidden="true" />
                <span className="portal-label">{t("Jump In")}</span>
            </button>
        </>
    );
}

/** How many wait on a button, spelled out for a screen reader. */
function Waiting({
    id,
    count,
    label,
}: {
    id: string;
    count: number;
    label: string;
}) {
    return (
        <>
            <span hidden id={id}>
                {label}
            </span>
            <span className="unread" aria-hidden="true">
                {count > 99 ? "99+" : count}
            </span>
        </>
    );
}

interface ChatProps {
    open: boolean;
    unread: number;
    toggle: () => void;
}

/** Left of Party. The chat opens out of it, and it becomes the way out. */
export function ChatButton({ open, unread, toggle }: ChatProps) {
    const { t } = useCyberTranslation();
    const unreadId = useId();
    const label = t(open ? "Close chat" : "Chat");
    // Open, the chat itself says which conversation has something new.
    const waiting = !open && unread > 0;
    return (
        <button
            type="button"
            className="plain"
            data-console-chat=""
            aria-expanded={open}
            aria-label={label}
            title={label}
            aria-describedby={waiting ? unreadId : undefined}
            onClick={toggle}
        >
            {open ? (
                <PadOr name="menu-back">
                    <Icon name="close" />
                </PadOr>
            ) : (
                <Icon name="chat" strokeWidth="1.5" />
            )}
            {waiting && (
                <Waiting
                    id={unreadId}
                    count={unread}
                    label={t("{count} unread", { count: unread })}
                />
            )}
        </button>
    );
}

interface PartyProps {
    party: () => void;
    partyOpen: boolean;
    invites?: number;
    online?: number;
    /** With the round button beside it, Party is only about people. */
    chats?: boolean;
}

export function PartyButton({
    party,
    partyOpen,
    invites = 0,
    online = 0,
    chats = true,
}: PartyProps) {
    const { t } = useCyberTranslation();
    const guests = useLocalPlayers()?.session.players.length ?? 0;
    const companions = guests + online;
    const countId = useId();
    const invitesId = useId();
    const descriptions = [companions > 0 && countId, invites > 0 && invitesId]
        .filter(Boolean)
        .join(" ");
    const label = t(chats ? "Party and chat" : "Party");
    return (
        <button
            type="button"
            className="plain"
            data-console-party=""
            aria-expanded={partyOpen}
            aria-label={label}
            title={label}
            aria-describedby={descriptions || undefined}
            aria-haspopup="dialog"
            onClick={party}
        >
            <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                aria-hidden="true"
            >
                <circle cx="8.5" cy="7" r="3.5" />
                <path d="M2 20v-1a6.5 6.5 0 0 1 13 0v1M15.5 11.5h6m-3-3v6" />
            </svg>
            <span className="social-label">{t("Party")}</span>
            {companions > 0 && (
                <span
                    id={countId}
                    className="local-count"
                    aria-label={t(
                        online ? "{count} in party" : "{count} local players",
                        {
                            count: companions + 1,
                        }
                    )}
                >
                    {companions + 1}
                </span>
            )}
            {invites > 0 && (
                <Waiting
                    id={invitesId}
                    count={invites}
                    label={t(
                        invites === 1
                            ? "1 invite waiting"
                            : "{count} invites waiting",
                        { count: invites }
                    )}
                />
            )}
        </button>
    );
}

interface Props extends Omit<PartyProps, "chats"> {
    chat?: ChatProps;
    /** Where the chat opens, between its button and Party. */
    chatDock?: (element: HTMLDivElement | null) => void;
    current: LandingCard;
    hints: boolean;
    family?: PadFamily;
    keyboardHints?: boolean;
    muted: boolean;
    toggle: () => void;
    showBack?: boolean;
    details: () => void;
    action: string;
    launch: () => void;
    setDeparting?: (active: boolean) => void;
    inviteParty?: () => void;
    back: () => void;
}
export function Footer({
    current,
    party,
    partyOpen,
    invites,
    chat,
    chatDock,
    hints,
    family = "generic",
    keyboardHints,
    muted,
    toggle,
    showBack = true,
    online,
    details,
    action,
    launch,
    setDeparting,
    inviteParty,
    back,
}: Props) {
    const { t } = useCyberTranslation();
    const sound = t(muted ? "Enable sound" : "Mute sound");
    const key = (button: string, keyboard: string) =>
        hints || keyboardHints ? (
            <kbd className={hints ? "face" : ""} aria-hidden="true">
                {hints ? (
                    <PadGlyph name={button} family={family} exact />
                ) : (
                    keyboard
                )}
            </kbd>
        ) : null;
    const primary = (
        <>
            {key("button-a", "↵")}
            {action}
        </>
    );
    return (
        <footer>
            <div className="utility">
                <div className="social">
                    {chat && <ChatButton {...chat} />}
                    <div className="chat-dock" ref={chatDock} />
                    <PartyButton
                        party={party}
                        partyOpen={partyOpen}
                        invites={invites}
                        online={online}
                        chats={!chat}
                    />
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
                >
                    <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        aria-hidden="true"
                    >
                        <circle cx="12" cy="12" r="9" />
                        <path d="M12 11v5m0-9v.2" />
                    </svg>
                    <span>{t("About")}</span>
                </Link>
            </div>
            <div className="shortcuts">
                {current ? (
                    <>
                        {inviteParty && (
                            <button
                                type="button"
                                className="plain invite-party"
                                onClick={inviteParty}
                            >
                                <Icon name="plus" />
                                {t("Invite party")}
                            </button>
                        )}
                        <button
                            className="plain details"
                            onClick={details}
                            aria-label={t("Details")}
                        >
                            {key("button-x", "I")}
                            <span>{t("Details")}</span>
                        </button>
                        {current.templateStatus ? (
                            <button
                                className="launch"
                                data-launch=""
                                data-template=""
                                disabled={current.opening}
                                onClick={launch}
                            >
                                {primary}
                            </button>
                        ) : (
                            <Link
                                className="launch"
                                data-launch=""
                                href={current.href}
                                spaceEntrance={
                                    setDeparting && {
                                        title: current.title,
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
                        <button className="plain" onClick={back}>
                            {key("button-b", "Esc")}
                            {t("Back")}
                        </button>
                    )
                )}
            </div>
        </footer>
    );
}
