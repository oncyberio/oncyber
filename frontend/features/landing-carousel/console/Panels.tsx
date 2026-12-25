import { useRef, useState } from "react";
import { useIsoLayoutEffect } from "@components/hooks/useIsoLayoutEffect";
import { normalizeSearch } from "@utils/searchText";
import { useCyberTranslation } from "@components/context/I18nContext";
import { ActionButton } from "@styles/brand";
import { CoverImage } from "../components/ExperienceCard";
import Icon from "../components/Icon";
import { DEFAULT_FILTERS, creatorLabel, filterBrowseCards } from "../data";
import useDiscovery from "../hooks/useDiscovery";
import type { LandingCard } from "../types";
import { isGame } from "./catalog";
import { type Shelf, templateTitle } from "./navigation";
import { Meta } from "./Shelf";
import { Grid, Modal } from "./PanelStyles";

import ControllerGuide from "@features/controller/ControllerGuide";
import PlayersButton from "@features/local-players/PlayersButton";

export type Panel = "search" | "details" | "controls";
interface PanelProps {
    panel: Panel;
    connected: boolean;
    hints: boolean;
    setHints: (value: boolean) => void;
    current: LandingCard;
    action: string;
    launch: () => void;
    saved: boolean;
    save: () => void;
    select: (card: LandingCard) => void;
    catalogue: LandingCard[];
    showSaved: () => void;
    onReplay: () => void;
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
    search,
    back,
    more,
}: {
    shelf: Shelf;
    saved: boolean;
    list: LandingCard[];
    select: (card: LandingCard) => void;
    search: () => void;
    back: () => void;
    more?: () => void;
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
                <ActionButton $shape="pill" onClick={search}>
                    <Icon name="search" />
                    {t("Search")}
                </ActionButton>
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
            {!list.length && (
                <p role="status">
                    {t(
                        saved
                            ? "Save a game or gallery to see it here."
                            : "No results."
                    )}
                </p>
            )}
            <div className="grid-links">
                {more && (
                    <ActionButton $shape="pill" onClick={more}>
                        {t("Load more")}
                    </ActionButton>
                )}
                <a
                    className="plain"
                    href={templates ? "/?create=gallery" : "/landing-carousel"}
                >
                    {t(
                        templates
                            ? "Browse all templates"
                            : "Browse with filters"
                    )}
                    <Icon name="arrow" />
                </a>
            </div>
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

function Search({ catalogue, select, showSaved }: PanelProps) {
    const { t } = useCyberTranslation();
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
    // An initial @ while typing a username has no search terms yet. Keep
    // the suggestions instead of mounting every thumbnail in the catalog.
    const q = normalizeSearch(search.filters.q);
    const local = q
        ? filterBrowseCards(
              catalogue.map((card) => ({
                  ...card,
                  tags: [...card.tags, card.id, kind(card), byline(card)],
              })),
              search.filters
          )
        : featured;
    const results = new Map(local.map((card) => [card.href, card]));
    if (q) {
        for (const card of search.cards) {
            if (!results.has(card.href)) results.set(card.href, card);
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
                    value={search.filters.q}
                    onChange={(event) =>
                        search.update({ q: event.target.value })
                    }
                />
            </form>
            <div className="results-list">
                <div className="result-status">
                    <span role="status">
                        {!q
                            ? t("Explore")
                            : search.loading
                            ? t("Searching…")
                            : results.size
                            ? t(
                                  results.size === 1
                                      ? "1 result"
                                      : "{count} results",
                                  { count: results.size }
                              )
                            : !search.error &&
                              t(
                                  "No results. Try a game, artist or space name."
                              )}
                    </span>
                    <button
                        type="button"
                        className="plain saved-link"
                        onClick={showSaved}
                    >
                        {t("Saved")} <Icon name="forward" />
                    </button>
                </div>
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
                {q && (search.limitedSearch || search.loadMoreError) && (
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
                {q && search.hasMore && !search.loadMoreError && (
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

function Details({
    current,
    action,
    launch,
    save,
    saved,
    showSaved,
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
    return (
        <>
            <div className="wide thumbnail">
                <CoverImage card={current} />
            </div>
            <Meta card={current} />
            <h2>
                <bdi>{current.title}</bdi>
            </h2>
            {current.description && (
                <p>
                    <bdi>{current.description}</bdi>
                </p>
            )}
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
                <ActionButton $shape="pill" aria-pressed={saved} onClick={save}>
                    <Icon name={saved ? "check" : "plus"} />
                    {t(saved ? "Saved" : "Save")}
                </ActionButton>
                <ActionButton $shape="pill" onClick={copy}>
                    <Icon name={copied ? "check" : "copy"} />
                    <span aria-live="polite">
                        {t(copied ? "Copied" : "Copy link")}
                    </span>
                </ActionButton>
            </div>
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
        </>
    );
}

const shortcuts = [
    ["Browse", "← / →", "Left stick"],
    ["Select", "Enter", "A"],
    ["Back", "Esc", "B"],
    ["Details", "I", "X"],
    ["Search", "/", "Y"],
    ["Switch sections", "Q / E", "LB / RB"],
    ["Avatar", "V", "Right stick"],
    ["Chat", "T", "Left stick click"],
];

function Controls({
    connected,
    hints,
    setHints,
    showSaved,
    onReplay,
}: PanelProps) {
    const { t } = useCyberTranslation();
    // The gamepad in the footer goes directly to setup when no pad is visible.
    const [pad, setPad] = useState(!connected || hints);
    const [layout, setLayout] = useState(false);
    const setup = pad && !connected && !layout;
    const primary = useRef<HTMLButtonElement>(null);
    const choose = (controller: boolean) => {
        setPad(controller);
        setLayout(false);
        setHints(controller);
    };
    useIsoLayoutEffect(() => {
        if (!setup) primary.current?.focus();
    }, [setup]);

    if (setup)
        return (
            <>
                <div className="controls-heading">
                    <h2>{t("Controller")}</h2>
                    <button
                        type="button"
                        className="plain saved-link"
                        onClick={() => choose(false)}
                    >
                        {t("Keyboard")}
                    </button>
                </div>
                <ControllerGuide />
                <button
                    type="button"
                    className="plain bindings"
                    onClick={() => setLayout(true)}
                >
                    {t("Show button layout")}
                    <Icon name="forward" size={16} />
                </button>
            </>
        );
    return (
        <>
            <div className="controls-heading">
                <h2>{t("Controls")}</h2>
                <button
                    type="button"
                    className="plain saved-link"
                    onClick={showSaved}
                >
                    <Icon name="folder" />
                    {t("Saved")}
                </button>
            </div>
            <div className="panel-actions">
                {["Keyboard", "Controller"].map((name, i) => (
                    <ActionButton
                        key={name}
                        $shape="pill"
                        aria-pressed={pad === !!i}
                        data-primary={pad === !!i || undefined}
                        ref={pad === !!i ? primary : undefined}
                        onClick={() => choose(!!i)}
                    >
                        {t(name)}
                    </ActionButton>
                ))}
            </div>
            {pad &&
                (connected ? (
                    <p className="paired" role="status">
                        <Icon name="check" size={16} />
                        {t("Controller connected.")}
                    </p>
                ) : (
                    <button
                        type="button"
                        className="plain bindings"
                        onClick={() => setLayout(false)}
                    >
                        {t("Connect a controller")}
                        <Icon name="forward" size={16} />
                    </button>
                ))}
            <dl>
                {shortcuts.map(([label, key, button]) => (
                    <div key={label}>
                        <dt>{t(label)}</dt>
                        <dd>
                            <kbd>{pad ? t(button) : key}</kbd>
                        </dd>
                    </div>
                ))}
            </dl>
            {!pad && <p>{t("Shortcuts work throughout the home screen.")}</p>}
            <PlayersButton />
            <div className="panel-actions">
                <button type="button" className="plain" onClick={onReplay}>
                    <Icon name="refresh" />
                    {t("Replay startup")}
                </button>
            </div>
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
        modal.querySelector<HTMLElement>("input,[data-primary]")?.focus();
        return () => modal.close();
    }, [panel]);
    const Content = { search: Search, details: Details, controls: Controls }[
        panel
    ];
    return (
        <Modal
            data-console-dialog={panel}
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
            <div className="body">
                <button
                    type="button"
                    className="plain dismiss"
                    aria-label={t("Close")}
                    onClick={close}
                >
                    <Icon name="close" size={24} />
                </button>
                <Content {...props} />
            </div>
        </Modal>
    );
}
