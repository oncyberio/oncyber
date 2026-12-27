import React from "react";
import styled from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import { PadGlyph, usePadInHand } from "@features/controller/PadGlyph";
import Icon from "@features/landing-carousel/components/Icon";
import { baseTokens as base, landingTokens as landing } from "@styles/tokens";
import { startScreen as start } from "@styles/tokens/startScreen";
import type { Pinning } from "./menuPlace";

/** R1 on a controller, in every panel: its other buttons have things to do. */
const PAD = "right-bumper";

/**
 * Keeps a part of the menu on the screen of this place while its visitor
 * plays, and takes it off again. A pin that holds something is filled in.
 */
export default function Pin({
    pin,
    of,
}: {
    pin: Pinning;
    /** Beside something without a title of its own: only the picture. */
    of?: string;
}) {
    const { t } = useCyberTranslation();
    const family = usePadInHand();
    const says = t(pin.on ? "Pinned" : "Pin");
    return (
        <Button
            type="button"
            data-pin=""
            data-small={of ? "" : undefined}
            data-menu-pad={of ? undefined : PAD}
            aria-pressed={pin.on}
            aria-label={of && `${of}: ${says}`}
            title={t(
                pin.on ? "Take it off the screen" : "Keep it on the screen"
            )}
            onClick={pin.turn}
        >
            {family && !of ? (
                <PadGlyph name={PAD} family={family} />
            ) : (
                <Icon name="pushpin" size={17} />
            )}
            {!of && <span>{says}</span>}
        </Button>
    );
}

const Button = styled.button`
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    flex: none;
    height: ${start.pin}px;
    margin: 0;
    padding: 0 14px 0 11px;
    border: 1px solid ${base.color.line.hover};
    border-radius: 99px;
    background: none;
    color: ${landing.console.detail};
    font: inherit;
    letter-spacing: inherit;
    text-shadow: none;
    cursor: pointer;
    outline: none;
    transition: background-color ${base.motion.fast}ms ease,
        color ${base.motion.fast}ms ease;
    .pad-glyph {
        display: inline-flex;
        font-size: 22px;
    }
    &[data-small] {
        width: ${start.pin}px;
        padding: 0;
        border-color: transparent;
        color: ${landing.console.secondary};
    }
    &[aria-pressed="true"] {
        color: ${base.color.white};
        &:not([data-small]) {
            border-color: ${base.color.line.selected};
        }
        svg path {
            fill: currentColor;
        }
    }
    &:focus:where(:not([data-touch] *)) {
        border-color: transparent;
        background: ${base.color.white};
        color: ${base.color.frame};
    }
    @media (pointer: coarse) {
        height: ${start.tool.size}px;
        &[data-small] {
            width: ${start.tool.size}px;
        }
    }
    @media (prefers-reduced-motion: reduce) {
        transition: none;
    }
`;
