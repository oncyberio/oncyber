import { useLayoutEffect, useRef } from "react";
import styled from "styled-components";
import Shortcut from "@features/controller/Shortcut";
import { lobbyTokens as lobby } from "@styles/tokens";
import { GameControl, moveMenuFocus } from "../interface/gameControls";

interface Action {
    onPress(): void;
    disabled?: boolean;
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
    next,
    onLost,
    byPad,
}: {
    /** What is being waited for, or what went wrong. */
    note: string;
    offers: { id: string; text: string; join(): void }[];
    joining: boolean;
    rematch: (Action & { pressed: boolean }) | null;
    stay: (Action & { label?: string }) | null;
    next: (Action & { title: string }) | null;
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
        [rematch, stay, next].some((action) => action && !action.disabled);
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
            {byPad && pressable && (
                <Way>
                    <Shortcut pad="dpad-down" />
                    <Shortcut pad="menu-select" />
                </Way>
            )}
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
            {next && (
                <GameControl
                    disabled={next.disabled}
                    onClick={next.onPress}
                    title={next.title}
                    aria-label={`Next game, ${next.title}`}
                >
                    Next game
                </GameControl>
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
