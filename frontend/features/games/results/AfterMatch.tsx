import { useLayoutEffect, useRef, useState } from "react";
import styled from "styled-components";
import Shortcut from "@features/controller/Shortcut";
import { consoleThumbnail } from "@features/landing-carousel/coverSources";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import { gameChrome } from "../interface/gameChrome";
import { GameControl, moveMenuFocus } from "../interface/gameControls";

interface Action {
    onPress(): void;
    disabled?: boolean;
}

interface Suggestion {
    id: string;
    title: string;
    covers: string[];
    label: string;
    onPress(): void;
}

function GameTile({ game }: { game: Suggestion }) {
    const [index, setIndex] = useState(0);
    const cover = game.covers[index];
    return (
        <Tile
            onClick={game.onPress}
            aria-label={`${game.title}, ${game.label}`}
            title={`${game.title} · ${game.label}`}
        >
            {cover && (
                <img
                    src={cover}
                    {...consoleThumbnail(cover)}
                    sizes="180px"
                    alt=""
                    onError={() => setIndex(index + 1)}
                />
            )}
            <Caption>
                <span>{game.title}</span>
                <svg
                    viewBox="0 0 12 12"
                    width="12"
                    height="12"
                    fill="currentColor"
                    aria-hidden="true"
                >
                    <path d="M2 1.6a1 1 0 0 1 1.5-.86l7.2 4.4a1 1 0 0 1 0 1.72l-7.2 4.4A1 1 0 0 1 2 10.4z" />
                </svg>
            </Caption>
        </Tile>
    );
}

/**
 * What to do after a match, inside the page's result card: play them
 * again, stay with them, or go on to another game. Never takes the focus
 * by itself; a controller's d-pad down and Tab lead here
 * (docs/games/results.md).
 */
export default function AfterMatch({
    note,
    offers,
    joining,
    rematch,
    stay,
    games,
    partySize,
    onLost,
    byPad,
}: {
    /** What is being waited for, or what went wrong. */
    note: string;
    offers: { id: string; text: string; join(): void }[];
    joining: boolean;
    rematch: (Action & { pressed: boolean }) | null;
    stay: (Action & { label?: string }) | null;
    games: Suggestion[];
    partySize: number;
    /** The focus was here, and what held it is gone. */
    onLost(): void;
    /** A controller's d-pad down leads here from this game. */
    byPad?: boolean;
}) {
    const row = useRef<HTMLDivElement>(null);
    // A button can go while it holds the focus (the rematch starts). The
    // browser then leaves the focus nowhere, and the keyboard with it: the
    // game gets both back.
    const focused = useRef(false);
    const lost = useRef(onLost);
    lost.current = onLost;
    useLayoutEffect(() => {
        const active = document.activeElement;
        if (focused.current && (!active || active === document.body)) {
            focused.current = false;
            lost.current();
        }
    });
    useLayoutEffect(() => {
        const element = row.current;
        return () => {
            const active = document.activeElement as HTMLElement | null;
            if (!element?.contains(active)) return;
            active.blur();
            lost.current();
        };
    }, []);
    // With nothing to press here, d-pad down leads to the dock.
    const pressable =
        (offers.length > 0 && !joining) ||
        games.length > 0 ||
        [rematch, stay].some((action) => action && !action.disabled);
    const way = byPad && pressable && (
        <Way>
            <Shortcut pad="dpad-down" />
            <Shortcut pad="menu-select" />
        </Way>
    );
    return (
        // `experience-dock` is how the page's controller code knows a row
        // of the page's own buttons (features/controller/pagePad.ts).
        <Row
            ref={row}
            className="experience-dock"
            data-page-actions=""
            role="group"
            aria-label="After the match"
            onFocus={() => {
                focused.current = true;
            }}
            onBlur={() => {
                focused.current = false;
            }}
            onKeyDown={(event) => {
                const { key } = event;
                moveMenuFocus({
                    key:
                        key === "ArrowRight"
                            ? "ArrowDown"
                            : key === "ArrowLeft"
                            ? "ArrowUp"
                            : key,
                    currentTarget: event.currentTarget,
                    preventDefault: () => event.preventDefault(),
                });
            }}
        >
            {offers.map((offer) => (
                <Offer key={offer.id}>
                    <span role="status">{offer.text}</span>
                    <GameControl disabled={joining} onClick={offer.join}>
                        {joining ? "Joining…" : "Join"}
                    </GameControl>
                </Offer>
            ))}
            {note && (
                <Note role="status" data-note="">
                    {note}
                </Note>
            )}
            {(rematch || stay || !games.length) && way}
            {rematch && (
                <GameControl
                    aria-pressed={rematch.pressed}
                    disabled={rematch.disabled}
                    onClick={rematch.onPress}
                >
                    Rematch
                </GameControl>
            )}
            {stay && (
                <GameControl disabled={stay.disabled} onClick={stay.onPress}>
                    {stay.label ?? "Stay together"}
                </GameControl>
            )}
            {!!games.length && (
                <Games $count={games.length}>
                    <Heading>
                        {!rematch && !stay && way}
                        {partySize > 1 ? "For your party" : "More to play"}
                        {partySize > 1 && <small>{partySize} players</small>}
                    </Heading>
                    {games.map((game) => (
                        <GameTile key={game.id} game={game} />
                    ))}
                </Games>
            )}
        </Row>
    );
}

const Row = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
    align-items: center;
    > button {
        flex: 1 1 auto;
    }
`;

/* On a controller, the button that leads down here from the game. Here, the
   one that presses: both in one place, so nothing moves. */
const Way = styled.span`
    display: inline-flex;
    color: ${lobby.color.meta};
    &:empty,
    ${Row}:not(:focus-within) & > :last-child,
    ${Row}:focus-within & > :first-child {
        display: none;
    }
`;

const Offer = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
`;

const Note = styled.div`
    width: 100%;
    color: ${lobby.color.meta};
`;

const Games = styled.div<{ $count: number }>`
    width: 100%;
    display: grid;
    grid-template-columns: repeat(${({ $count }) => $count}, minmax(0, 1fr));
    gap: ${lobby.panel.gap}px;
    border-top: 1px solid ${gameChrome.color.line};
    padding-top: 10px;
`;

const Heading = styled.div`
    grid-area: 1 / 1 / 2 / -1;
    display: flex;
    gap: ${lobby.panel.gap}px;
    align-items: center;
    > small {
        margin-left: auto;
        font: ${gameChrome.font.note};
        color: ${lobby.color.secondary};
    }
`;

const Tile = styled(GameControl)`
    && {
        grid-row: 2;
        position: relative;
        width: 100%;
        min-width: 0;
        height: 94px;
        padding: 0;
        overflow: hidden;
        border-radius: ${lobby.panel.cardRadius}px;
        background: ${gameChrome.color.frame};
        @media (max-height: 500px) {
            height: 68px;
        }
    }
    img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        transition: transform ${gameChrome.motion.fade};
    }
    &:hover,
    &:focus-visible {
        border-color: ${lobby.panel.cardHover};
        img {
            transform: scale(1.045);
        }
    }
    @media (prefers-reduced-motion: reduce) {
        img {
            transition: none;
        }
    }
`;

const Caption = styled.span`
    position: absolute;
    inset: auto 0 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: ${lobby.panel.gap}px;
    padding: 24px 10px 8px;
    background: linear-gradient(transparent, ${base.color.frame});
    color: ${base.color.white};
    text-shadow: ${lobby.chat.textShadow};
    font: ${gameChrome.font.title};
    > span {
        overflow: hidden;
        text-overflow: ellipsis;
    }
    > svg {
        flex: none;
    }
    @media (max-height: 500px) {
        font: ${gameChrome.font.text};
        padding-inline: 8px;
    }
`;
