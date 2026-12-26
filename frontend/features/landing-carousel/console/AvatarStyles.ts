import styled, { css, keyframes } from "styled-components";
import {
    baseTokens as base,
    landingTokens,
    lobbyTokens as lobby,
    actionTokens as action,
} from "@styles/tokens";
import { consoleStage as stage } from "@styles/tokens/consoleStage";
import { promptGlass } from "@ui/components/PromptGlass";
import { portraitStage } from "./display";
import { avatarTurnCurve } from "./AvatarLooks";
import { orbitMs } from "./useJump";
import {
    compactHeight,
    feetAt,
    minRingHeight,
    poseStyles,
    ringTilt,
    smallPhone,
} from "./partyStage";

/** The bottom of a picture is this far below the feet in it. */
const onFeet = `-50% -${feetAt * 100}%`;
const travel = "var(--avatar-travel)";
const landing = landingTokens.console;

/** Over a head: a name, or a small sign of what the person is doing. */
const nameTag = css`
    position: absolute;
    left: 50%;
    translate: -50% 0;
    display: flex;
    align-items: center;
    gap: 0.35em;
    width: max-content;
    padding: 0.36em 0.72em;
    border-radius: ${action.radius.pill}px;
    background: color-mix(in srgb, ${base.color.frame} 74%, transparent);
    box-shadow: inset 0 0 0 1px ${base.color.line.default};
    color: ${base.color.white};
    font-size: clamp(12px, 0.95vw, 16px);
    font-weight: ${base.font.weight.medium};
    letter-spacing: normal;
    line-height: 1.2;
    white-space: nowrap;
    svg {
        flex: none;
        width: 1.15em;
        height: 1.15em;
        color: ${landing.active};
    }
`;

export const Stage = styled.div`
    position: absolute;
    inset: 0;
    z-index: 2;
    pointer-events: none;
    --avatar-travel: ${stage.screenFade}ms ${base.motion.ease};
    ${poseStyles}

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
        [data-console-figure] {
            z-index: 2;
            transform-origin: 50% 95.55%;
        }
        &[data-in-world] [data-console-figure] {
            visibility: hidden;
        }
        [data-console-figure]::before {
            content: "";
            position: absolute;
            opacity: var(--pool, 0);
            inset: -12% -70%;
            background: radial-gradient(
                ellipse,
                ${stage.pool},
                transparent 68%
            );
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
        --feet: 88%;
        --body: min(78dvh, 62vw);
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
    @media (min-width: 791px) and (min-aspect-ratio: 9/10) and (max-aspect-ratio: 7/5) {
        &[data-editing="true"] {
            --body: 74dvh;
            --feet: 87%;
        }
    }
    @media ${portraitStage} {
        &[data-editing="true"] {
            --body: min(39dvh, 82vw);
            --center: 50%;
            --feet: 47%;
        }
    }
    @media ${smallPhone} {
        &[data-editing="true"] {
            --body: 37dvh;
            --feet: 46%;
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
    translate: ${onFeet};
    pointer-events: none;
    transition: top var(--avatar-travel), left var(--avatar-travel),
        height var(--avatar-travel);
    /* A profile avatar's tail can swing past the portrait on the turn. */
    &[data-profile-solo] {
        left: min(var(--center), calc(100% - 0.3 * var(--body)));
    }
    > canvas,
    > img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        -webkit-box-reflect: below var(--reflection, -9%)
            linear-gradient(
                transparent 82%,
                ${lobby.control.dockPressedBorder} 97%
            );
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
    .ready {
        ${nameTag}
        bottom: 94.5%;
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

/* Whoever joins walks in from where the + was. A party that was there
   already just appears in its places. */
const arrive = keyframes`
    from {
        opacity: 0;
        left: var(--from-left);
        top: var(--from-top);
    }
`;
const land = keyframes`
    from { opacity: 0.9; scale: 0.4 }
    to { opacity: 0; scale: 1.5 }
`;
const leave = keyframes`to { opacity: 0 }`;

/* Everyone else on the floor. One transparent canvas covers all the places,
   so it never changes size while people move, and shows whoever is alive in
   3D over their still. */
export const Lineup = styled.div`
    position: absolute;
    inset: 0;
    isolation: isolate;
    pointer-events: none;
    transition: opacity ${base.motion.standard}ms ${base.motion.ease};
    [data-editing="true"] > &,
    [data-turning] > & {
        opacity: 0;
    }
    .body {
        position: absolute;
        aspect-ratio: 0.58;
        translate: ${onFeet};
        transition: top ${travel}, left ${travel}, height ${travel};
    }
    img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
    }
    .mirror {
        top: ${2 * feetAt * 100 - 100}%;
        transform: scaleY(-1);
        -webkit-mask-image: linear-gradient(
            transparent 82%,
            ${lobby.control.dockPressedBorder} 97%
        );
        mask-image: linear-gradient(
            transparent 82%,
            ${lobby.control.dockPressedBorder} 97%
        );
    }
    [data-party-live] > img:not(.mirror) {
        visibility: hidden;
    }
    .shadow {
        position: absolute;
        top: 95.2%;
        left: 50%;
        width: 135%;
        height: 9%;
        translate: -50% -50%;
        background: radial-gradient(
            ellipse,
            ${base.color.black},
            transparent 69%
        );
    }
    /* Their connection dropped and their place is kept: the lights go down. */
    [data-away] > img {
        filter: brightness(0.42) saturate(0.5);
    }
    > canvas {
        position: absolute;
        z-index: 20;
        left: 50%;
        top: 6%;
        width: 50%;
        height: 80%;
        @media ${portraitStage} {
            left: 0;
            top: 10%;
            width: 100%;
            height: 50%;
        }
    }
    @media (prefers-reduced-motion: no-preference) {
        img {
            transition: filter ${travel};
        }
        .body {
            animation: ${arrive} ${travel} backwards;
        }
        /* A ring of light on the floor where a newcomer stops. */
        [data-arriving]::before {
            content: "";
            position: absolute;
            top: ${feetAt * 100}%;
            left: 50%;
            width: 120%;
            aspect-ratio: 1 / ${ringTilt};
            translate: -50% -50%;
            border: 2px solid ${base.color.line.selected};
            border-radius: 50%;
            opacity: 0;
            animation: ${land} 900ms ${base.motion.ease} 120ms;
        }
        .body[data-leaving] {
            animation: ${leave} ${base.motion.enter}ms ease forwards;
        }
    }
`;

/* Party names and the floor invite. */
export const Places = styled.div`
    position: absolute;
    inset: 0;
    pointer-events: none;
    transition: opacity ${base.motion.standard}ms ${base.motion.ease};
    [data-editing="true"] > &,
    [data-turning] > & {
        opacity: 0;
        visibility: hidden;
    }
    button {
        position: absolute;
        padding: 0;
        border: 0;
        background: none;
        color: ${base.color.white};
        font: inherit;
        letter-spacing: normal;
        cursor: pointer;
        pointer-events: auto;
        touch-action: manipulation;
        transition: top ${travel}, left ${travel}, width ${travel},
            height ${travel};
    }
    /* A press covers the whole person. The ring is on the name, as the
       visitor's own is on the pencil. */
    &&& button:focus {
        outline: none;
    }
    svg {
        flex: none;
        width: 1.15em;
        height: 1.15em;
    }
    .tag {
        ${nameTag}
        bottom: calc(100% + 0.35em);
        transition: background ${base.motion.standard}ms,
            color ${base.motion.standard}ms, opacity ${base.motion.standard}ms;
        bdi {
            min-width: 0;
            overflow: hidden;
            white-space: nowrap;
            text-overflow: ellipsis;
        }
    }
    /* Names that would touch take turns on two lines. */
    [data-raised] .tag {
        bottom: calc(100% + 2.35em);
    }
    [data-away] .tag {
        opacity: 0.6;
    }
    .person:is(:hover, :focus-visible) .tag,
    [data-pad] & .person:focus .tag {
        z-index: 1;
        opacity: 1;
        background: ${base.color.white};
        color: ${action.white.ink};
        svg {
            color: inherit;
        }
    }
    .person:focus-visible .tag,
    [data-pad] & .person:focus .tag {
        outline: ${base.focus.width}px solid ${base.color.white};
        outline-offset: ${base.focus.offsetLoose}px;
    }
    /* Trace the ellipse on the floor, clear of the sign and tap target. */
    .plus:focus-visible .ring::after,
    [data-pad] & .plus:focus .ring::after {
        content: "";
        position: absolute;
        inset: -${base.focus.offsetLoose + base.focus.width}px;
        border-radius: inherit;
        border: ${base.focus.width}px solid ${base.color.white};
        box-shadow: 0 0 0 1px ${base.color.frame};
    }
    .ring {
        position: absolute;
        left: 50%;
        bottom: 0;
        width: 88%;
        aspect-ratio: 1 / ${ringTilt};
        min-height: ${minRingHeight}px;
        translate: -50% 0;
        border-radius: 50%;
        border: 1px solid ${base.color.line.selected};
        background: ${base.color.line.faint};
        opacity: 0.82;
        transition: opacity ${base.motion.standard}ms,
            background-color ${base.motion.standard}ms,
            filter ${base.motion.standard}ms;
        svg {
            position: absolute;
            top: 50%;
            left: 50%;
            translate: -50% -50%;
            width: clamp(23px, 40%, 54px);
            height: 88%;
            filter: drop-shadow(0 1px 1.5px ${base.color.line.hover});
        }
    }
    .words {
        ${promptGlass}
        position: absolute;
        left: 50%;
        translate: -50% 0;
        top: 0;
        display: flex;
        align-items: center;
        gap: 0.5em;
        width: max-content;
        height: 30px;
        padding: 0 0.95em;
        border-radius: ${action.radius.pill}px;
        font-size: clamp(12px, 0.92vw, 15px);
        font-weight: ${base.font.weight.medium};
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        color: ${landing.secondary};
        opacity: 0.78;
        transition: opacity ${base.motion.standard}ms,
            color ${base.motion.standard}ms;
        > span {
            overflow: hidden;
            text-overflow: ellipsis;
        }
        &[data-compact] {
            font-size: ${base.font.size.sm}px;
            padding-inline: 0.55em;
        }
        @media ${portraitStage} {
            &:not([data-compact]) {
                left: auto;
                right: 0;
                translate: none;
            }
        }
    }
    .plus:is(:hover, :focus-visible),
    [data-pad] & .plus:focus {
        .ring {
            opacity: 1;
            background: ${base.color.line.default};
            filter: drop-shadow(0 0 9px ${base.color.line.selected});
        }
        .words {
            opacity: 1;
            color: ${base.color.white};
        }
    }
    @media ${compactHeight} {
        .tag {
            font-size: 11px;
        }
    }
    @media (max-width: 790px) {
        .tag {
            font-size: 11px;
            padding: 0.3em 0.6em;
        }
        .words [data-hint] {
            display: none;
        }
    }
    @media (forced-colors: active) {
        .ring {
            opacity: 1;
        }
    }
`;

export const Trigger = styled.button`
    position: absolute;
    /* In a party it leaves the place on the left to whoever stands there. */
    left: calc(50% - var(--reach, 26%));
    top: 5%;
    width: calc(27% + var(--reach, 26%));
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
        [data-save] {
            --hint-line: ${landing.shade};
        }
        display: flex;
        gap: ${action.size.paddingX}px;
        margin-top: 3.1dvh;
        button {
            width: 50%;
            min-height: clamp(46px, 6dvh, 70px);
            font-size: 1em;
        }
    }
    .edit-name {
        ${nameTag}
        left: var(--center);
        bottom: calc(100% - var(--feet) + 0.929 * var(--body) + 0.4dvh);
        max-width: 36vw;
        min-height: clamp(32px, 4.4dvh, 44px);
        padding-inline: 1em;
        border: 0;
        font-size: clamp(13px, 1.1vw, 17px);
        letter-spacing: -0.018em;
        cursor: pointer;
        touch-action: manipulation;
        z-index: 1;
        bdi {
            overflow: hidden;
            text-overflow: ellipsis;
        }
        &:hover,
        &:focus-visible {
            background: ${base.color.frame};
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
        height: 70%;
        --turn-size: clamp(40px, 3.6vw, 64px);
        button {
            position: relative;
            overflow: visible;
            width: var(--turn-size);
            height: var(--turn-size);
            flex: none;
            padding: 0;
        }
        [data-hint] {
            position: absolute;
            top: calc(100% + 8px);
            left: 50%;
            translate: -50% 0;
        }
        button > svg {
            transform: rotate(90deg);
            width: 44%;
            height: 44%;
        }
        button:last-child > svg {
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
            padding-inline: 4px;
            gap: 5px;
        }
        .edit-name {
            bottom: auto;
            top: max(3.55dvh, env(safe-area-inset-top));
            min-height: 28px;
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
            /* Keep the dialog title for assistive tech. The name goes above the model. */
            clip-path: inset(50%);
            width: 1px;
            height: 1px;
            overflow: hidden;
        }
        .edit-name {
            bottom: auto;
            top: max(3.3dvh, env(safe-area-inset-top));
            min-height: clamp(30px, 5dvh, 44px);
            max-width: 78vw;
        }
        .outfit-actions button {
            gap: 5px;
            padding-inline: 4px;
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
