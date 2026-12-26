import { useEffect, useState } from "react";
import styled from "styled-components";
import { aboveDockBottom } from "@features/content-host/experienceChrome";
import { baseTokens as base } from "@styles/tokens";
import type { TableSearch } from "../room/tableWatch";
import { gameChrome } from "./gameChrome";
import { GameChip, GameGlass } from "./gameControls";

/** "Looking for players · 1 of 2", in the page's words. */
export function searchText(search: TableSearch, now: number): string {
    if (search.queued) return "In line for the next match";
    if (search.count < search.min || !search.startsAt)
        return `Looking for players · ${search.count} of ${search.min}`;
    const left = Math.max(0, Math.ceil((search.startsAt - now) / 1000));
    const players = `${search.count} ${
        search.count === 1 ? "player" : "players"
    }`;
    return left ? `Starting in ${left} · ${players}` : `Starting · ${players}`;
}

/**
 * The page's one line while a visitor waits for a match and goes on
 * playing: how the search stands, and the way out of it. Every key and
 * button is the game's meanwhile, so Cancel shows none: the same way out is
 * a row of the Oncyber menu (Start, or its key).
 */
export default function SearchPill({
    search,
    onCancel,
}: {
    search: TableSearch;
    onCancel(): void;
}) {
    const [now, setNow] = useState(() => Date.now());
    const { startsAt } = search;
    useEffect(() => {
        setNow(Date.now());
        if (!startsAt) return;
        const timer = setInterval(() => setNow(Date.now()), 250);
        return () => clearInterval(timer);
    }, [startsAt]);
    const text = searchText(search, now);
    return (
        <Pill
            data-game-search={search.queued ? "queued" : "gathering"}
            data-game-overlay="search"
            data-game-overlay-edge="bottom"
        >
            {/* The count is read out when it changes, never each second. */}
            <Line aria-hidden="true">{text}</Line>
            <Hidden role="status">
                {searchText(
                    startsAt ? { ...search, startsAt: now } : search,
                    now
                )}
            </Hidden>
            <GameChip aria-label="Stop looking for players" onClick={onCancel}>
                Cancel
            </GameChip>
        </Pill>
    );
}

const Pill = styled(GameGlass)`
    position: absolute;
    left: 50%;
    bottom: ${aboveDockBottom};
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 12px;
    max-width: calc(100vw - 32px);
    padding: 5px 5px 5px 16px;
    border-radius: ${gameChrome.radius.pill}px;
    white-space: nowrap;
    animation: search-in ${base.motion.enter}ms ${base.motion.ease};
    @keyframes search-in {
        from {
            opacity: 0;
            transform: translate(-50%, 6px);
        }
    }
    @media (prefers-reduced-motion: reduce) {
        animation: none;
    }
`;

const Line = styled.span`
    overflow: hidden;
    text-overflow: ellipsis;
    font-variant-numeric: tabular-nums;
`;

const Hidden = styled.span`
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
`;
