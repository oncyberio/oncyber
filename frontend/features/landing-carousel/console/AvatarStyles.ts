import styled, { keyframes } from "styled-components";
import {
    baseTokens as base,
    landingTokens,
    lobbyTokens as lobby,
    actionTokens as action,
} from "@styles/tokens";
import { consoleStage as stage } from "@styles/tokens/consoleStage";
import { portraitStage } from "./display";
import { avatarTurnCurve } from "./AvatarLooks";
import { orbitMs } from "./useJump";

const compactHeight =
    "(max-height:660px) and (min-width:791px), (max-height:510px) and (min-width:540px)";
const smallPhone =
    "(max-height:740px) and (max-width:790px) and (min-height:511px)";

export const Stage = styled.div`
    position: absolute;
    inset: 0;
    z-index: 2;
    pointer-events: none;
    --feet: 80%;
    --body: min(73dvh, 48vw);
    --center: 83.75%;
    --avatar-travel: ${stage.screenFade}ms ${base.motion.ease};

    &[data-brief-stage] {
        &::before {
            background: ${base.color.black};
            opacity: var(--shade, 0);
            transition: none;
        }
        .camera {
            position: absolute;
            inset: 0;
            transform-origin: var(--brief-inset) 50%;
        }
        [data-console-figure],
        .closeup {
            transform-origin: 50% 95.55%;
        }
        [data-console-figure]::before {
            content: "";
            position: absolute;
            opacity: var(--shade, 0);
            inset: -12% -70%;
            background: radial-gradient(
                ellipse,
                ${stage.pool},
                transparent 68%
            );
        }
        [data-console-figure]:has([data-profile-preview]) {
            z-index: 2;
        }
        .brief-glass {
            position: absolute;
            top: var(--head);
            bottom: calc(var(--foot) + var(--bottom));
            left: var(--brief-inset);
            width: calc(var(--brief-glass) / 0.9);
            opacity: 0;
            isolation: isolate;
            overflow: hidden;
            border-radius: ${base.radius.panel}px;
            background: radial-gradient(
                    ellipse 64% 43% at 50% 87%,
                    ${stage.pool},
                    transparent
                ),
                radial-gradient(
                    ellipse at 50% 5%,
                    ${stage.pool},
                    transparent 70%
                ),
                ${stage.dark};
            box-shadow: 0 0 12dvh ${stage.pool};
        }
        .brief-glass::before,
        .brief-glass::after {
            content: "";
            position: absolute;
            inset: 0;
        }
        .brief-glass::before {
            top: 63%;
            background: ${stage.floor};
            mask-image: linear-gradient(transparent, ${base.color.line.hover});
            transform: perspective(30dvh) rotateX(48deg) scale(1.6);
        }
        .brief-glass::after {
            z-index: 3;
            border-radius: inherit;
            box-shadow: ${landingTokens.console.tileEdge},
                inset 0 0 60px ${base.color.line.subtle};
            background: linear-gradient(
                124deg,
                ${base.color.line.soft},
                transparent 30%,
                transparent 75%,
                ${base.color.line.faint}
            );
        }
        .closeup {
            --feet: 85%;
            --body: min(67%, calc(var(--brief-glass) * 0.84));
            --center: 50%;
        }
        .closeup > :is(canvas, img) {
            -webkit-box-reflect: none;
        }
        @media ${portraitStage} {
            .camera {
                transform-origin: 50% var(--head);
            }
            .brief-glass {
                left: 50%;
                top: calc(var(--head) + 5px);
                margin-left: calc((100vw - 2 * var(--pad)) / -1.8);
                width: calc((100vw - 2 * var(--pad)) / 0.9);
                height: calc(var(--brief-top) / 0.9);
                bottom: auto;
                border-radius: ${base.radius.card}px;
            }
        }
    }

    &[data-editing="true"] {
        z-index: 6;
        pointer-events: auto;
        --feet: 85%;
        --body: min(87dvh, 62vw);
        --center: 71.5%;
    }
    &::before {
        content: "";
        position: absolute;
        inset: 0;
        opacity: 0;
        transition: opacity ${base.motion.enter}ms ${base.motion.ease};
    }
    &[data-editing="true"]::before {
        opacity: 1;
        background: color-mix(in srgb, ${stage.dark} 45%, transparent);
        backdrop-filter: blur(${base.radius.panel}px) saturate(0.8);
    }
    @media ${compactHeight} {
        --body: 70dvh;
        --feet: 78%;
    }
    @media (min-width: 791px) and (min-aspect-ratio: 9/10) and (max-aspect-ratio: 7/5) {
        --body: min(70dvh, 53vw);
        --center: 84.4%;
        --feet: 77%;
        &[data-editing="true"] {
            --body: 78dvh;
            --feet: 84%;
        }
    }
    @media ${portraitStage} {
        --body: min(41dvh, 70vw);
        --feet: 54%;
        --center: 77%;
        &[data-editing="true"] {
            --body: min(46dvh, 87vw);
            --center: 50%;
            --feet: 44%;
        }
    }
    @media (min-width: 791px) and (max-aspect-ratio: 9/10) {
        --body: 36dvh;
        --feet: 48.5%;
    }
    @media (max-width: 790px) and (min-height: 741px) and (max-height: 835px) {
        --body: min(36dvh, 70vw);
        --feet: 52.5%;
    }
    @media ${smallPhone} {
        --body: 33dvh;
        --feet: 53%;
        &[data-editing="true"] {
            --body: 42dvh;
            --feet: 43%;
        }
    }
    [data-companions] &:where([data-editing="false"]):not([data-turning]) {
        --center: 88%;
        --body: min(69dvh, 40vw);
        --feet: 79%;
        @media ${compactHeight} {
            --body: min(65dvh, 38vw);
            --feet: 77%;
        }
        @media ${portraitStage} {
            --center: 78%;
            --body: min(33dvh, 69vw);
            --feet: 53%;
            &[data-party-count="1"] {
                --center: 68%;
            }
            @media (max-height: 740px) {
                --body: min(31dvh, 64vw);
            }
            @media (min-width: 791px) {
                --feet: 48%;
            }
        }
    }
    &[data-turning="true"] {
        --feet: 82%;
        --center: 50%;
        --body: 72dvh;
        --avatar-travel: ${orbitMs}ms cubic-bezier(${avatarTurnCurve.join(",")});
        @media ${portraitStage} {
            --body: 66dvh;
        }
    }
    @media (prefers-reduced-motion: reduce) {
        &,
        &::before,
        & *,
        & *::before {
            transition: none !important;
        }
    }
`;

export const Figure = styled.div`
    position: absolute;
    top: var(--feet);
    left: var(--center);
    height: var(--body);
    aspect-ratio: 0.58;
    translate: -50% -95.55%;
    pointer-events: none;
    transition: top var(--avatar-travel), left var(--avatar-travel),
        height var(--avatar-travel);
    > canvas,
    > img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        -webkit-box-reflect: below -9% linear-gradient(transparent 82%, ${lobby
                        .control.dockPressedBorder}
                    97%);
    }
    > img[data-profile-preview] {
        width: 80%;
        height: auto;
        aspect-ratio: 1;
        object-fit: cover;
        border-radius: 50%;
        margin: auto;
        -webkit-box-reflect: none;
    }
    @media (prefers-reduced-motion: no-preference) {
        .shadow {
            transition: opacity var(--avatar-travel);
        }
        [data-game-pose] & .shadow {
            opacity: 0.46;
        }
    }
    .shadow {
        position: absolute;
        top: 95.2%;
        left: 50%;
        width: 108%;
        height: 9%;
        translate: -50% -50%;
        background: radial-gradient(
            ellipse,
            ${base.color.black},
            color-mix(in srgb, ${stage.dark} 42%, transparent) 30%,
            transparent 68%
        );
        &::before,
        &::after {
            content: "";
            position: absolute;
            top: 42%;
            left: 20%;
            width: 38%;
            height: 31%;
            background: radial-gradient(
                ellipse,
                ${base.color.black} 16%,
                transparent 68%
            );
            filter: blur(2px);
        }
        &::after {
            left: 42%;
            top: 46%;
        }
    }
`;

const arrive = keyframes`
    from { opacity: 0; transform: translateY(1.5%) }
`;

// A single transparent canvas overlays the same slots as the static art.
// Match the main figure's foot contact, floor shadow and reflection.
export const Lineup = styled.div`
    --span: calc(81vw - var(--party-start));
    --size: min(59dvh, calc(2.65 * var(--span) / var(--columns)));
    position: absolute;
    left: var(--party-start);
    top: calc(var(--feet) - 4dvh);
    width: var(--span);
    height: var(--size);
    display: flex;
    justify-content: center;
    translate: 0 -95.55%;
    pointer-events: none;
    transition: opacity var(--oc-standard) var(--oc-ease);
    [data-editing="true"] &,
    [data-turning] & {
        opacity: 0;
    }
    @media (prefers-reduced-motion: no-preference) {
        animation: ${arrive} var(--oc-enter) var(--oc-ease) both;
    }
    > div {
        position: relative;
        width: calc(100% / var(--columns));
        height: 100%;
        display: flex;
        justify-content: center;
    }
    > canvas,
    img {
        position: absolute;
        top: 0;
        height: 100%;
        -webkit-box-reflect: below -9% linear-gradient(transparent 82%, ${lobby
                        .control.dockPressedBorder}
                    97%);
    }
    > canvas {
        left: 0;
        width: 100%;
    }
    img {
        width: auto;
        max-width: none;
        aspect-ratio: 0.58;
    }
    [data-party-live] img {
        visibility: hidden;
    }
    .shadow {
        position: absolute;
        top: 95.2%;
        width: 135%;
        height: 9%;
        translate: 0 -50%;
        background: radial-gradient(
            ellipse,
            ${base.color.black},
            transparent 69%
        );
    }
    bdi {
        position: absolute;
        z-index: 1;
        bottom: 94%;
        max-width: 96%;
        padding: 0.4em 0.78em;
        border-radius: ${action.radius.pill}px;
        background: color-mix(in srgb, ${base.color.frame} 74%, transparent);
        border: 1px solid ${base.color.line.hover};
        font-weight: ${base.font.weight.medium};
        font-size: clamp(12px, 1vw, 16px);
        letter-spacing: -0.015em;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    @media ${portraitStage} {
        --party-start: 3vw;
        --span: 61vw;
        --size: min(28dvh, 58vw, calc(2.65 * var(--span) / var(--columns)));
        top: calc(var(--feet) - 2dvh);
        [data-party-count="1"] & {
            --party-start: 16vw;
            --span: 38vw;
        }
        bdi {
            font-size: 12px;
            padding: 0.32em 0.64em;
        }
    }
    &[data-compact] bdi {
        font-size: 11px;
        padding: 0.3em 0.48em;
        @media (max-width: 900px) {
            &[data-short] {
                font-size: 0;
                padding: 3px 5px;
                &::before {
                    content: attr(data-short);
                    font-size: 11px;
                }
            }
        }
    }
    &[data-crowded] {
        @media (max-width: 520px) {
            bdi {
                display: none;
            }
        }
    }
`;

export const Trigger = styled.button`
    position: absolute;
    left: 24%;
    top: 5%;
    width: 53%;
    height: 91%;
    display: flex;
    justify-content: center;
    padding: 0;
    background: transparent;
    border: 0;
    border-radius: 50%;
    outline: none;
    pointer-events: auto;
    cursor: pointer;
    color: ${base.color.white};
    font: inherit;
    [data-jump] & {
        opacity: 0;
        pointer-events: none;
    }
    span {
        position: absolute;
        border: 1px solid ${base.color.line.hover};
        border-radius: ${action.radius.pill}px;
        background: color-mix(in srgb, ${base.color.frame} 67%, transparent);
        backdrop-filter: blur(${base.radius.panel}px);
        transition: transform ${base.motion.enter}ms ${base.motion.ease},
            opacity ${base.motion.enter}ms, background ${base.motion.standard}ms,
            color ${base.motion.standard}ms;
    }
    span:first-child {
        top: 12%;
        left: 95%;
        width: clamp(34px, min(2.8vw, 4.9dvh), 52px);
        aspect-ratio: 1;
        display: grid;
        place-items: center;
    }
    svg {
        width: 48%;
        height: 48%;
    }
    span:last-child {
        opacity: 0;
        bottom: -8.5%;
        padding: 0.56em 1em;
        font-size: 0.87em;
        white-space: nowrap;
        pointer-events: none;
        transform: translateY(-5px);
    }
    /* The button covers the whole character. Keep keyboard and gamepad
       focus on the pencil, overriding both page and console button rings. */
    &&[data-console-avatar]:focus {
        outline: none;
    }
    &:is(:hover, :focus-visible) span:first-child,
    [data-pad] &:focus span:first-child {
        background: ${base.color.white};
        color: ${action.white.ink};
        transform: scale(1.11);
    }
    &:focus-visible span:first-child,
    [data-pad] &:focus span:first-child {
        outline: ${base.focus.width}px solid ${base.color.white};
        outline-offset: ${base.focus.offsetLoose}px;
    }
    &:is(:hover, :focus-visible) span:last-child,
    [data-pad] &:focus span:last-child {
        opacity: 1;
        transform: none;
    }
    @media ${compactHeight} {
        span:first-child {
            width: 29px;
        }
        span:last-child {
            bottom: -14%;
            font-size: ${base.font.size.sm}px;
        }
    }
    @media ${portraitStage} {
        span:first-child {
            width: 30px;
            left: 99%;
        }
        span:last-child {
            display: none;
        }
    }
    @media ${smallPhone} {
        span:first-child {
            width: 25px;
        }
    }
`;

export const Editor = styled.section`
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    touch-action: none;
    color: ${base.color.white};
    line-height: 1.28;
    .outfit-panel {
        margin-left: 12%;
        width: min(30vw, 54dvh, 610px);
        display: flex;
        flex-direction: column;
        gap: clamp(14px, 2dvh, 25px);
        touch-action: manipulation;
    }
    h2,
    h3 {
        margin: 0;
        font-weight: ${base.font.weight.medium};
    }
    h2 {
        font-size: clamp(38px, min(5.2vw, 8.7dvh), 112px);
        line-height: 1.03;
        letter-spacing: -0.048em;
        margin-bottom: 2.3dvh;
    }
    h3 {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 1.21em;
        letter-spacing: -0.025em;
        line-height: 1.03;
    }
    h3 span {
        font-size: 0.87em;
        font-weight: ${base.font.weight.regular};
        opacity: 0.74;
    }
    .characters {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: clamp(13px, 1vw, 22px);
        margin-bottom: 1.8dvh;
    }
    button[aria-pressed] {
        position: relative;
        display: grid;
        place-items: center;
        aspect-ratio: 1;
        margin: 0;
        padding: 0;
        border: 0;
        border-radius: 18%;
        cursor: pointer;
        color: inherit;
        outline: none;
        background: transparent;
        box-shadow: 0 0 0 1px ${lobby.control.dockPressedBorder};
        transition: transform ${base.motion.standard}ms ${base.motion.ease};
        &::before {
            content: "";
            position: absolute;
            inset: -5px;
            border: ${base.focus.width}px solid transparent;
            border-radius: 23%;
            transition: border-color ${base.motion.fast}ms;
        }
        &[aria-pressed="true"]::before {
            border-color: ${base.color.white};
        }
        &:hover {
            transform: scale(1.04);
        }
        &:focus-visible,
        [data-pad] &:focus {
            outline: none;
            box-shadow: 0 0 25px ${base.color.line.selected};
        }
        &:focus-visible::before,
        [data-pad] &:focus::before {
            border-color: ${base.color.line.selected};
        }
        img {
            display: block;
            width: 100%;
            border-radius: inherit;
            aspect-ratio: 1;
        }
    }
    .shirts {
        margin-top: 0.25dvh;
        display: flex;
        justify-content: space-between;
        button {
            width: 10.4%;
            border-radius: 50%;
            box-shadow: inset 0 0 0 1px ${base.color.line.hover};
        }
        button::before {
            border-radius: 50%;
        }
        svg {
            width: 51%;
            height: 51%;
        }
    }
    .outfit-actions {
        display: flex;
        gap: ${action.size.paddingX}px;
        margin-top: 3.1dvh;
        button {
            width: 50%;
            min-height: clamp(46px, 6dvh, 70px);
            font-size: 1em;
        }
    }
    .turntable {
        position: absolute;
        left: var(--center);
        top: 48%;
        translate: -50% -50%;
        display: flex;
        align-items: center;
        width: min(41vw, 75dvh);
        height: 76%;
        --turn-size: clamp(40px, 3.6vw, 64px);
        button {
            width: var(--turn-size);
            height: var(--turn-size);
            flex: none;
            padding: 0;
        }
        svg {
            transform: rotate(90deg);
            width: 44%;
            height: 44%;
        }
        button:last-child svg {
            transform: rotate(-90deg);
        }
        span {
            flex: auto;
            align-self: stretch;
            touch-action: none;
            cursor: grab;
        }
        span:active {
            cursor: grabbing;
        }
    }
    .turntable button,
    .outfit-actions button:last-child {
        background: color-mix(in srgb, ${base.color.frame} 23%, transparent);
        border-color: ${lobby.nameTag.rim};
        &:hover {
            background: ${base.color.line.default};
        }
    }
    button[data-row="turn"]:focus-visible,
    button[data-row="actions"]:focus-visible {
        outline-color: ${base.color.white};
    }
    @media (max-width: 1120px) {
        .outfit-panel {
            width: min(36vw, 54dvh);
            margin-left: 9%;
        }
    }
    @media ${compactHeight} {
        .outfit-panel {
            gap: 1.6dvh;
            width: min(40vw, 54dvh);
        }
        h2 {
            font-size: 8.7dvh;
            margin: 0;
        }
        h3 {
            font-size: 15px;
        }
        .characters {
            gap: 10px;
        }
        .outfit-actions {
            margin-top: 1.5dvh;
        }
        .outfit-actions button {
            min-height: 34px;
            padding-block: 0;
        }
    }
    @media ${portraitStage} {
        align-items: flex-end;
        .outfit-panel {
            margin: 0 auto max(3.2dvh, env(safe-area-inset-bottom));
            width: min(85vw, 46dvh);
            gap: 1.5dvh;
        }
        h2 {
            position: absolute;
            top: max(3.6dvh, env(safe-area-inset-top));
            left: 6vw;
            font-size: clamp(27px, 4.3dvh, 54px);
        }
        h3 {
            font-size: clamp(14px, 2.05dvh, 18px);
        }
        .characters {
            gap: 1.5dvh;
            margin-bottom: 0.8dvh;
        }
        .shirts {
            margin-top: 0.2dvh;
        }
        .shirts button {
            width: 10.8%;
        }
        .outfit-actions {
            margin-top: 1.5dvh;
            gap: ${base.radius.control}px;
        }
        .outfit-actions button {
            min-height: clamp(35px, 5.5dvh, 64px);
            padding-block: 0;
        }
        .turntable {
            width: min(83vw, 52dvh);
            top: 26%;
            height: 39%;
            --turn-size: 40px;
        }
    }
    @media ${smallPhone} {
        .outfit-panel {
            gap: 1dvh;
            width: min(85vw, 41dvh);
        }
        h2 {
            font-size: 3.7dvh;
            top: max(3dvh, env(safe-area-inset-top));
        }
        button[aria-pressed]::before {
            inset: -4px;
        }
        .turntable {
            top: 25%;
        }
    }
`;
