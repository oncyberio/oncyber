import React, { useEffect, useMemo, useState } from "react";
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
import { loadPlaces, pickPlaces } from "./places";
import { plainClick } from "./startActions";

/** Every address a picture has, one after the other until one loads. */
function Cover({ card }: { card: LandingCard }) {
    const sources = useMemo(() => coverSources(card), [card]);
    const [at, setAt] = useState(0);
    return (
        <img
            key={sources[at]}
            src={sources[at]}
            alt=""
            draggable={false}
            decoding="async"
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
    onEmpty,
}: {
    here: MenuPlace | null;
    line: PartyLine | null;
    /** Leaves the menu for this address. */
    travel(href: string): void;
    /** There is nothing to show: the room for it can go. */
    onEmpty(): void;
}) {
    const { t } = useCyberTranslation();
    const activity = useGameActivity();
    const [all, setAll] = useState<LandingCard[]>([]);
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
    const cards = useMemo(
        () =>
            pickPlaces(all, {
                path: window.location.pathname,
                id: here?.id,
                partyGame: play && gameIdOf(play.destination),
                partySize: line?.view?.members.length ?? 1,
                activity,
            }),
        [all]
    );
    useEffect(() => {
        if (all.length && !cards.length) onEmpty();
    }, [all, cards]);

    const go = (card: LandingCard, { kind, destination, href }: HomeAction) => {
        // The leader takes everyone along. Their own page goes with them.
        if (kind === "bring" && destination)
            return void line.play(destination).catch(() => travel(href));
        travel(href);
    };
    return (
        <div className="tiles" role="list" aria-label={t("Where to go next")}>
            {cards.map((card) => {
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
                            <Cover card={card} />
                        </a>
                    </span>
                );
            })}
        </div>
    );
}
