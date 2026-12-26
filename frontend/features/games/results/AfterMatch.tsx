import { useLayoutEffect, useRef } from "react";
import styled from "styled-components";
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
    > button {
        flex: 1 1 auto;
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
