import { useEffect, useRef, useState } from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import { CoverImage } from "../components/ExperienceCard";
import { creatorLabel } from "../data";
import Icon from "../components/Icon";
import type { LandingCard } from "../types";
import { type Shelf, templateTitle } from "./navigation";
import { isGame } from "./catalog";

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
    const players = card.players;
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
            {players && (
                <>
                    <i />
                    <span>
                        <Icon name="people" />
                        {players.min === players.max
                            ? players.min
                            : [players.min, players.max].join("–")}{" "}
                        {t(players.max === 1 ? "player" : "players")}
                    </span>
                </>
            )}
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

interface Props {
    list: LandingCard[];
    shelf: Shelf;
    current: LandingCard;
    select: (card: LandingCard) => void;
    launch: () => void;
    details: () => void;
    move: (delta: number) => void;
    back: () => void;
    more?: () => void;
}

export default function CardShelf({
    list,
    shelf,
    current,
    select,
    launch,
    details,
    move,
    back,
    more,
}: Props) {
    const { t } = useCyberTranslation();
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
                rootMargin: window.matchMedia?.("(max-width: 620px)")?.matches
                    ? "0px 48px"
                    : "0px 180px",
            }
        );
        el.querySelectorAll("[data-tile]").forEach((tile, index) => {
            if (index > 1) observer.observe(tile);
        });
        return () => observer.disconnect();
    }, [list]);
    function edges() {
        const el = track.current;
        if (!el) return;
        setLeft(el.scrollLeft > 2);
        setRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    }
    useEffect(() => {
        const el = track.current;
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
    }, []);
    useEffect(() => {
        const el = track.current;
        const tile = selected.current;
        const center = () => {
            if (tile) {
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
    }, [current, list.length]);
    return (
        <section className="stage" aria-label={t(shelf)}>
            {templateTitle(shelf) && (
                <button className="crumb plain" onClick={back}>
                    <Icon name="back" />
                    {t(templateTitle(shelf))}
                </button>
            )}
            <div className="hero" key={current.id}>
                <h1
                    title={current.title}
                    aria-live="polite"
                    data-long={current.title.length > 15 || undefined}
                >
                    <bdi>{current.title}</bdi>
                </h1>
                <Meta card={current} />
            </div>
            <div className="shelf">
                <div className="track" ref={track} onScroll={edges}>
                    {list.map((card, index) => (
                        <button
                            key={card.id}
                            ref={card === current ? selected : null}
                            className="tile plain"
                            data-tile={card.id}
                            aria-pressed={card === current}
                            aria-label={card.title}
                            title={card.title}
                            tabIndex={card === current ? 0 : -1}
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
                            onClick={(event) => {
                                if (card !== current) return select(card);
                                if (
                                    event.detail > 0 &&
                                    window.matchMedia("(pointer:coarse)")
                                        .matches
                                )
                                    details();
                                else launch();
                            }}
                        >
                            {(index < 2 ||
                                card === current ||
                                loaded.has(card.id)) && (
                                <CoverImage card={card} onStage />
                            )}
                        </button>
                    ))}
                    {more && (
                        <button className="plain more" onClick={more}>
                            {t("Load more")}
                        </button>
                    )}
                </div>
                {left && (
                    <button
                        className="edge plain prev"
                        onClick={() => move(-1)}
                        aria-label={t("Previous")}
                    >
                        <Icon name="chevron" />
                    </button>
                )}
                {right && (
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
