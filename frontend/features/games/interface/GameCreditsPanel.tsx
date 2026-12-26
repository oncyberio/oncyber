import { useEffect, useRef, useState } from "react";
import {
    groupGameCredits,
    loadGameCredits,
    type GameCredits as Credits,
} from "./gameCredits";
import styled from "styled-components";
import { baseTokens as base } from "@styles/tokens";
import { useDockPlacement } from "@features/content-host/useDockPlacement";
import Icon from "@features/landing-carousel/components/Icon";
import {
    dockSurface,
    dockMetrics,
    dockPlacement,
    dockHeading,
    dockFocus,
} from "@features/content-host/dockPanelStyles";
import { GameDialog, GameLink, GameScrim } from "./gameControls";

const Shade = styled(GameScrim)`
    background: transparent;
    align-items: end;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    ${dockPlacement}
    padding-bottom: var(--more-bottom);
`;
const CreditsCard = styled(GameDialog)`
    ${dockSurface}
    display:flex;
    flex-direction: column;
    width: min(${dockMetrics.panelWidth}px, 100%);
    max-height: min(480px, 100%);
    padding: 0;
    overflow: hidden;
    header {
        ${dockHeading}
    }
    h2 {
        overflow-wrap: anywhere;
    }
    .sources {
        padding: 4px 14px 14px;
        overflow: auto;
        overscroll-behavior: contain;
        font-size: ${base.font.size.body}px;
        line-height: 1.45;
        overflow-wrap: anywhere;
    }
    h3 {
        margin: 6px 0;
        font-weight: ${base.font.weight.medium};
        font-size: ${base.font.size.body}px;
        color: ${base.color.secondary};
    }
    ul {
        list-style: none;
        padding: 0;
        margin: 0;
    }
    li {
        padding: 7px 0;
    }
    li + li {
        border-top: 1px solid ${base.color.line.soft};
    }
    li div + div {
        font-size: ${base.font.size.md}px;
        color: ${base.color.secondary};
    }
    a {
        ${dockFocus}
    }
`;

/** The page owns both the Credits row in More and its published sources. */
export function useGameCredits({
    game,
    title,
    base,
    onClose,
}: {
    game?: string;
    title: string;
    /** The folder the game's frame loads from; the committed build's when not given. */
    base?: string;
    /** Called when the panel closes, e.g. to give the game its focus back. */
    onClose?: () => void;
}) {
    const [credits, setCredits] = useState<Credits | null>(null);
    const [open, setOpen] = useState(false);
    const closeButton = useRef<HTMLButtonElement>(null);
    const shade = useRef<HTMLDivElement>(null);
    useDockPlacement(shade, open);
    const returnToMenu = useRef<() => void>();

    useEffect(() => {
        setOpen(false);
        setCredits(null);
        if (!game) return;
        const controller = new AbortController();
        void loadGameCredits(game, controller.signal, undefined, base).then(
            (loaded) => {
                if (!controller.signal.aborted) setCredits(loaded);
            }
        );
        return () => controller.abort();
    }, [game, base]);

    const close = () => {
        setOpen(false);
        onClose?.();
    };

    const back = () => {
        if (!returnToMenu.current) return close();
        setOpen(false);
        returnToMenu.current();
    };
    useEffect(() => {
        if (!open) return;
        closeButton.current?.focus();
        // Close this panel before another surface consumes Escape.
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            back();
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const show = credits?.credits.length
        ? (onBack?: () => void) => {
              returnToMenu.current = onBack;
              setOpen(true);
          }
        : undefined;
    if (!open || !credits) return { show, panel: null };
    const groups = groupGameCredits(credits.credits);

    return {
        show,
        panel: (
            <Shade
                ref={shade}
                // Covers the frame, so it reserves no band.
                data-game-overlay="credits-panel"
                onClick={close}
            >
                <CreditsCard
                    role="dialog"
                    aria-modal="true"
                    aria-label={`Credits for ${title}`}
                    onClick={(event) => event.stopPropagation()}
                    onKeyDown={(event) => {
                        if (event.key !== "Tab") return;
                        const controls =
                            event.currentTarget.querySelectorAll<HTMLElement>(
                                "button, a[href]"
                            );
                        const first = controls[0];
                        const last = controls[controls.length - 1];
                        if (event.target === (event.shiftKey ? first : last)) {
                            event.preventDefault();
                            (event.shiftKey ? last : first).focus();
                        }
                    }}
                >
                    <header>
                        {returnToMenu.current && (
                            <button
                                type="button"
                                aria-label="Back to More"
                                onClick={back}
                            >
                                <Icon name="back" size={18} />
                            </button>
                        )}
                        <h2>Credits</h2>
                        <button
                            type="button"
                            aria-label="Close credits"
                            ref={closeButton}
                            onClick={close}
                        >
                            <Icon name="close" size={18} />
                        </button>
                    </header>
                    <div className="sources">
                        {groups.map((group) => (
                            <div key={group.kind}>
                                <h3>{group.label}</h3>
                                <ul>
                                    {group.credits.map((credit) => (
                                        <li
                                            key={`${credit.title}:${credit.author}`}
                                        >
                                            <div>
                                                {credit.source ? (
                                                    <GameLink
                                                        href={credit.source}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                    >
                                                        {credit.title}
                                                    </GameLink>
                                                ) : (
                                                    <strong>
                                                        {credit.title}
                                                    </strong>
                                                )}
                                                {credit.author &&
                                                    ` by ${credit.author}`}
                                            </div>
                                            <div>
                                                {credit.licenseHref ? (
                                                    <GameLink
                                                        href={
                                                            credit.licenseHref
                                                        }
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                    >
                                                        {credit.licenseName}
                                                    </GameLink>
                                                ) : (
                                                    credit.licenseName
                                                )}
                                                {!credit.confirmed &&
                                                    " (used under its own terms)"}
                                            </div>
                                            {credit.note && (
                                                <div>{credit.note}</div>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </div>
                </CreditsCard>
            </Shade>
        ),
    };
}
