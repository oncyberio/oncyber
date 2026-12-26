import React, {
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import dynamic from "next/dynamic";
import Router from "next/router";
import styled from "styled-components";
import { PanelClose } from "@features/content-host/PanelClose";
import {
    dockHeading,
    dockMetrics,
    dockSurface,
} from "@features/content-host/dockPanelStyles";
import { ExperienceIcon } from "@features/content-host/ExperienceShell";
import {
    closeOncyberMenu,
    oncyberMenuPage,
    openOncyberMenu,
    subscribeControllerSettings,
    type OncyberMenuPage,
} from "@features/controller/controllerStore";
import {
    drawsAlone,
    hasMore,
    openMore,
    openOverlay,
    wrapFocus,
} from "@features/controller/pagePad";
import { PadGlyph, usePadInHand } from "@features/controller/PadGlyph";
import { isTypingTarget } from "@features/games/contract/gameInput";
import Icon from "@features/landing-carousel/components/Icon";
import PersonPortrait from "@features/lobby/PersonPortrait";
import { panelIconInk } from "@features/lobby/lobbyPanelStyles";
import { usePartyLine, type PartyLine } from "@features/party/partyLine";
import { toggleSound } from "@features/sound/soundKey";
import {
    baseTokens as base,
    landingTokens as landing,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { goToExperience } from "@utils/experienceNavigation";
import { isLobbyDestination } from "@utils/lobbyDestinationBridge";
import { focusables, moveFocus } from "../../../games/runtime/src/padMenu";
import FriendsPage from "./FriendsPage";
import { MENU_KEY } from "./menuKey";
import { MenuAction, MenuLink } from "./MenuParts";
import { usePlaceHere, type MenuPlace } from "./menuPlace";
import PartyPage from "./PartyPage";
import SettingsPage from "./SettingsPage";

// Friend codes, requests and privacy: the account's own panel, on demand.
const FriendsPanel = dynamic(() => import("@features/social/FriendsPanel"), {
    ssr: false,
});

const TITLES: Record<Exclude<OncyberMenuPage, "menu">, string> = {
    party: "Party",
    friends: "Friends",
    settings: "Settings",
};

/**
 * The Oncyber menu: Resume, Back to Home, Party, Friends and Settings, over
 * any game, any space, the lobby and Home. Start (Options, Menu) opens it on
 * a controller, O on a keyboard, and a button beside the way back for a
 * mouse or a finger. See docs/games/keys-focus.md.
 *
 * It holds nothing of its own. The page under it says what the place is and
 * how to leave it (menuPlace.ts), the party is the page's (partyLine.ts),
 * and the settings are the controls the place's own panels use.
 */
export default function OncyberMenu() {
    const page = useSyncExternalStore(
        subscribeControllerSettings,
        oncyberMenuPage,
        () => null
    );
    const [managing, setManaging] = useState(false);
    useEffect(() => {
        if (!page) setManaging(false);
    }, [page]);
    return (
        page && (
            <>
                <Menu
                    page={page}
                    covered={managing}
                    onManage={() => setManaging(true)}
                />
                {managing && (
                    <FriendsPanel onClose={() => setManaging(false)} />
                )}
            </>
        )
    );
}

/** Up to three faces of the party, and how many they are. */
function PartyNote({ line }: { line: PartyLine }) {
    const members = line.view?.members ?? [];
    if (!members.length) return null;
    return (
        <>
            <Faces>
                {members.slice(0, 3).map(({ id, name, avatar }) => (
                    <PersonPortrait
                        key={id}
                        name={name}
                        avatar={avatar}
                        size={20}
                    />
                ))}
            </Faces>
            {members.length === 1 ? "Just you" : members.length}
        </>
    );
}

/** Goes to a game's address, also when only its party's room is new. */
function travel(href: string) {
    const to = new URL(href, window.location.origin);
    // The same game in another room: it reads its room as it loads.
    if (to.pathname === window.location.pathname)
        return window.location.assign(to.href);
    goToExperience(href, (next) => Router.push(next));
}

function RootPage({
    place,
    line,
    go,
    onLeave,
}: {
    place: MenuPlace | null;
    line: PartyLine | null;
    go(page: OncyberMenuPage): void;
    /** The menu gives way to what `then` opens. */
    onLeave(then: () => void): void;
}) {
    // Read as the menu opens: the dock doesn't change under it.
    const [more] = useState(() => hasMore());
    const [lobbyTrip] = useState(() => isLobbyDestination());
    // Off the map (docs, a profile) Home is still the way back.
    const leave = place ? place.leave : () => void Router.push("/");
    const play = line?.view?.play;
    const invites = line?.invites.length ?? 0;
    return (
        <>
            {play && !play.joined && (
                <MenuLink
                    label={`Join ${play.destination.title}`}
                    note={
                        play.players
                            ? `${play.players} of your party`
                            : "Your party’s game"
                    }
                    tone="notice"
                    href={play.href}
                    onClick={(event) => {
                        if (
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey
                        )
                            return;
                        event.preventDefault();
                        onLeave(() => travel(play.href));
                    }}
                />
            )}
            <MenuAction
                label="Resume"
                keys={{ keyboard: "Escape", pad: "button-start" }}
                data-first=""
                onClick={closeOncyberMenu}
            />
            {leave && (
                <MenuAction
                    label={
                        place?.leaveLabel ??
                        (lobbyTrip ? "Back to lobby" : "Back to Home")
                    }
                    keys={{ keyboard: "H" }}
                    onClick={() => onLeave(leave)}
                />
            )}
            {line && (
                <MenuAction
                    name="party"
                    label="Party"
                    note={<PartyNote line={line} />}
                    // The same two that open the party on Home.
                    keys={{ keyboard: "P", pad: "button-select" }}
                    leads
                    onClick={() => go("party")}
                />
            )}
            <MenuAction
                name="friends"
                label="Friends"
                note={
                    invites
                        ? `${invites} ${invites === 1 ? "invite" : "invites"}`
                        : ""
                }
                keys={{ keyboard: "F", pad: "button-x" }}
                leads
                onClick={() => go("friends")}
            />
            <MenuAction
                name="settings"
                label="Settings"
                keys={{ keyboard: "S", pad: "button-y" }}
                leads
                onClick={() => go("settings")}
            />
            {(!!place?.rows?.length || more) && (
                <Here>
                    {place?.rows?.map(({ id, label, run }) => (
                        <MenuAction
                            key={id}
                            label={label}
                            onClick={() => {
                                run();
                                closeOncyberMenu();
                            }}
                        />
                    ))}
                    {more && (
                        <MenuAction
                            label="More"
                            tone="quiet"
                            leads
                            onClick={() => onLeave(openMore)}
                        />
                    )}
                </Here>
            )}
        </>
    );
}

function Menu({
    page: asked,
    covered,
    onManage,
}: {
    page: OncyberMenuPage;
    /** A panel this menu opened stands over it. */
    covered: boolean;
    onManage(): void;
}) {
    const card = useRef<HTMLElement>(null);
    const place = usePlaceHere();
    const party = usePartyLine();
    const line = party?.supported ? party : null;
    // The party can go while its page is open: a lobby that has none.
    const page = asked === "party" && !line ? "menu" : asked;
    const family = usePadInHand();
    const latest = useRef(place);
    latest.current = place;
    // The menu is making way for something else, which takes the focus.
    const onward = useRef(false);
    const onLeave = (then: () => void) => {
        onward.current = true;
        closeOncyberMenu();
        then();
    };
    // It belongs to the place it was opened over. That can change under it:
    // the browser's Back, or a party's leader taking everyone along.
    useEffect(() => {
        const opened = window.location.pathname;
        const moving = (url: string) => {
            if (new URL(url, window.location.href).pathname === opened) return;
            onward.current = true;
            closeOncyberMenu();
        };
        Router.events.on("routeChangeStart", moving);
        return () => Router.events.off("routeChangeStart", moving);
    }, []);
    useEffect(() => {
        const before = document.activeElement as HTMLElement | null;
        document.exitPointerLock?.();
        // A framed world alone on the screen would hide the menu.
        if (drawsAlone(document.fullscreenElement))
            void document.exitFullscreen().catch(() => {});
        return () => {
            if (onward.current) return;
            // Under a panel that was open already, back into it; else the
            // world has the keyboard again.
            if (before?.isConnected && openOverlay()?.contains(before))
                before.focus({ preventScroll: true });
            else if (latest.current?.resume) latest.current.resume();
            else if (before?.isConnected) before.focus({ preventScroll: true });
        };
    }, []);

    // Each page starts on what most people come for; the menu, coming back
    // from a page, on the row that led there.
    const seen = useRef<OncyberMenuPage>(page);
    const start = () => {
        const inside = card.current;
        const target =
            inside?.querySelector<HTMLElement>(
                `[data-menu-row="${seen.current}"]`
            ) ??
            inside?.querySelector<HTMLElement>("[data-first]") ??
            inside?.querySelector<HTMLElement>(
                ".pages :is(button, a, input):not(:disabled)"
            ) ??
            inside;
        target?.focus({ preventScroll: true });
    };
    useEffect(() => {
        start();
        seen.current = page;
        card.current?.querySelector(".pages")?.scrollTo?.({ top: 0 });
    }, [page]);
    // A row can go while it has the focus (a party starts, an invite is
    // answered). The browser then leaves the focus nowhere.
    useEffect(() => {
        const active = document.activeElement;
        if (!covered && (!active || active === document.body)) start();
    });

    const back = () =>
        page === "menu" ? closeOncyberMenu() : openOncyberMenu("menu");
    const press = (selector: string) => {
        const row = Array.from(
            card.current.querySelectorAll<HTMLElement>(selector)
        ).find((one) => one.getAttribute("aria-disabled") !== "true");
        row?.click();
        return !!row;
    };
    const trap = (event: React.KeyboardEvent) => {
        const all = Array.from(
            card.current.querySelectorAll<HTMLElement>(
                "button:not(:disabled), a[href], input:not(:disabled)"
            )
        );
        const at = all.indexOf(document.activeElement as HTMLElement);
        const next = at + (event.shiftKey ? -1 : 1);
        // Tab only needs help at the ends, where it would leave the menu.
        if (at >= 0 && next >= 0 && next < all.length) return;
        event.preventDefault();
        all[(next + all.length) % all.length]?.focus();
    };
    const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
        if (event.nativeEvent.isComposing) return;
        // A chord is the page's or the browser's: Ctrl+M is the microphone.
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        // Nothing typed here walks the world beneath.
        event.stopPropagation();
        if (event.defaultPrevented) return;
        if (event.key === "Tab") return trap(event);
        // Held down, a key does its one thing once.
        if (event.repeat) return;
        if (event.key === "Escape") {
            event.preventDefault();
            return back();
        }
        if (isTypingTarget(event.target)) return;
        if (event.code === MENU_KEY) {
            event.preventDefault();
            return closeOncyberMenu();
        }
        // By what the key types, so it is the letter that is drawn.
        const letter = /^[a-z]$/i.test(event.key)
            ? event.key.toUpperCase()
            : event.code.replace("Key", "");
        const done =
            letter === "M" && place?.sound
                ? (toggleSound(), true)
                : /^[A-Z]$/.test(letter) &&
                  press(`[aria-keyshortcuts="${letter}"]`);
        if (done) event.preventDefault();
    };
    /** The arrows go the way they point, through every kind of row. */
    const onArrows = (event: React.KeyboardEvent<HTMLElement>) => {
        const target = event.target as HTMLElement;
        const direction = ({ ArrowUp: "up", ArrowDown: "down" } as const)[
            event.key as "ArrowUp"
        ];
        const end = event.key === "Home" || event.key === "End";
        if (
            (!direction && !end) ||
            (target as HTMLInputElement).type === "range" ||
            isTypingTarget(target)
        )
            return;
        event.preventDefault();
        event.stopPropagation();
        if (direction)
            return void (
                moveFocus(card.current, direction) ??
                wrapFocus(card.current, direction)
            );
        const rows = focusables(card.current);
        rows[event.key === "Home" ? 0 : rows.length - 1]?.focus();
    };

    return (
        <Shade
            onPointerDown={(event) => {
                if (event.target === event.currentTarget) closeOncyberMenu();
            }}
        >
            <Card
                ref={card}
                role="dialog"
                aria-modal="true"
                aria-label={page === "menu" ? "Oncyber menu" : TITLES[page]}
                tabIndex={-1}
                data-oncyber-menu=""
                data-machine="oncyber-menu"
                data-state={page}
                data-pad-plain=""
                data-pad-wrap=""
                onKeyDownCapture={onArrows}
                onKeyDown={onKeyDown}
            >
                <header>
                    {page !== "menu" && (
                        <button
                            type="button"
                            aria-label="Back to the menu"
                            data-pad-skip=""
                            onClick={back}
                        >
                            {family ? (
                                <PadGlyph name="menu-back" family={family} />
                            ) : (
                                <Icon name="back" size={18} />
                            )}
                        </button>
                    )}
                    <h2>
                        {page === "menu"
                            ? place?.title || "Oncyber"
                            : TITLES[page]}
                    </h2>
                    {page === "party" && line?.view && (
                        <small>
                            {line.view.members.length} of {line.limit}
                        </small>
                    )}
                    <span data-pad-skip="">
                        {page === "menu" ? (
                            <PanelClose
                                label="Close menu"
                                onClick={closeOncyberMenu}
                            />
                        ) : (
                            <button
                                type="button"
                                className="panel-close"
                                aria-label="Close menu"
                                onClick={closeOncyberMenu}
                            >
                                <ExperienceIcon name="x" size={16} />
                            </button>
                        )}
                    </span>
                </header>
                <div className="pages">
                    {page === "party" ? (
                        <PartyPage line={line} />
                    ) : page === "friends" ? (
                        <FriendsPage
                            line={line}
                            place={place}
                            onJoined={() => openOncyberMenu("party")}
                            onManage={onManage}
                            onPeople={() => onLeave(place.openPeople)}
                        />
                    ) : page === "settings" ? (
                        <SettingsPage place={place} onLeave={onLeave} />
                    ) : (
                        <RootPage
                            place={place}
                            line={line}
                            go={openOncyberMenu}
                            onLeave={onLeave}
                        />
                    )}
                </div>
            </Card>
        </Shade>
    );
}

/* The world dims a little and stays in view. Over everything a world draws,
   under a payment, signing in and the account's own panels. */
const Shade = styled.div`
    position: fixed;
    inset: 0;
    z-index: 10040;
    display: grid;
    place-items: center;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    padding: max(16px, env(safe-area-inset-top))
        max(16px, env(safe-area-inset-right))
        max(16px, env(safe-area-inset-bottom))
        max(16px, env(safe-area-inset-left));
    background: ${landing.sidebar.shade};
    animation: oncyber-menu-shade ${base.motion.enter}ms ${base.motion.ease};
    @keyframes oncyber-menu-shade {
        from {
            background: transparent;
        }
    }
    @media (prefers-reduced-motion: reduce) {
        animation: none;
    }
`;

const Card = styled.section`
    ${dockSurface}
    ${panelIconInk}
    display: grid;
    grid-template: auto minmax(0, 1fr) / minmax(0, 1fr);
    width: min(${dockMetrics.panelWidth}px, 100%);
    max-height: 100%;
    overflow: hidden;
    font-size: ${base.font.size.body}px;
    line-height: 20px;
    outline: none;
    > header {
        ${dockHeading}
        padding-top: 4px;
        small {
            padding-right: 4px;
            color: ${lobby.color.secondary};
            font-size: ${base.font.size.sm}px;
            font-variant-numeric: tabular-nums;
        }
        h2 {
            display: block;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        > span > button {
            display: grid;
            place-items: center;
            width: 40px;
            height: 40px;
            padding: 0;
            border: 0;
            border-radius: 50%;
            color: inherit;
            background: transparent;
            cursor: pointer;
        }
        .pad-glyph {
            display: inline-flex;
            font-size: 22px;
        }
    }
    .pages {
        display: grid;
        align-content: start;
        grid-template-columns: minmax(0, 1fr);
        gap: 2px;
        padding: 4px 10px 12px;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
    }
    .game-settings {
        padding: 4px 12px;
    }
`;

/** What this place offers, under what every place has. */
const Here = styled.div`
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
    margin-top: 6px;
    padding-top: 8px;
    border-top: 1px solid ${base.color.line.subtle};
`;

const Faces = styled.span`
    display: inline-flex;
    > * + * {
        margin-left: -6px;
    }
`;
