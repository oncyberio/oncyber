import React, {
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import dynamic from "next/dynamic";
import Router from "next/router";
import { useCyberTranslation } from "@components/context/I18nContext";
import {
    closeOncyberMenu,
    controllerRemapOpen,
    openOncyberMenu,
    subscribeControllerSettings,
    type OncyberMenuPage,
} from "@features/controller/controllerStore";
import {
    drawsAlone,
    openOverlay,
    pressedByPad,
} from "@features/controller/pagePad";
import { soundStore } from "@features/games/contract/gameAudio";
import { isTypingTarget } from "@features/games/contract/gameInput";
import Icon from "@features/landing-carousel/components/Icon";
import { usePartyLine } from "@features/party/partyLine";
import ChatPiece from "@features/social/ChatPiece";
import { toggleSound } from "@features/sound/soundKey";
import { goToExperience } from "@utils/experienceNavigation";
import { normalizeSearch } from "@utils/searchText";
import { isLobbyDestination } from "@utils/lobbyDestinationBridge";
import { focusables, type Direction } from "../../../games/runtime/src/padMenu";
import ControlsPage from "./ControlsPage";
import { useCrowd } from "./crowd";
import { glide } from "./glide";
import { leaveBehind } from "./leaveBehind";
import { MENU_KEY } from "./menuKey";
import { FILLS } from "./MenuParts";
import { usePins, usePlaceHere } from "./menuPlace";
import PartyPage from "./PartyPage";
import PeoplePage from "./PeoplePage";
import Pin from "./Pin";
import SettingsPage from "./SettingsPage";
import StartBack from "./StartBack";
import StartCorner from "./StartCorner";
import StartTools from "./StartTools";
import StartWords from "./StartWords";
import {
    startTools,
    startWords,
    type StartDeps,
    type StartPage,
} from "./startActions";
import { OnlyTheMenu } from "./onlyTheMenu";
import { step, toEnd } from "./startFocus";
import { PlaceStrip } from "./placeSearch";
import { Middle, Panel, Screen, Shades, Top } from "./startStyles";
import { useHoldBack } from "./useHoldBack";

// Home's shelves and their pictures, only once somebody opens the menu.
const StartPlaces = dynamic(() => import("./StartPlaces"), { ssr: false });

const TITLES: Record<StartPage, string> = {
    people: "People",
    party: "Party",
    controls: "Controls",
    settings: "Settings",
};
const ARROWS: Record<string, Direction> = {
    ArrowUp: "up",
    ArrowDown: "down",
    ArrowLeft: "left",
    ArrowRight: "right",
};
const MODAL = 'dialog[open], [aria-modal="true"], [data-pad-remap]';

const silent = () => soundStore().get().muted;
const chord = (event: React.KeyboardEvent) =>
    event.ctrlKey || event.metaKey || event.altKey;

/** Goes to a game's address, also when only its party's room is new. */
function travel(href: string) {
    const to = new URL(href, window.location.origin);
    // The same game in another room: it reads its room as it loads.
    if (to.pathname === window.location.pathname)
        return window.location.assign(to.href);
    goToExperience(href, (next) => Router.push(next));
}

/**
 * The Start screen: the menu, over the game or the space it was opened in.
 * The way back in the corner the menu was opened from, other places beside
 * it, the big actions on the left, a panel at their right for People, Party,
 * Controls and Settings, and along the bottom the chat and everything else
 * the place can do. Pins keep selected panels over the world
 * while the menu is closed (./Pinned). What is a task of its own, the
 * account or inviting friends, has a sidebar.
 *
 * It holds nothing of its own. The page under it says what the place is
 * (menuPlace.ts), what is offered follows from that (startActions.ts), and
 * where a step leads is in startFocus.ts. See docs/games/keys-focus.md.
 */
export default function StartScreen({
    page: asked,
    covered,
}: {
    page: OncyberMenuPage;
    /** A sidebar this menu opened stands over it. */
    covered: boolean;
}) {
    const { t } = useCyberTranslation();
    const root = useRef<HTMLElement>(null);
    const ring = useRef<HTMLButtonElement>(null);
    const place = usePlaceHere();
    const party = usePartyLine();
    const line = party?.supported ? party : null;
    // The party can go while its page is open: a lobby that has none.
    const page = asked === "party" && !line ? "menu" : asked;
    const open = page === "menu" || page === "friends" ? null : page;
    const crowd = useCrowd();
    const pin = usePins(place);
    const [lobby] = useState(() => isLobbyDestination());
    const quiet = useSyncExternalStore(
        (listener) => soundStore().subscribe(listener),
        silent,
        () => false
    );
    /** The screen that changes a controller's buttons is over this one. */
    const under = useSyncExternalStore(
        subscribeControllerSettings,
        controllerRemapOpen,
        () => false
    );
    const [kept, setKept] = useState("resume");
    // Room for the places, until it turns out that there are none.
    const [places, setPlaces] = useState(!place?.home);
    const latest = useRef(place);
    latest.current = place;

    // The menu is making way for something else, which takes the focus.
    const onward = useRef(false);
    const onLeave = (then: () => void) => {
        onward.current = true;
        closeOncyberMenu();
        then();
    };
    const deps: StartDeps = {
        place,
        line,
        lobby,
        crowd: !!crowd,
        pinned: (part) => pin(part).on,
        sound: !quiet,
        toggleSound: () => void toggleSound(),
        go: openOncyberMenu,
        close: closeOncyberMenu,
        onLeave,
        travel,
        toHome: () => void Router.push("/"),
    };
    const words = startWords(deps);
    const tools = startTools(deps, words);
    const leave = words.find(({ id }) => id === "leave");
    // The shelf belongs to Start, even in places without a search panel.
    // A host can still hide or disable search explicitly.
    const searchTool = place?.tools?.find(({ id }) => id === "search");
    const search = searchTool?.concealed
        ? undefined
        : { label: "Search worlds", disabled: searchTool?.disabled };
    const { piece } = place ?? {};
    // Null folds the field away. Empty text keeps it open over the usual picks.
    const [query, setQuery] = useState<string | null>(null);
    const field = useRef<HTMLInputElement>(null);
    const magnifier = useRef<HTMLButtonElement>(null);
    const returnTo = useRef<HTMLElement | null>(null);
    const searchable = places && !!search && !search.disabled && !place?.home;
    const searching = searchable && !open && !covered && query !== null;
    const beginSearch = () => {
        if (searching) return field.current?.focus();
        if (open) openOncyberMenu("menu");
        returnTo.current = document.activeElement as HTMLElement;
        setQuery("");
    };
    const firstResult = () =>
        root.current?.querySelector<HTMLAnchorElement>(".tiles a");
    useLayoutEffect(() => {
        if (searching) return field.current?.focus({ preventScroll: true });
        if (query !== null) setQuery(null);
        if (!returnTo.current) return;
        const at = returnTo.current;
        returnTo.current = null;
        if (!open && !covered)
            (at.isConnected && root.current?.contains(at)
                ? at
                : magnifier.current
            )?.focus({ preventScroll: true });
    }, [searching]);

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

    // It is gone at once, but still seen on its way out, and so is a panel.
    useLayoutEffect(() => {
        const node = root.current;
        return () => {
            leaveBehind(node);
        };
    }, []);
    const shown = useRef<{ node: HTMLElement; stop(): void } | null>(null);
    const panelRef = useCallback((node: HTMLElement | null) => {
        const { current: was } = shown;
        shown.current = node && {
            node,
            stop: glide(node.querySelector(".rows"), FILLS),
        };
        if (!was) return;
        if (root.current) leaveBehind(was.node, root.current);
        was.stop();
    }, []);

    /** What had the focus last in here, and what opened the panel. */
    const last = useRef<HTMLElement | null>(null);
    const opener = useRef<HTMLElement | null>(null);
    const focus = (one?: Element | null) => {
        if (!one) return false;
        (one as HTMLElement).focus({ preventScroll: true });
        return document.activeElement === one;
    };
    const find = (selector: string) =>
        root.current?.querySelector<HTMLElement>(selector);
    const toWords = () =>
        focus(find('[data-zone="words"] [data-kept]')) || focus(root.current);
    /** A panel starts on what most people come for, never on its pin. */
    const toPanel = () => {
        const panel = find('[data-zone="panel"]');
        const rows = panel?.querySelector<HTMLElement>(".rows");
        return (
            focus(rows?.querySelector("[data-first]")) ||
            focus(rows && focusables(rows)[0]) ||
            focus(panel?.querySelector("[data-pin]")) ||
            focus(panel)
        );
    };
    const settle = () => (open ? toPanel() : toWords());
    useEffect(() => {
        const from = opener.current;
        opener.current = null;
        if (searching) return field.current?.focus();
        if (open) {
            const at = last.current;
            opener.current = at?.closest('[data-zone="panel"]') ? from : at;
            toPanel();
        } else if (!from?.isConnected || !focus(from)) toWords();
    }, [page]);
    // The menu keeps the focus while it is up: a part that goes on or off
    // hands it to the world, and a row can go while it has it. What stands
    // over the menu (the account, a payment) has its own.
    useEffect(() => {
        const keep = ({ target }: FocusEvent) => {
            const to = target as Element;
            if (root.current?.contains(to)) last.current = to as HTMLElement;
            else if (!to.closest?.(MODAL) && !focus(last.current)) settle();
        };
        document.addEventListener("focusin", keep);
        return () => document.removeEventListener("focusin", keep);
    });
    useEffect(() => {
        const at = document.activeElement;
        if (!covered && (!at || at === document.body)) settle();
    });

    const back = () => {
        if (searching) return setQuery(null);
        if (open) return openOncyberMenu("menu");
        closeOncyberMenu();
    };
    const able = !open && !searching && !!leave && !covered;
    const hold = useHoldBack(ring, { able, back, leave: () => leave?.run() });

    const move = (direction: Direction) => {
        if (step(root.current, direction) === "back") back();
    };
    const trap = (event: React.KeyboardEvent) => {
        const all = focusables(root.current);
        const at = all.indexOf(document.activeElement as HTMLElement);
        const next = at + (event.shiftKey ? -1 : 1);
        // Tab only needs help at the ends, where it would leave the menu.
        if (at >= 0 && next >= 0 && next < all.length) return;
        event.preventDefault();
        all[(next + all.length) % all.length]?.focus();
    };
    /** Out of a field, onto what is beside it. */
    const leaveField = (field: HTMLElement) => {
        const panel = field.closest<HTMLElement>('[data-zone="panel"]');
        const all = panel ? focusables(panel) : [];
        const at = all.indexOf(field);
        focus(all[at + 1] ?? all[at - 1] ?? panel) || settle();
    };
    /** Up and down go the way they point, through every kind of control. */
    const onKeyDownCapture = (event: React.KeyboardEvent<HTMLElement>) => {
        if (event.nativeEvent.isComposing || chord(event)) return;
        root.current.removeAttribute("data-touch");
        root.current.removeAttribute("data-mouse");
        const target = event.target as HTMLElement;
        const direction = ARROWS[event.key];
        const end = event.key === "Home" || event.key === "End";
        if (direction !== "up" && direction !== "down" && !end) return;
        // These are the field's or the slider's own.
        if (target.matches("textarea") || target === field.current) return;
        if (end && target.matches("input")) return;
        event.preventDefault();
        event.stopPropagation();
        if (end) toEnd(root.current, event.key === "End");
        else move(direction);
    };
    const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
        if (event.nativeEvent.isComposing) return;
        // A chord is the page's or the browser's: Ctrl+M is the microphone.
        if (chord(event)) return;
        // Nothing typed here walks the world beneath.
        event.stopPropagation();
        if (event.defaultPrevented) return;
        const target = event.target as HTMLElement;
        if (event.key === "Tab") return trap(event);
        const typing = isTypingTarget(target);
        if (searching && event.key === "Escape") {
            event.preventDefault();
            if (!event.repeat) back();
            return;
        }
        if (
            !typing &&
            searchable &&
            (event.key === "/" || event.key === "Slash")
        ) {
            event.preventDefault();
            if (!event.repeat) beginSearch();
            return;
        }
        const side = ARROWS[event.key];
        if (target === field.current) {
            if (event.key === "Enter") {
                event.preventDefault();
                if (!event.repeat && normalizeSearch(query))
                    firstResult()?.click();
            } else if (side === "down" || side === "up") {
                event.preventDefault();
                firstResult()?.focus();
            } else if (side && !event.nativeEvent.isTrusted) {
                // The pad sends arrows too. Real Left and Right edit the text.
                event.preventDefault();
                move(side);
            }
            return;
        }
        if (side) {
            // A slider's own keys move it. A controller only presses ours.
            const slides = (target as HTMLInputElement).type === "range";
            if (typing || (slides && event.nativeEvent.isTrusted)) return;
            event.preventDefault();
            return move(side);
        }
        // Held down, a key does its one thing once.
        if (event.repeat) return;
        if (event.key === "Escape") {
            event.preventDefault();
            return typing ? leaveField(target) : hold.down(event.timeStamp);
        }
        if (typing) return;
        if (event.code === MENU_KEY) {
            event.preventDefault();
            return closeOncyberMenu();
        }
        // By what the key types, so it is the letter that is drawn.
        const letter = /^[a-z]$/i.test(event.key)
            ? event.key.toUpperCase()
            : event.code.replace("Key", "");
        if (!/^[A-Z]$/.test(letter)) return;
        const row = Array.from(
            root.current.querySelectorAll<HTMLElement>(
                `[aria-keyshortcuts="${letter}"]`
            )
        ).find(
            (one) =>
                one.getAttribute("aria-disabled") !== "true" &&
                !one.closest("[inert]")
        );
        if (row) row.click();
        else if (letter === "M" && place?.sound) toggleSound();
        else return;
        event.preventDefault();
    };

    const counts: Partial<Record<StartPage, React.ReactNode>> = {
        people: crowd?.count,
        party:
            line?.view &&
            t("{count} of {most}", {
                count: line.view.members.length,
                most: line.limit,
            }),
    };
    const panel = open && (
        <Panel
            // Each page comes in by itself, from its top.
            key={open}
            ref={panelRef}
            data-zone="panel"
            tabIndex={-1}
            aria-labelledby="start-panel-title"
        >
            <header>
                <h2 id="start-panel-title">{t(TITLES[open])}</h2>
                {counts[open] && <small>{counts[open]}</small>}
                {place && !place.home && open !== "controls" && (
                    <Pin pin={pin(open)} />
                )}
            </header>
            <div className="rows">
                {open === "people" ? (
                    <PeoplePage onLeave={onLeave} />
                ) : open === "party" ? (
                    <PartyPage
                        line={line}
                        onFriends={() => openOncyberMenu("friends")}
                    />
                ) : open === "controls" ? (
                    <ControlsPage place={place} onLeave={onLeave} />
                ) : (
                    <SettingsPage place={place} onLeave={onLeave} />
                )}
            </div>
        </Panel>
    );
    return (
        <Screen
            ref={root}
            role="dialog"
            aria-modal="true"
            aria-label={t(open ? TITLES[open] : "Oncyber menu")}
            tabIndex={-1}
            data-oncyber-menu=""
            data-machine="oncyber-menu"
            data-state={page}
            data-pad-plain=""
            data-home={place?.home || undefined}
            data-has-chat={!!(piece?.chat || piece?.mic) || undefined}
            data-panel={open || undefined}
            data-under={under || undefined}
            data-hold-back={able || undefined}
            style={
                {
                    "--places": places ? 1 : 0,
                } as React.CSSProperties
            }
            onKeyDownCapture={onKeyDownCapture}
            onKeyDown={onKeyDown}
            onKeyUp={(event) =>
                event.key === "Escape" && hold.up(event.timeStamp)
            }
            onPointerDownCapture={({ pointerType }) =>
                root.current.toggleAttribute(
                    "data-touch",
                    pointerType === "touch"
                )
            }
            // What is under the mouse is what a press would do.
            onPointerMove={({ target, pointerType }) => {
                if (
                    pointerType === "touch" ||
                    isTypingTarget(document.activeElement)
                )
                    return;
                root.current.setAttribute("data-mouse", "");
                const at = (target as Element).closest<HTMLElement>(
                    "[data-zone] :is(a, button:enabled)"
                );
                if (at && at !== document.activeElement) focus(at);
            }}
            // Beside an open panel, a press only closes it.
            onClick={({ target }) => {
                if (open && !(target as Element).closest("[data-zone]")) back();
            }}
        >
            <OnlyTheMenu />
            <Shades aria-hidden="true">
                <i className="left" />
                <i className="top" />
                <i className="foot" />
                <i className="right" />
            </Shades>
            <Top data-zone="places">
                <StartBack
                    ref={ring}
                    label={t(
                        open || searching ? "Back to the menu" : "Close menu"
                    )}
                    onBack={back}
                />
                {!place?.home && (
                    <PlaceStrip
                        data-coming={places || undefined}
                        data-searchable={!!search || undefined}
                        data-filtering={searching || undefined}
                    >
                        {places && (
                            <StartPlaces
                                here={place}
                                query={searching ? query : ""}
                                line={line}
                                travel={(href) => onLeave(() => travel(href))}
                                onEmpty={() => setPlaces(false)}
                            />
                        )}
                        {searching ? (
                            <div data-place-search="" role="search">
                                <Icon name="search" size={18} />
                                <input
                                    ref={field}
                                    type="search"
                                    autoComplete="off"
                                    enterKeyHint="go"
                                    aria-label={t(search.label)}
                                    placeholder={t(search.label)}
                                    value={query}
                                    onChange={(event) =>
                                        setQuery(event.target.value)
                                    }
                                    onClick={() => {
                                        if (pressedByPad())
                                            firstResult()?.focus();
                                    }}
                                />
                                <button
                                    type="button"
                                    aria-label={t("Cancel")}
                                    onClick={back}
                                >
                                    <Icon name="close" size={18} />
                                </button>
                            </div>
                        ) : (
                            search &&
                            places && (
                                <button
                                    ref={magnifier}
                                    type="button"
                                    className="find"
                                    aria-keyshortcuts="/"
                                    aria-label={t(search.label)}
                                    title={t(search.label)}
                                    disabled={search.disabled}
                                    onClick={beginSearch}
                                >
                                    <Icon name="search" size={22} />
                                </button>
                            )
                        )}
                    </PlaceStrip>
                )}
                <StartCorner />
            </Top>
            <Middle>
                {place?.title && !place.home && (
                    <p className="status">
                        <span>{place.title}</span>
                        {place.line && (
                            <>
                                <i aria-hidden="true" />
                                <span>{t(place.line)}</span>
                            </>
                        )}
                    </p>
                )}
                <StartWords
                    words={words}
                    kept={kept}
                    open={open}
                    people={line?.view?.members ?? []}
                    onKeep={setKept}
                />
            </Middle>
            {panel}
            {piece && (
                <div data-zone="tools" data-stays="">
                    <ChatPiece
                        chat={
                            piece.chat && {
                                ...piece.chat,
                                label: t("Open chat"),
                                expanded: false,
                                buttonRef: undefined,
                                onClick: () =>
                                    piece.chat.expanded
                                        ? closeOncyberMenu()
                                        : onLeave(piece.chat.onClick),
                            }
                        }
                        mic={
                            piece.mic && { ...piece.mic, buttonRef: undefined }
                        }
                    />
                </div>
            )}
            <StartTools tools={tools} open={open} />
        </Screen>
    );
}
