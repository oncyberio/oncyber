import { useId } from "react";
import Link from "@components/InAppLink";
import { useCyberTranslation } from "@components/context/I18nContext";
import Icon from "../components/Icon";
import type { LandingCard } from "../types";
import { orbitMs } from "./useJump";
import type { Navigation } from "./navigation";
import { useLocalPlayers } from "@features/local-players/LocalPlayers";

type Tab = Navigation["previous"] | "create";
export function Tabs({
    tabs,
    hints,
    active,
    select,
}: {
    tabs: Navigation["previous"][];
    hints: boolean;
    active: Tab;
    select: (value: Tab) => void;
}) {
    const { t } = useCyberTranslation();
    return (
        <nav aria-label={t("Main")}>
            {hints && <kbd aria-hidden="true">LB</kbd>}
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
            {hints && <kbd aria-hidden="true">RB</kbd>}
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

function Gamepad() {
    return (
        <svg
            className="pad"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M7 5.6c-2.7 0-3.9 1.5-4.6 5.3L1.2 17c-.55 2.8 2.1 4 4 1.8l2.5-3.1h8.6l2.5 3.1c1.9 2.2 4.55 1 4-1.8l-1.2-6.1C20.9 7.1 19.7 5.6 17 5.6Z" />
            <path d="M6.9 9v4.2M4.8 11.1H9M5.4 3.3h2.4m8.4 0h2.4" />
            <g stroke="none" fill="currentColor">
                <circle cx="16" cy="12.2" r="1" />
                <circle cx="18.5" cy="9.8" r="1" />
            </g>
        </svg>
    );
}

interface SocialProps {
    chat: () => void;
    unread: number;
    partyOpen: boolean;
}

export function PartyButton({ chat, unread, partyOpen }: SocialProps) {
    const { t } = useCyberTranslation();
    const guests = useLocalPlayers()?.session.players.length ?? 0;
    const countId = useId();
    const unreadId = useId();
    const descriptions = [guests > 0 && countId, unread > 0 && unreadId]
        .filter(Boolean)
        .join(" ");
    return (
        <button
            type="button"
            className="plain"
            data-console-chat=""
            data-console-party=""
            aria-expanded={partyOpen}
            aria-label={t("Party and chat")}
            title={t("Party and chat")}
            aria-describedby={descriptions || undefined}
            aria-haspopup="dialog"
            onClick={chat}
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
            <span className="social-label">{t("Party and chat")}</span>
            {guests > 0 && (
                <span
                    id={countId}
                    className="local-count"
                    aria-label={t("{count} local players", {
                        count: guests + 1,
                    })}
                >
                    {guests + 1}
                </span>
            )}
            {unread > 0 && (
                <>
                    <span hidden id={unreadId}>
                        {t("{count} unread", { count: unread })}
                    </span>
                    <span className="unread" aria-hidden="true">
                        {unread > 99 ? "99+" : unread}
                    </span>
                </>
            )}
        </button>
    );
}

interface Props extends SocialProps {
    current: LandingCard;
    controls: () => void;
    connected: boolean;
    hints: boolean;
    keyboardHints?: boolean;
    muted: boolean;
    toggle: () => void;
    grid?: () => void;
    search: () => void;
    details: () => void;
    action: string;
    launch: () => void;
    setDeparting?: (active: boolean) => void;
    inviteParty?: () => void;
    back: () => void;
}
export function Footer({
    current,
    controls,
    partyOpen,
    chat,
    unread,
    connected,
    hints,
    keyboardHints,
    muted,
    toggle,
    grid,
    search,
    details,
    action,
    launch,
    setDeparting,
    inviteParty,
    back,
}: Props) {
    const { t } = useCyberTranslation();
    const sound = t(muted ? "Enable sound" : "Mute sound");
    const local = useLocalPlayers();
    const available = local?.devices.find(
        (i) =>
            i !== local.host &&
            !local.session.players.some((p) => p.controller === i)
    );
    const joinLabel =
        available == null
            ? ""
            : t("Join as P{number}", {
                  number: local.session.players.length + 2,
              });
    const seats = [
        connected,
        ...(local?.session.players ?? []).map((player) =>
            local.devices.includes(player.controller)
        ),
    ];
    const key = (button: string, keyboard: string) =>
        hints || keyboardHints ? (
            <kbd className={hints ? "face" : ""} aria-hidden="true">
                {hints ? button : keyboard}
            </kbd>
        ) : null;
    const primary = (
        <>
            {key("A", "↵")}
            {action}
        </>
    );
    return (
        <footer data-can-join={available != null || undefined}>
            <div className="utility">
                <button
                    className="plain controls"
                    aria-label={t("Controls")}
                    title={t("Controls")}
                    onClick={controls}
                >
                    <Gamepad />
                    <span aria-hidden="true">
                        {[0, 1, 2, 3].map((i) => (
                            <i key={i} data-connected={seats[i] || undefined} />
                        ))}
                    </span>
                </button>
                {available != null && (
                    <button
                        type="button"
                        className="plain join-local"
                        aria-label={joinLabel}
                        onClick={() => local.open(available)}
                    >
                        <kbd className="face">A</kbd>
                        <span>{joinLabel}</span>
                        <b aria-hidden="true">
                            + P{local.session.players.length + 2}
                        </b>
                    </button>
                )}
                <i aria-hidden="true" />
                <PartyButton
                    chat={chat}
                    unread={unread}
                    partyOpen={partyOpen}
                />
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
                {grid && (
                    <button
                        className="plain"
                        aria-label={t("View all")}
                        onClick={grid}
                    >
                        <Icon name="grid" />
                        <span>{t("View all")}</span>
                    </button>
                )}
            </div>
            <div className="shortcuts">
                {current ? (
                    <>
                        {inviteParty ? (
                            <button
                                type="button"
                                className="plain invite-party"
                                onClick={inviteParty}
                            >
                                <Icon name="plus" />
                                {t("Invite party")}
                            </button>
                        ) : (
                            <button className="plain search" onClick={search}>
                                {key("Y", "/")}
                                {t("Search")}
                            </button>
                        )}
                        <button
                            className="plain details"
                            onClick={details}
                            aria-label={t("Details")}
                        >
                            {key("X", "I")}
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
                    !grid && (
                        <button className="plain" onClick={back}>
                            {key("B", "Esc")}
                            {t("Back")}
                        </button>
                    )
                )}
            </div>
        </footer>
    );
}
