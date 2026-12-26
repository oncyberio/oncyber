import styled from "styled-components";
import { baseTokens as base } from "@styles/tokens";
import {
    activityText,
    capacityText,
    type GameActivity as Activity,
} from "./gameActivity";
import type { GamePlay } from "./gamePlay";

/**
 * One quiet line about a game: who is there now, and, apart from it, what
 * the game holds. The live part has the dot and the brighter ink, the
 * capacity has neither, so "3 seats open" is never read as "Up to 8
 * players". Nothing at all when nobody is there and no `play` is given.
 */
export default function GameActivity({
    activity,
    play,
    className,
}: {
    /** From useGameActivity, by game id; null or undefined while unknown. */
    activity?: Activity | null;
    /** Give it to show the capacity too. */
    play?: GamePlay | null;
    className?: string;
}) {
    const live = activityText(activity);
    const capacity = capacityText(play);
    if (!live && !capacity) return null;
    return (
        <Line className={className} data-game-activity={live ? "live" : "idle"}>
            {live && <span data-live="">{live}</span>}
            {capacity && <span>{capacity}</span>}
        </Line>
    );
}

const Line = styled.span`
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 12px;
    color: ${base.color.muted};
    font: ${base.font.weight.medium} ${base.font.size.sm}px / 1.4
        ${base.font.sans};
    font-variant-numeric: tabular-nums;
    [data-live] {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        color: ${base.color.ink};
    }
    [data-live]::before {
        content: "";
        flex: none;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: ${base.color.selectionStart};
    }
    @media (forced-colors: active) {
        [data-live]::before {
            background: Highlight;
        }
    }
`;
