import { useSyncExternalStore } from "react";
import styled from "styled-components";
import { gameTokens } from "@styles/tokens";
import { aboveDockBottom } from "@features/content-host/experienceChrome";
import {
    soundHintState,
    soundStateWords,
    subscribeSoundHint,
} from "./soundHint";

/**
 * "Mute Sound [M]" over the world, in the look of the artwork prompt (a
 * key disc and a title on a soft halo, no panel), for a place whose dock
 * has no sound button (a gallery). Where the dock has one, the shell
 * shows these words as that button's own tooltip instead and never
 * mounts this (Rayan, 2026-12-19: not a separate thing).
 *
 * It sits centred right above the dock and never floats higher with
 * empty space under it; a pointer prompt showing at the same moment
 * stands on top of it (the shell lifts it by `SOUND_HINT_RISE`). Touch
 * screens have no M key: nothing shows.
 */
export default function SoundHint() {
    const state = useSyncExternalStore(
        subscribeSoundHint,
        soundHintState,
        () => null
    );
    if (!state) return null;
    const title = soundStateWords(state) ?? "Mute Sound";
    return (
        <Prompt
            role="status"
            data-sound-hint={state.kind}
            data-game-overlay="sound-hint"
            data-game-overlay-edge="bottom"
        >
            <span className="key" aria-hidden="true">
                M
            </span>
            <span className="title">{title}</span>
            {state.kind === "hint" && (
                <span className="sr">Press M to turn the sound off.</span>
            )}
        </Prompt>
    );
}

const P = gameTokens.prompt;
const PAD = 6;
/** The room the label takes above the dock, for what stands on top of it. */
export const SOUND_HINT_RISE = P.keySize + 2 * PAD + 8;

const Prompt = styled.div`
    position: fixed;
    z-index: 5;
    left: 50%;
    bottom: ${aboveDockBottom};
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: ${P.gap}px;
    padding: ${PAD}px 10px;
    color: ${gameTokens.color.ink};
    font-family: ${gameTokens.font.sans};
    text-shadow: ${P.textShadow};
    pointer-events: none;
    user-select: none;
    &::before {
        content: "";
        position: absolute;
        inset: -14px -24px;
        z-index: -1;
        background: ${P.halo};
    }
    .key {
        flex: 0 0 auto;
        display: grid;
        place-items: center;
        box-sizing: border-box;
        width: ${P.keySize}px;
        height: ${P.keySize}px;
        border-radius: 50%;
        background: ${P.keyFill};
        box-shadow: inset 0 0 0 1.5px ${P.keyRing}, ${P.keyShadow};
        font-size: ${gameTokens.font.size.line}px;
        font-weight: ${gameTokens.font.weight.key};
        line-height: 1;
        text-shadow: none;
    }
    .title {
        white-space: nowrap;
        font-size: ${P.titleSize}px;
        font-weight: ${P.titleWeight};
        letter-spacing: 0.01em;
        line-height: 1.2;
    }
    .sr {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0 0 0 0);
        white-space: nowrap;
    }
    @media (hover: none) and (pointer: coarse) {
        display: none;
    }
`;
