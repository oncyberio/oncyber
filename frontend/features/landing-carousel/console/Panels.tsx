import { type ReactNode, useRef, useState } from "react";
import { useIsoLayoutEffect } from "@components/hooks/useIsoLayoutEffect";
import { normalizeSearch } from "@utils/searchText";
import { useCyberTranslation } from "@components/context/I18nContext";
import { ActionButton } from "@styles/brand";
import EmptyState from "@ui/components/EmptyState";
import { CoverImage } from "../components/ExperienceCard";
import Icon from "../components/Icon";
import { DEFAULT_FILTERS, creatorLabel, filterBrowseCards } from "../data";
import useDiscovery from "../hooks/useDiscovery";
import type { LandingCard } from "../types";
import { HOME_GAME_IDS, isGame } from "./catalog";
import type { RatingSummary } from "@features/games/reviews/types";
import { GameReviews } from "./GameReviews";
import Hint from "./Hint";
import { type Shelf, templateTitle } from "./navigation";
import { Meta, Players } from "./Shelf";
import { shortcuts } from "./shortcuts";
import { Grid, Modal } from "./PanelStyles";

import type { GamesActivity } from "@features/games/discovery/gameActivity";
import { buttonLabel, type PadFamily } from "../../../../games/runtime/src/pad";
import { setControllerPanelOpen } from "@features/controller/controllerStore";

export type Panel = "search" | "details" | "controls";
interface PanelProps {
    panel: Panel;
    updateRating?: (game: string, summary: RatingSummary) => void;
    signIn?: () => void;
    connected: boolean;
    family?: PadFamily;
    hints: boolean;
    setHints: (value: boolean) => void;
    current: LandingCard;
    action: string;
    launch: () => void;
    saved: boolean;
    save: () => void;
    select: (card: LandingCard) => void;
    catalogue: LandingCard[];
    staffPicks?: LandingCard[];
    activity?: GamesActivity | null;
    showSaved: () => void;
    close: () => void;
}

function kind(card: LandingCard): Shelf {
    return card.templateStatus
        ? "Templates"
        : isGame(card)
        ? "Games"
        : "Galleries";
}

function byline(card: LandingCard) {
    return card.house ? "Oncyber" : creatorLabel(card.creator);
}

export function CatalogGrid({
    shelf,
    saved,
    list,
    select,
    back,
}: {
    shelf: Shelf;
    saved: boolean;
    list: LandingCard[];
    select: (card: LandingCard) => void;
    back: () => void;
}) {
    const { t } = useCyberTranslation();
    const templates = !saved && templateTitle(shelf);
    const title = t(saved ? "Saved" : templates || shelf);
    return (
        <Grid aria-label={title}>
            <div className="grid-head">
                <button
                    type="button"
                    autoFocus
                    className="plain"
                    onClick={back}
                >
                    <Icon name="back" />
                    {t("Back")}
                </button>
                <h2>{title}</h2>
            </div>
            <div className="collection">
                {list.map((card) => (
                    <button
                        className="plain entry"
                        type="button"
                        key={card.id}
                        onClick={() => select(card)}
                    >
                        <span className="thumbnail">
                            <CoverImage card={card} />
                        </span>
                        <span>
                            <bdi>{card.title}</bdi>
                            <small>
                                {byline(card) ||
                                    t(card.buildStatus || kind(card))}
                            </small>
                        </span>
                    </button>
                ))}
            </div>
            {!list.length &&
                (saved ? (
                    <EmptyState
                        size="page"
                        icon={<Icon name="gallery" size={24} />}
                        title={t("Nothing saved yet.")}
                        detail={t("Save a game or gallery to see it here.")}
                    >
                        <ActionButton
                            $shape="pill"
                            $variant="white"
                            onClick={back}
                        >
                            {t("Explore")}
                        </ActionButton>
                    </EmptyState>
                ) : (
                    <EmptyState
                        size="page"
                        icon="search"
                        title={t("No results.")}
                    />
                ))}
            {templates && (
                <div className="grid-links">
                    <a className="plain" href="/?create=gallery">
                        {t("Browse all templates")}
                        <Icon name="arrow" />
                    </a>
                </div>
            )}
        </Grid>
    );
}

function suggestions(cards: LandingCard[]) {
    const games = cards.filter(isGame);
    const galleries = cards.filter((card) => kind(card) === "Galleries");
    return [
        games[0],
        galleries[0],
        games[1],
        galleries[1],
        cards.find((card) => card.templateStatus),
    ].filter(Boolean);
}

const searchFilters = [
    "All",
    "Games",
    "Galleries",
    "Templates",
    "Staff picks",
] as const;
type SearchFilter = (typeof searchFilters)[number];

function Search({ catalogue, staffPicks, select, showSaved }: PanelProps) {
    const { t } = useCyberTranslation();
    const [filter, setFilter] = useState<SearchFilter>("All");
    const [query, setQuery] = useState("");
    const list = useRef<HTMLDivElement>(null);
    const featured = suggestions(catalogue);
    // Keep the console route. Discovery handles debouncing, cancellation,
    // remote search and pagination. Templates can still arrive as we type.
    const search = useDiscovery(
        {
            initialFilters: { ...DEFAULT_FILTERS, category: "most-visited" },
            initialFeed: { cards: featured, cursor: "", hasMore: false },
            initialError: false,
        },
        { syncUrl: false }
    );
    function update(text: string, scope: SearchFilter) {
        setQuery(text);
        setFilter(scope);
        if (list.current) list.current.scrollTop = 0;
        // Global search has no staff facet. Read the curated feed once and
        // narrow it locally, without paginating into the Popular feed.
        const remote = scope !== "Staff picks" && scope !== "Templates";
        search.update({
            category:
                scope === "Staff picks" && !staffPicks
                    ? "staff"
                    : "most-visited",
            q: remote && normalizeSearch(text).length >= 2 ? text : "",
        });
    }
    const staff = filter === "Staff picks";
    const remote = !!search.filters.q;
    const fetching = remote || (staff && !staffPicks);
    const loading = fetching && search.loading;
    const failed =
        fetching &&
        (search.error || search.limitedSearch || search.loadMoreError);
    const more = remote && filter !== "Games" && search.hasMore;
    const accepts = (card: LandingCard) =>
        filter === "All" ||
        (staff ? card.section !== "popular" : kind(card) === filter);
    // An initial @ while typing a username has no search terms yet.
    const exploring = !normalizeSearch(query) && filter === "All";
    const source = staff
        ? staffPicks ?? search.cards
        : exploring
        ? featured
        : catalogue;
    const local = source.filter(accepts);
    const results = new Map<string, LandingCard>();
    for (const card of local) {
        const tags = [...card.tags, card.id, kind(card), byline(card)];
        if (
            !query ||
            filterBrowseCards([{ ...card, tags }], {
                ...DEFAULT_FILTERS,
                q: query,
            }).length
        )
            results.set(card.href, card);
    }
    if (remote) {
        for (const card of search.cards) {
            if (accepts(card) && !results.has(card.href))
                results.set(card.href, card);
        }
    }
    const first = results.values().next().value;
    return (
        <>
            <form
                className="search-field"
                role="search"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (first) select(first);
                }}
            >
                <Icon name="search" size={25} />
                <input
                    type="search"
                    aria-label={t("Search")}
                    placeholder={t("Search Oncyber")}
                    autoComplete="off"
                    maxLength={300}
                    value={query}
                    onChange={(event) => update(event.target.value, filter)}
                />
            </form>
            <div
                className="search-filters"
                role="group"
                aria-label={t("Filter results")}
            >
                {searchFilters.map((scope) => (
                    <button
                        key={scope}
                        className="plain"
                        type="button"
                        data-search-filter=""
                        aria-pressed={filter === scope}
                        onClick={() => update(query, scope)}
                    >
                        {t(scope)}
                    </button>
                ))}
            </div>
            <div className="result-status">
                <span role="status">
                    {exploring
                        ? t("Explore")
                        : loading
                        ? t("Searching…")
                        : results.size
                        ? t(
                              results.size === 1
                                  ? "1 result"
                                  : "{count} results",
                              { count: results.size }
                          )
                        : !failed &&
                          t("No results. Try a game, artist or space name.")}
                </span>
                <button
                    type="button"
                    className="plain saved-link"
                    onClick={showSaved}
                >
                    {t("Saved")} <Icon name="forward" />
                </button>
            </div>
            <div className="results-list" ref={list}>
                {Array.from(results.values(), (card) => (
                    <button
                        type="button"
                        className="plain result"
                        data-match=""
                        key={card.href}
                        onClick={() => select(card)}
                    >
                        <span className="thumbnail">
                            <CoverImage card={card} />
                        </span>
                        <span>
                            <bdi>{card.title}</bdi>
                            <small>
                                {[byline(card), t(kind(card))]
                                    .filter(Boolean)
                                    .join(" · ")}
                            </small>
                        </span>
                        <Icon name="forward" />
                    </button>
                ))}
                {failed && (
                    <p role="alert">
                        {t("Search is temporarily unavailable.")}{" "}
                        <button
                            type="button"
                            className="plain"
                            onClick={
                                search.loadMoreError
                                    ? search.loadMore
                                    : search.retry
                            }
                        >
                            {t("Try again")}
                        </button>
                    </p>
                )}
                {more && !failed && (
                    <ActionButton
                        $shape="pill"
                        disabled={search.loadingMore}
                        onClick={search.loadMore}
                    >
                        {t(search.loadingMore ? "Loading…" : "Load more")}
                    </ActionButton>
                )}
            </div>
        </>
    );
}

/** Text that may outgrow its panel. Keys and controllers can reach it then. */
function Reading({ children }: { children: ReactNode }) {
    const box = useRef<HTMLDivElement>(null);
    const [scrolls, setScrolls] = useState(false);
    useIsoLayoutEffect(() => {
        const el = box.current;
        const measure = () => setScrolls(el.scrollHeight > el.clientHeight + 1);
        measure();
        if (typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        // Async reviews can change the contents without resizing the scroller.
        if (el.firstElementChild) observer.observe(el.firstElementChild);
        return () => observer.disconnect();
    }, [children]);
    return (
        <div
            className="reading"
            ref={box}
            data-scrolls={scrolls || undefined}
            tabIndex={scrolls ? 0 : undefined}
        >
            {children}
        </div>
    );
}

function reviewedGame(card?: LandingCard) {
    return (
        card &&
        isGame(card) &&
        HOME_GAME_IDS.find((id) => card.href === "/games/" + id)
    );
}

function Details({
    current,
    updateRating,
    close,
    signIn,
    action,
    launch,
    save,
    saved,
    showSaved,
    activity,
}: PanelProps) {
    const { t } = useCyberTranslation();
    const [copied, setCopied] = useState(false);
    const [manual, setManual] = useState("");
    async function copy() {
        const link = new URL(current.href, window.location.origin).href;
        try {
            await navigator.clipboard.writeText(link);
            setCopied(true);
            setManual("");
        } catch {
            setCopied(false);
            setManual(link);
        }
    }
    if (!current) return <p>{t("This selection is unavailable.")}</p>;
    const game = reviewedGame(current);
    const cover = (
        <div className="wide thumbnail">
            <CoverImage card={current} />
        </div>
    );
    const copyAndReviews = (
        <div className={game ? "game-copy" : undefined}>
            <Meta card={current} />
            <h2>
                <bdi>{current.title}</bdi>
            </h2>
            <Players card={current} activity={activity} />
            {current.description && (
                <p>
                    <bdi>{current.description}</bdi>
                </p>
            )}
            {manual && (
                <label className="manual">
                    {t("Copy this link manually")}
                    <input
                        readOnly
                        value={manual}
                        onFocus={(e) => e.currentTarget.select()}
                    />
                </label>
            )}
            {game && (
                <GameReviews
                    key={game}
                    game={game}
                    signIn={() => {
                        close();
                        signIn?.();
                    }}
                    onSummary={(summary) => updateRating?.(game, summary)}
                />
            )}
        </div>
    );
    return (
        <>
            {!game && cover}
            <Reading>
                {game ? (
                    <div>
                        {cover}
                        {copyAndReviews}
                    </div>
                ) : (
                    copyAndReviews
                )}
            </Reading>
            <div className="panel-actions">
                <ActionButton
                    $shape="pill"
                    $variant="white"
                    data-primary=""
                    disabled={current.opening}
                    onClick={launch}
                >
                    {action}
                </ActionButton>
                <ActionButton
                    $shape="pill"
                    data-save=""
                    aria-pressed={saved}
                    aria-keyshortcuts={shortcuts.save.key}
                    onClick={save}
                >
                    <Icon name={saved ? "check" : "plus"} />
                    {t(saved ? "Saved" : "Save")}
                    <Hint name="save" />
                </ActionButton>
                <ActionButton $shape="pill" onClick={copy}>
                    <Icon name={copied ? "check" : "copy"} />
                    <span aria-live="polite">
                        {t(copied ? "Copied" : "Copy link")}
                    </span>
                </ActionButton>
                {saved && (
                    <button
                        type="button"
                        className="plain library-link"
                        onClick={showSaved}
                    >
                        {t("View saved")}
                        <Icon name="forward" />
                    </button>
                )}
            </div>
        </>
    );
}

function Controls({
    connected,
    family = "generic",
    hints,
    setHints,
    close,
}: PanelProps) {
    const { t } = useCyberTranslation();
    const [pad, setPad] = useState(hints);
    const choose = (controller: boolean) => {
        setPad(controller);
        setHints(controller);
    };
    return (
        <>
            <h2 className="controls-heading">{t("Controls")}</h2>
            <div className="panel-actions">
                {["Keyboard", "Controller"].map((name, i) => (
                    <ActionButton
                        key={name}
                        $shape="pill"
                        aria-pressed={pad === !!i}
                        data-primary={pad === !!i || undefined}
                        onClick={() => choose(!!i)}
                    >
                        {t(name)}
                    </ActionButton>
                ))}
            </div>
            <button
                type="button"
                className="plain bindings"
                aria-haspopup="dialog"
                onClick={(event) => {
                    // Release the native modal and restore focus
                    // before ControllerHost takes focus in its own panel.
                    event.currentTarget.closest("dialog")?.close();
                    close();
                    setControllerPanelOpen(true);
                }}
            >
                {t(connected ? "Controller settings" : "Connect a controller")}
                <Icon name="forward" size={16} />
            </button>
            {pad && connected && (
                <p className="paired" role="status">
                    <Icon name="check" size={16} />
                    {t("Controller connected.")}
                </p>
            )}
            <dl>
                {Object.values(shortcuts).map(({ label, key, buttons }) => (
                    <div key={label}>
                        <dt>{t(label)}</dt>
                        <dd>
                            <kbd>
                                {pad
                                    ? buttons
                                          .map((button) =>
                                              t(
                                                  buttonLabel(button, family, {
                                                      exact: true,
                                                  })
                                              )
                                          )
                                          .join(" / ")
                                    : key}
                            </kbd>
                        </dd>
                    </div>
                ))}
            </dl>
            {!pad && <p>{t("Shortcuts work throughout the home screen.")}</p>}
        </>
    );
}

export function HomePanel(props: PanelProps) {
    const { t } = useCyberTranslation();
    const { panel, close } = props;
    const dialog = useRef<HTMLDialogElement>(null);
    useIsoLayoutEffect(() => {
        const modal = dialog.current;
        modal.showModal();
        modal
            .querySelector<HTMLElement>(
                panel === "search" ? "input" : "[data-primary]"
            )
            ?.focus({ preventScroll: true });
        return () => modal.close();
    }, [panel]);
    const Content = { search: Search, details: Details, controls: Controls }[
        panel
    ];
    return (
        <Modal
            data-console-dialog={panel}
            data-reviews={
                (panel === "details" && reviewedGame(props.current)) ||
                undefined
            }
            ref={dialog}
            aria-label={t(
                panel === "search"
                    ? "Search"
                    : panel === "controls"
                    ? "Controls"
                    : "Details"
            )}
            onCancel={close}
            onKeyDown={(event) => {
                if (event.key === "Escape") {
                    event.preventDefault();
                    close();
                }
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) close();
            }}
        >
            <button
                type="button"
                className="plain dismiss"
                aria-label={t("Close")}
                onClick={close}
            >
                <Icon name="close" size={24} />
            </button>
            <div className="body">
                <Content {...props} />
            </div>
        </Modal>
    );
}
