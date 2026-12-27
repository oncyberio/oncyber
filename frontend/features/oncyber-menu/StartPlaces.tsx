import React, { useEffect, useMemo, useRef, useState } from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import { gameIdOf } from "@features/games/discovery/rankGames";
import { useGameActivity } from "@features/games/discovery/useGameActivity";
import {
    homeAction,
    type HomeAction,
} from "@features/landing-carousel/console/homeAction";
import {
    coverSources,
    retryOriginal,
} from "@features/landing-carousel/coverSources";
import type { LandingCard } from "@features/landing-carousel/types";
import type { PartyLine } from "@features/party/partyLine";
import type { MenuPlace } from "./menuPlace";
import { loadPlaces, pickPlaces, PLACES } from "./places";
import { plainClick } from "./startActions";

/** Every address a picture has, one after the other until one loads. */
function Cover({ card, lazy }: { card: LandingCard; lazy: boolean }) {
    const sources = useMemo(() => coverSources(card), [card]);
    const [at, setAt] = useState(0);
    return (
        <img
            key={sources[at]}
            src={sources[at]}
            alt=""
            draggable={false}
            decoding="async"
            loading={lazy ? "lazy" : undefined}
            onError={({ currentTarget }) => {
                if (!retryOriginal(currentTarget) && at + 1 < sources.length)
                    setAt(at + 1);
            }}
        />
    );
}

/** Focus stays on the thumbnail. The current world remains visible. */
export default function StartPlaces({
    here,
    line,
    travel,
    query,
    onEmpty,
}: {
    here: MenuPlace | null;
    line: PartyLine | null;
    /** Leaves the menu for this address. */
    travel(href: string): void;
    query: string;
    /** There is nothing to show: the room for it can go. */
    onEmpty(): void;
}) {
    const { t } = useCyberTranslation();
    const activity = useGameActivity();
    const strip = useRef<HTMLDivElement>(null);
    const [all, setAll] = useState<LandingCard[] | null>(null);
    useEffect(() => {
        let live = true;
        loadPlaces().then(
            (cards) => live && setAll(cards),
            () => live && onEmpty()
        );
        return () => void (live = false);
    }, []);
    const play = line?.view?.play;
    // Chosen once: the row doesn't change its order while it is looked at.
    const choices = useMemo(
        () => ({
            path: window.location.pathname,
            id: here?.id,
            partyGame: play && gameIdOf(play.destination),
            partySize: line?.view?.members.length ?? 1,
            activity,
        }),
        [all, here?.id]
    );
    const cards = useMemo(
        () => (all ? pickPlaces(all, { ...choices, query }) : []),
        [all, choices, query]
    );
    useEffect(() => {
        if (all && !query && !cards.length) onEmpty();
    }, [all, cards, query]);
    useEffect(() => {
        strip.current.scrollLeft = 0;
    }, [query]);

    const go = (card: LandingCard, { kind, destination, href }: HomeAction) => {
        // The leader takes everyone along. Their own page goes with them.
        if (kind === "bring" && destination)
            return void line.play(destination).catch(() => travel(href));
        travel(href);
    };
    return (
        <div
            ref={strip}
            className="tiles"
            role="list"
            aria-label={t("Where to go next")}
        >
            {all && query && !cards.length && (
                <span role="listitem">
                    <small role="status">{t("No results")}</small>
                </span>
            )}
            {cards.map((card, index) => {
                const to = homeAction(card, { party: line });
                return (
                    <span role="listitem" key={card.id}>
                        <a
                            href={to.href}
                            aria-label={card.title}
                            draggable={false}
                            onClick={(event) => {
                                if (!plainClick(event)) return;
                                event.preventDefault();
                                go(card, to);
                            }}
                        >
                            <Cover card={card} lazy={index >= PLACES} />
                        </a>
                    </span>
                );
            })}
        </div>
    );
}
