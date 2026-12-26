import styled from "styled-components";
import { baseTokens, gameTokens } from "@styles/tokens";
import type { SoundHintState } from "./soundHint";

/** The host places this in the sound button's normal tooltip slot. */
export default function SoundTooltip({ state }: { state: SoundHintState }) {
    if (!state) return null;
    return (
        <Prompt
            className="experience-tooltip"
            role="status"
            aria-atomic="true"
            data-sound-hint={state.kind}
            data-game-overlay="sound-hint"
            data-game-overlay-edge="bottom"
        >
            <kbd aria-hidden={state.kind === "state"}>M</kbd>{" "}
            <span>
                {state.kind === "hint"
                    ? "Mute Sound"
                    : state.muted
                    ? "Sound off"
                    : "Sound on"}
            </span>
        </Prompt>
    );
}

const { prompt, font, color } = gameTokens;

const Prompt = styled.span`
    display: inline-flex;
    gap: 6px;
    align-items: center;
    width: max-content;
    white-space: nowrap;
    pointer-events: none;
    user-select: none;
    color: ${color.ink};
    font: ${prompt.titleWeight} ${baseTokens.font.size.sm}px / 1.2 ${font.sans};
    text-shadow: ${prompt.textShadow};

    &::before {
        content: "";
        position: absolute;
        z-index: -1;
        inset: -10px -18px;
        background: ${prompt.halo};
    }

    kbd {
        display: grid;
        place-items: center;
        width: 20px;
        height: 20px;
        border-radius: 50%;
        background: ${prompt.keyFill};
        box-shadow: inset 0 0 0 1.25px ${prompt.keyRing}, ${prompt.keyShadow};
        font: inherit;
        font-size: ${font.size.key}px;
        line-height: 1;
        text-shadow: none;
    }
`;
