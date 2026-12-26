import { useEffect, useId, useRef, useState } from "react";
import styled from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import GameActivity from "@features/games/discovery/GameActivityView";
import type { GamesActivity } from "@features/games/discovery/gameActivity";
import { playWith } from "@features/games/discovery/playWith";
import { gameIdOf, playOf } from "@features/games/discovery/rankGames";
import type { RatingSummary } from "@features/games/reviews/types";
import { baseTokens, landingTokens } from "@styles/tokens";
import { CoverImage } from "../components/ExperienceCard";
import { creatorLabel, FEED_CATEGORIES } from "../data";
import Icon from "../components/Icon";
import type { FeedCategory, LandingCard } from "../types";
import { type Shelf, templateTitle } from "./navigation";
import { isGame } from "./catalog";
import PlayerSeats, { type SeatedPerson } from "./PlayerSeats";
import { StarRating } from "./StarRating";

export function Meta({ card }: { card: LandingCard }) {
    const { t } = useCyberTranslation();
    const name = card.house ? "Oncyber" : creatorLabel(card.creator);
    const genre = isGame(card)
        ? card.tags.find((tag) => tag.toLowerCase() !== "game") || t("Game")
        : card.templateStatus === "free"
        ? t("Free template")
        : card.templateStatus === "owned"
        ? t("Owned template")
        : t(card.templateStatus ? "Studio template" : "Gallery");
    return (
        <div className="metadata">
            {name && (
                <>
                    <span>
                        <bdi>{name}</bdi>
                        {card.house && (
                            <svg
                                viewBox="0 0 24 24"
                                aria-label={t("Verified")}
                                fill="currentColor"
                            >
                                <path d="m12 0 2.6 2 3.4-.1 1.4 3 3 1.4-.3 3.3L24 12l-1.9 2.5.3 3.2-3 1.4-1.4 3-3.4-.1-2.6 2-2.6-2-3.4.1-1.4-3-3-1.4.3-3.2L0 12l1.9-2.4-.3-3.3 3-1.4 1.4-3 3.4.1Z" />
                                <path
                                    fill="none"
                                    stroke="var(--oc-panel)"
                                    strokeWidth="2.4"
                                    d="m7.5 12 3 3.2 6-6.5"
                                />
                            </svg>
                        )}
                    </span>
                    <i />
                </>
            )}
            <bdi>{genre}</bdi>
            {card.visits > 0 && (
                <>
                    <i />
                    <span>
                        {card.visits.toLocaleString("en-US")}{" "}
                        {t(card.visits === 1 ? "visit" : "visits")}
                    </span>
                </>
            )}
        </div>
    );
}

/** Who is in a game now, and apart from that how many it takes. */
export function Players({
    card,
    activity,
}: {
    card: LandingCard;
    activity?: GamesActivity | null;
}) {
    if (!isGame(card)) return null;
    return (
        <GameActivity
            className="players"
            activity={activity?.[gameIdOf(card)]}
            play={playOf(card)}
        />
    );
}

const Badge = styled.span`
    &&& {
        /* A narrow cover can put the stars below the player count. */
        max-width: 92%;
        flex-wrap: wrap;
        justify-content: center;
        row-gap: 0.1em;
        border-radius: 1em;
        @media (max-width: 374px), (max-height: 660px) {
            font-size: ${baseTokens.font.size.micro}px;
        }
    }
    .player-count {
        display: flex;
        align-items: center;
        gap: 0.35em;
    }
    && [role="img"] {
        max-width: 100%;
        color: ${landingTokens.console.star};
        svg {
            width: 1em;
            height: 1em;
            min-width: 0;
        }
    }
    /* On a phone held sideways a second line would cover most of the art. */
    @media (max-height: 440px) {
        &&& {
            padding: 0.2em 0.4em;
            column-gap: 0.25em;
        }
        && .player-count {
            gap: 0.2em;
            svg {
                width: 1em;
            }
        }
        && [role="img"] {
            flex: 1 1 3.4em;
            min-width: 0;
        }
    }
`;

/** A game starts at five stars until players give it a score. */
function GameBadge({
    card,
    id,
    summary,
}: {
    card: LandingCard;
    id: string;
    summary?: RatingSummary;
}) {
    const { t, i18n } = useCyberTranslation();
    const play = playOf(card);
    const players = play && playWith(play);
    const says = players
        ? [players.how, players.many].map(({ text, values }) => t(text, values))
        : [];
    const rated = summary?.count > 0;
    const value = rated ? summary.average : 5;
    const label = rated
        ? t("Rated {value} out of 5 stars", {
              value: value.toLocaleString(i18n, { maximumFractionDigits: 1 }),
          })
        : t("Starts at 5 out of 5 stars");
    return (
        <>
            <Badge className="for-how-many" aria-hidden="true">
                {players && (
                    <span className="player-count">
                        <Icon name={play.max > 1 ? "people" : "user"} />
                        {t(players.short.text, players.short.values)}
                    </span>
                )}
                <StarRating value={value} label={label} />
            </Badge>
            <span hidden id={id}>
                {[...says, label].join(". ")}
            </span>
        </>
    );
}

interface Props {
    list: LandingCard[];
    shelf: Shelf;
    category: FeedCategory;
    changeCategory: (category: FeedCategory) => void;
    expanded: boolean;
    toggleGrid: () => void;
    retry?: () => void;
    loading: boolean;
    current: LandingCard;
    select: (card: LandingCard) => void;
    launch: () => void;
    move: (delta: number) => void;
    back: () => void;
    more?: () => void;
    activity?: GamesActivity | null;
    ratings?: Record<string, RatingSummary>;
    /** Everyone who would play: the visitor, then whoever is with them. */
    people?: readonly SeatedPerson[];
    /** Opens the way to bring someone along. */
    invite?: () => void;
    /** The pointer came over the tiles, or left them. */
    onHold?: (held: boolean) => void;
}

export default function CardShelf({
    list,
    shelf,
    category,
    changeCategory,
    expanded,
    toggleGrid,
    retry,
    loading,
    current,
    select,
    launch,
    move,
    back,
    more,
    activity,
    ratings,
    people = [],
    invite,
    onHold,
}: Props) {
    const { t } = useCyberTranslation();
    const badges = useId();
    const play = current && isGame(current) ? playOf(current) : null;
    const track = useRef<HTMLDivElement>(null);
    const [left, setLeft] = useState(false);
    const [right, setRight] = useState(false);
    const selected = useRef<HTMLButtonElement>(null);
    // Native lazy loading can fetch a whole horizontal shelf on a phone.
    // Put the first pair in the HTML. Warm one extra tile on larger screens.
    const [loaded, setLoaded] = useState(() => new Set<string>());
    useEffect(() => {
        const el = track.current;
        if (list.length < 3) return;
        if (typeof IntersectionObserver === "undefined") {
            setLoaded(new Set(list.map((card) => card.id)));
            return;
        }
        const observer = new IntersectionObserver(
            (entries) => {
                const incoming = entries.filter(
                    (entry) => entry.isIntersecting
                );
                if (!incoming.length) return;
                for (const entry of incoming) observer.unobserve(entry.target);
                setLoaded((old) => {
                    const next = new Set(old);
                    for (const entry of incoming) {
                        next.add(entry.target.getAttribute("data-tile"));
                    }
                    return next;
                });
            },
            {
                root: el,
                rootMargin: expanded
                    ? "100px 0px"
                    : window.matchMedia?.("(max-width: 620px)")?.matches
                    ? "0px 48px"
                    : "0px 180px",
            }
        );
        el.querySelectorAll("[data-tile]").forEach((tile, index) => {
            if (index > 1) observer.observe(tile);
        });
        return () => observer.disconnect();
    }, [list, expanded]);
    useEffect(() => () => onHold?.(false), [onHold]);
    function edges() {
        const el = track.current;
        if (!el) return;
        setLeft(el.scrollLeft > 2);
        setRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    }
    useEffect(() => {
        const el = track.current;
        if (expanded) return;
        const wheel = (event: WheelEvent) => {
            if (
                event.ctrlKey ||
                Math.abs(event.deltaY) <= Math.abs(event.deltaX)
            )
                return;
            event.preventDefault();
            el.scrollLeft += event.deltaY;
        };
        el.addEventListener("wheel", wheel, { passive: false });
        return () => el.removeEventListener("wheel", wheel);
    }, [expanded]);
    useEffect(() => {
        const el = track.current;
        const tile = selected.current;
        const center = () => {
            if (tile && expanded) {
                const start = tile.offsetTop - 10;
                const end =
                    tile.offsetTop + tile.offsetHeight + 10 - el.clientHeight;
                if (el.scrollTop > start) el.scrollTop = start;
                else if (el.scrollTop < end) el.scrollTop = end;
            } else if (tile) {
                const pad =
                    el.firstElementChild instanceof HTMLElement
                        ? el.firstElementChild.offsetLeft
                        : 0;
                const start = tile.offsetLeft - pad;
                const end =
                    tile.offsetLeft + tile.offsetWidth + pad - el.clientWidth;
                if (el.scrollLeft > start || el.scrollLeft < end)
                    el.scrollTo({
                        left: el.scrollLeft > start ? start : end,
                        behavior: window.matchMedia(
                            "(prefers-reduced-motion: reduce)"
                        ).matches
                            ? "auto"
                            : "smooth",
                    });
            }
            edges();
        };
        center();
        const observer = new ResizeObserver(center);
        observer.observe(el);
        if (tile) observer.observe(tile);
        return () => observer.disconnect();
    }, [current, list.length, expanded]);
    return (
        <section
            className="stage"
            aria-label={t(shelf)}
            data-shelf={shelf}
            data-expanded={expanded || undefined}
        >
            {templateTitle(shelf) && (
                <div className="crumb">
                    <button className="plain" onClick={back}>
                        <Icon name="back" />
                        {t(templateTitle(shelf))}
                    </button>
                    <button
                        className="plain"
                        onClick={toggleGrid}
                        aria-label={t("Browse templates")}
                    >
                        <Icon name="grid" />
                    </button>
                </div>
            )}
            {current && (
                <div className="hero" key={current.id}>
                    <h1
                        title={current.title}
                        aria-live="polite"
                        data-long={current.title.length > 15 || undefined}
                    >
                        <bdi>{current.title}</bdi>
                    </h1>
                    <Meta card={current} />
                    {play && (
                        <PlayerSeats
                            play={play}
                            people={people}
                            activity={activity?.[gameIdOf(current)]}
                            invite={invite}
                        />
                    )}
                </div>
            )}
            {shelf === "Galleries" && (
                <div
                    className="gallery-options"
                    role="group"
                    aria-label={t("Filter galleries")}
                >
                    <div className="gallery-categories">
                        {FEED_CATEGORIES.map(({ value, label }) => (
                            <button
                                key={value}
                                type="button"
                                className="plain"
                                aria-label={t(label)}
                                aria-pressed={category === value}
                                onClick={() => changeCategory(value)}
                            >
                                {value === "oncyberlabs" ? (
                                    <>
                                        <span className="labs-full">
                                            {t(label)}
                                        </span>
                                        <span className="labs-short">
                                            {t("Labs")}
                                        </span>
                                    </>
                                ) : (
                                    t(label)
                                )}
                            </button>
                        ))}
                    </div>
                    {(expanded || list.length > 3 || more) && (
                        <button
                            type="button"
                            className="plain layout-switch"
                            aria-controls="gallery-tiles"
                            aria-expanded={expanded}
                            title={t(
                                expanded ? "Show one row" : "Show more rows"
                            )}
                            aria-label={t(
                                expanded ? "Show one row" : "Show more rows"
                            )}
                            onClick={toggleGrid}
                        >
                            <Icon name={expanded ? "chevron" : "grid"} />
                        </button>
                    )}
                </div>
            )}
            <div
                className="shelf"
                onPointerEnter={({ pointerType }) =>
                    onHold?.(pointerType === "mouse")
                }
                onPointerLeave={() => onHold?.(false)}
            >
                <div
                    className="track"
                    id={shelf === "Galleries" ? "gallery-tiles" : undefined}
                    ref={track}
                    onScroll={edges}
                >
                    {!list.length && !retry && (
                        <span className="shelf-status" role="status">
                            {t(loading ? "Loading…" : "No galleries found.")}
                        </span>
                    )}
                    {list.map((card, index) => (
                        <button
                            key={card.id}
                            ref={card === current ? selected : null}
                            className="tile plain"
                            data-tile={card.id}
                            aria-pressed={card === current}
                            aria-label={card.title}
                            aria-describedby={
                                isGame(card) ? badges + card.id : undefined
                            }
                            title={card.title}
                            tabIndex={
                                card === current ||
                                (index === 0 && !list.includes(current))
                                    ? 0
                                    : -1
                            }
                            onLoadCapture={(event) => {
                                const image = event.target;
                                if (
                                    image instanceof HTMLImageElement &&
                                    image.naturalHeight
                                ) {
                                    const ratio = Math.max(
                                        0.65,
                                        Math.min(
                                            2.1,
                                            image.naturalWidth /
                                                image.naturalHeight
                                        )
                                    );
                                    event.currentTarget.style.setProperty(
                                        "--ratio",
                                        String(ratio)
                                    );
                                    edges();
                                }
                            }}
                            onClick={() =>
                                card === current ? launch() : select(card)
                            }
                        >
                            {(index < 2 ||
                                card === current ||
                                loaded.has(card.id)) && (
                                <CoverImage card={card} onStage />
                            )}
                            {isGame(card) && (
                                <GameBadge
                                    card={card}
                                    id={badges + card.id}
                                    summary={ratings?.[gameIdOf(card)]}
                                />
                            )}
                        </button>
                    ))}
                    {(more || retry) && (
                        <button className="plain more" onClick={retry || more}>
                            {t(retry ? "Try again" : "Load more")}
                        </button>
                    )}
                </div>
                {!expanded && left && (
                    <button
                        className="edge plain prev"
                        onClick={() => move(-1)}
                        aria-label={t("Previous")}
                    >
                        <Icon name="chevron" />
                    </button>
                )}
                {!expanded && right && (
                    <button
                        className="edge plain next"
                        onClick={() => move(1)}
                        aria-label={t("Next")}
                    >
                        <Icon name="chevron" />
                    </button>
                )}
            </div>
        </section>
    );
}
