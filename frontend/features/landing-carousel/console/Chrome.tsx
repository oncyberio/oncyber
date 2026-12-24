import { useEffect, useId, useState } from "react";
import Link from "@components/InAppLink";
import { useCyberTranslation } from "@components/context/I18nContext";
import Icon from "../components/Icon";
import type { LandingCard } from "../types";
import type { Navigation } from "./navigation";
import { useLocalPlayers } from "@features/local-players/LocalPlayers";

type Tab = Navigation["previous"] | "create" | "party";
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
    const guests = useLocalPlayers()?.session.players.length ?? 0;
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
                className="plain"
                aria-pressed={active === "create"}
                onClick={() => select("create")}
            >
                <Icon name="plus" />
                {t("Create")}
            </button>
            <button
                type="button"
                className="plain"
                data-console-party=""
                aria-pressed={active === "party"}
                aria-haspopup="dialog"
                onClick={() => select("party")}
            >
                <Icon name="people" />
                {t("Party")}
                {guests > 0 && (
                    <span
                        className="local-count"
                        aria-label={t("{count} local players", {
                            count: guests + 1,
                        })}
                    >
                        {guests + 1}
                    </span>
                )}
            </button>
            {hints && <kbd aria-hidden="true">RB</kbd>}
        </nav>
    );
}

function Clock() {
    const [time, setTime] = useState("");
    useEffect(() => {
        const format = new Intl.DateTimeFormat("en-US", {
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
        });
        const tick = () => setTime(format.format(new Date()));
        tick();
        const timer = setInterval(tick, 10000);
        return () => clearInterval(timer);
    }, []);
    const [value, period] = time.split(/\s/);
    return (
        <span className="clock">
            {value}
            <small>{period}</small>
        </span>
    );
}

export function Tools({
    search,
    chat,
    unread = 0,
    warm,
    enter,
}: {
    search: () => void;
    chat: () => void;
    unread?: number;
    warm: () => void;
    enter: () => void;
}) {
    const { t } = useCyberTranslation();
    const unreadId = useId();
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
                type="button"
                className="plain tool-icon"
                data-console-chat=""
                aria-label={t("Chat")}
                aria-describedby={unread > 0 ? unreadId : undefined}
                aria-haspopup="dialog"
                title={t("Chat")}
                onClick={chat}
            >
                <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                    aria-hidden="true"
                >
                    <path d="M12 3.5c5.4 0 9 3.3 9 7.8s-3.6 7.8-9 7.8c-1 0-2-.1-3-.4L4 21l1.2-4.6A7 7 0 0 1 3 11.3c0-4.5 3.6-7.8 9-7.8Z" />
                    <path
                        d="M8 11.4h.1m3.9 0h.1m3.9 0h.1"
                        strokeLinecap="round"
                        strokeWidth="2"
                    />
                </svg>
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
            <Clock />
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

interface Props {
    current: LandingCard;
    controls: () => void;
    connected: boolean;
    hints: boolean;
    muted: boolean;
    toggle: () => void;
    grid?: () => void;
    search: () => void;
    details: () => void;
    action: string;
    launch: () => void;
    back: () => void;
}
export function Footer({
    current,
    controls,
    connected,
    hints,
    muted,
    toggle,
    grid,
    search,
    details,
    action,
    launch,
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
    const key = (button: string, keyboard: string) => (
        <kbd className={hints ? "face" : ""} aria-hidden="true">
            {hints ? button : keyboard}
        </kbd>
    );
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
                        <button className="plain search" onClick={search}>
                            {key("Y", "/")}
                            {t("Search")}
                        </button>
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
