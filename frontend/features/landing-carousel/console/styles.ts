import styled, { css, keyframes } from "styled-components";
import { actionButton, whiteAction, pillAction } from "@styles/brand";
import {
    baseTokens as base,
    landingTokens,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { consoleStage as stage } from "@styles/tokens/consoleStage";
import { portraitStage } from "./display";
import { shelfWidth, titleWidth } from "./partyStage";
import { orbitMs, revealMs } from "./useJump";

const ui = landingTokens.console;
const white = base.color.white;
const line = base.color.line;
const appear = keyframes`
    from {opacity:0; translate:0 7px}
    to {opacity:1; translate:none}
`;

export const plainButtons = css`
    .plain {
        font: inherit;
        letter-spacing: inherit;
        display: inline-flex;
        justify-content: center;
        align-items: center;
        gap: 0.55em;
        color: inherit;
        background: none;
        padding: 0;
        border: 0;
        white-space: nowrap;
        cursor: pointer;
        touch-action: manipulation;
        transition: color var(--oc-standard),
            background-color var(--oc-standard), opacity var(--oc-standard);
    }
`;

export const Shell = styled.div`
    --pad: ${ui.space.pad};
    --gap: ${ui.space.gap};
    --head: clamp(94px, 12.9dvh, 152px);
    --foot: clamp(92px, 12.35dvh, 164px);
    --bottom: max(env(safe-area-inset-bottom), 1.2dvh);
    --tile: clamp(90px, min(8.8vw, 14.5dvh), 216px);
    --tools: ${ui.space.tools};
    --tile-radius: ${ui.tileRadius};
    --tile-motion: calc(2 * var(--oc-standard)) var(--oc-ease);
    /* The on-screen chat: its bar, and the column its lines stand in. */
    --chat-gap: 10px;
    --chat-disc: ${lobby.chat.disc}px;
    --chat-room: ${lobby.chat.bar}px;
    --chat-bar: calc(var(--chat-room) - var(--chat-disc));
    @media (max-width: 680px), (pointer: coarse) {
        --chat-disc: ${lobby.chat.touchDisc}px;
        --chat-room: ${lobby.chat.touchBar}px;
    }
    height: 100%;
    color: ${white};
    background: ${ui.background};
    font: 400 ${ui.type.body} / 1.28 var(--oc-font);
    letter-spacing: -0.018em;
    position: relative;
    isolation: isolate;
    overflow: hidden;
    color-scheme: dark;
    &[data-jump] {
        pointer-events: none;
        background: transparent;
    }
    &[data-jump] .interface {
        opacity: 0;
        transform: translateY(2%) scale(0.97);
        transition: opacity 190ms ease, transform 300ms ${base.motion.ease};
    }
    .joining {
        position: absolute;
        bottom: max(7dvh, env(safe-area-inset-bottom));
        left: 50%;
        transform: translateX(-50%);
        z-index: 3;
        font-size: 14px;
        animation: ${appear} 260ms ease 450ms both;
    }
    &[data-jump="turning"] [data-console-wall],
    &[data-jump="arriving"] [data-console-wall] {
        /* Keep the floor in place as the real wall comes into view. */
        transform-origin: 50% 58%;
        transform: scale(0.88);
        opacity: 0;
        transition: transform ${orbitMs}ms ${base.motion.ease},
            opacity ${orbitMs * 0.8}ms ease ${orbitMs * 0.2}ms;
    }
    &[data-jump="departing"] {
        background: ${base.color.black};
        [data-party-id] {
            opacity: 0;
            transition: opacity 260ms ease;
        }
        [data-console-wall] {
            transform-origin: 50% 49%;
            transform: scale(1.28);
            opacity: 0;
            transition: transform ${orbitMs}ms cubic-bezier(0.55, 0, 0.9, 0.63),
                opacity ${orbitMs * 0.65}ms ease ${orbitMs * 0.35}ms;
        }
        [data-console-figure] {
            transform-origin: 50% 36%;
            transform: scale(1);
            transition: top var(--avatar-travel), left var(--avatar-travel),
                height var(--avatar-travel),
                transform ${orbitMs}ms cubic-bezier(0.68, 0, 0.89, 0.54);
        }
    }
    &[data-jump="arriving"] {
        opacity: 0;
        transition: opacity ${revealMs}ms ease;
    }
    @media (prefers-reduced-motion: reduce) {
        &[data-jump] .interface {
            transform: none;
            transition: none;
        }
        .joining {
            animation: none;
        }
    }
    ${plainButtons}
    && :is(.plain, .launch, header button, header a):focus-visible,
    &[data-pad] :is(button, a):focus {
        outline: ${base.focus.width}px solid ${white};
        outline-offset: ${base.focus.offsetLoose}px;
    }
    .interface > header {
        display: flex;
        position: absolute;
        inset: 0 0 auto;
        height: var(--head);
        padding: 0 var(--pad);
        margin: 0;
        gap: clamp(38px, 4.05vw, 77px);
        background: linear-gradient(${ui.shade}, transparent);
        .brand {
            order: -1;
            min-height: 44px;
        }
        .brand img:first-child {
            width: clamp(43px, 3.18vw, 78px);
            height: auto;
        }
        .wordmark {
            display: none;
        }
        .browse-menu {
            flex: none;
        }
        nav {
            display: flex;
            align-items: center;
            --tab-gap: clamp(24px, 2.65vw, 65px);
            gap: var(--tab-gap);
            font-size: ${ui.type.tab};
            letter-spacing: -0.028em;
        }
        nav button {
            position: relative;
            height: 45px;
            gap: 0.4em;
            color: ${ui.secondary};
        }
        nav .create-tab::before {
            content: "";
            position: absolute;
            inset-inline-start: calc(var(--tab-gap) / -2);
            height: 0.95em;
            width: 1px;
            background: ${line.strong};
        }
        nav svg {
            width: 1.1em;
            height: 1.1em;
        }
        nav button:hover,
        nav [aria-pressed="true"] {
            color: ${white};
        }
        nav [aria-pressed="true"] {
            font-weight: 500;
        }
        nav [aria-pressed="true"]::after {
            content: "";
            position: absolute;
            width: 5px;
            height: 5px;
            bottom: -3px;
            border-radius: 50%;
            background: currentColor;
            box-shadow: 0 0 10px currentColor;
        }
        .account-actions {
            margin-left: auto;
            min-width: 0;
            gap: var(--tools);
            --portrait: clamp(34px, 2.5vw, 40px);
            font-size: 1.06em;
        }
        .account-menu {
            min-width: var(--portrait);
        }
        .home-name {
            min-width: 0;
            max-width: min(40vw, 16ch);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            font: ${base.font.weight.medium} ${base.font.size.body}px / 1.3
                var(--oc-font);
            letter-spacing: -0.015em;
            color: ${ui.detail};
        }
        .account-actions > .sign-in,
        .account-profile {
            ${pillAction}
            display: flex;
            align-items: center;
            gap: ${base.radius.inset}px;
            min-width: 0;
            min-height: max(44px, calc(var(--portrait) + 8px));
            margin: 0;
            padding: 0 4px 0 12px;
            background: transparent;
            border: 0;
            box-shadow: none;
            transition: background-color var(--oc-standard);
            &:hover:not(:disabled),
            &:focus-visible,
            &[aria-expanded="true"] {
                background: ${line.soft};
                filter: none;
            }
        }
        .account-profile {
            position: relative;
            max-width: 100%;
        }
        .account-profile::after {
            content: "";
            height: 0.55em;
            width: 0.55em;
            position: absolute;
            right: 4px;
            bottom: calc(50% - var(--portrait) / 2);
            border: 2px solid var(--oc-surface);
            border-radius: 50%;
            background: ${ui.active};
        }
        .account-avatar {
            border: 1px solid ${line.hover};
        }
        .account-actions > .plain {
            font: inherit;
            color: inherit;
            padding: 0;
        }
        .account-actions > .tool-icon {
            position: relative;
            flex: none;
            height: 44px;
            min-width: 44px;
            padding: 0 10px;
            border-radius: 22px;
        }
        .tool-icon:hover {
            background: ${line.soft};
        }
        .tool-icon svg {
            width: 1.7em;
            height: 1.7em;
        }
        /* Beside words, a key says less than they do. */
        nav {
            --hint-face: transparent;
            --hint-ink: ${line.selected};
        }
        nav [data-hint] {
            font-size: 0.6em;
            color: ${line.selected};
        }
        nav [data-device="controller"] {
            font-size: 1em;
        }
    }
    .interface > [data-content] {
        position: absolute;
        inset: var(--head) 0 calc(var(--foot) + var(--bottom));
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        outline: none;
        z-index: 1;
        /* Longer pages fade out above the footer instead of being cut. */
        mask-image: linear-gradient(${white} calc(100% - 16px), transparent);
    }
    &[data-brief] {
        --brief-inset: max(var(--pad), calc(50vw - 100dvh));
        --brief-glass: calc((100vw - 2 * var(--brief-inset)) * 0.57);
        --brief-top: min(35dvh, 65vw);
        .interface > [data-content] {
            overflow: visible;
            mask-image: none;
            pointer-events: none;
            z-index: 3;
        }
        @media (max-height: 740px) {
            --brief-top: 28dvh;
        }
        @media (max-height: 640px) {
            --brief-top: 24dvh;
        }
        /* Keep the avatar above a phone's keyboard and leave the field in reach. */
        html[data-keyboard-open] & {
            --brief-top: max(
                0px,
                min(
                    26dvh,
                    calc(100dvh - var(--head) - var(--keyboard-lift) - 150px)
                )
            );
            .interface > [data-content] {
                bottom: calc(var(--keyboard-lift) + 10px);
            }
        }
        @media ${portraitStage} {
            .notice {
                bottom: auto;
                top: calc(var(--head) + var(--brief-top) / 2);
                width: max-content;
                font-size: ${base.font.size.body}px;
            }
        }
    }
    &[data-state="home"] .interface > [data-content] {
        inset: 0;
        pointer-events: none;
        overflow: hidden;
        mask-image: none;
    }
    /* Let the stage frame the sidebar without clipping the Home labels.
       For a quick reply keep the visible tiles in place for the next tap. */
    @media (min-width: 621px) {
        &[data-beside] :is(.interface, [data-console-avatar]) {
            opacity: 0;
        }
        @media (prefers-reduced-motion: no-preference) {
            &:not([data-jump]) .interface {
                transition: opacity var(--oc-standard) var(--oc-ease);
            }
        }
    }
    /* The tiles move over for the chat. The title stands above it. */
    .shelf,
    .track,
    .gallery-options {
        transition: margin var(--oc-standard) var(--oc-ease),
            padding var(--oc-standard) var(--oc-ease);
        @media (prefers-reduced-motion: reduce) {
            transition: none;
        }
    }
    &[data-chat="open"] {
        .shelf {
            margin-left: calc(var(--pad) + var(--chat-room));
        }
        .track {
            padding-left: 28px;
        }
        .gallery-options {
            margin-left: calc(var(--pad) + var(--chat-room) + 18px);
            max-width: calc(100% - var(--pad) - var(--chat-room) - 36px);
        }
    }
    .stage[data-expanded] :is(.shelf, .track) {
        transition: none;
    }
    &[data-state="home"] .interface:has(.last-message:not([hidden])) .stage {
        margin-bottom: calc(var(--foot) + var(--bottom) + 28px);
    }
    &:not([data-state="home"]) .last-message {
        display: none;
    }
    .interface > footer .last-message {
        position: absolute;
        left: 0;
        bottom: calc(var(--foot) - 10px);
        max-width: min(520px, 100%);
        min-height: 40px;
        height: 40px;
        padding: 0;
        gap: 7px;
        color: ${white};
        font-size: 14px;
        text-shadow: ${lobby.chat.textShadow};
        &[hidden] {
            display: none;
        }
        strong,
        > span:last-child {
            white-space: nowrap;
            text-overflow: ellipsis;
            overflow: hidden;
        }
        strong {
            /* A short reply shouldn't truncate the sender's name. */
            max-width: min(35vw, 168px);
            flex: none;
            font-weight: ${base.font.weight.medium};
        }
        > span:last-child {
            color: ${lobby.color.controlInk};
        }
        &:hover > span:last-child {
            color: ${white};
        }
    }
    .stage {
        width: ${shelfWidth}%;
        margin-top: auto;
        margin-bottom: calc(var(--foot) + var(--bottom));
    }
    /* Keep the retry action above the footer's pointer target. */
    .joining.plain {
        bottom: calc(var(--foot) + var(--bottom));
        min-height: 44px;
    }
    .joining.plain,
    .crumb,
    .more {
        pointer-events: auto;
        padding: 0.65em 1.2em;
        background: ${ui.glass};
        border: 1px solid ${line.hover};
        border-radius: 99px;
    }
    .crumb {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 0 12px;
        .plain {
            min-height: 40px;
        }
        position: absolute;
        left: var(--pad);
        top: 20%;
        z-index: 2;
    }
    .hero {
        position: absolute;
        top: 46%;
        left: var(--pad);
        /* The party stands from here on, so the title never makes way. */
        width: calc(${titleWidth}vw - var(--pad));
        transform: translateY(-60%);
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: clamp(12px, 2.05dvh, 26px);
        animation: ${appear} var(--oc-enter) var(--oc-ease);
    }
    .hero:has(.hero-rating) {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        align-items: center;
        justify-items: start;
        column-gap: 0.7em;
        h1,
        [data-play-seats],
        [data-play-seats-full] {
            grid-column: 1 / -1;
        }
        .metadata::before {
            content: "";
            width: 3px;
            height: 3px;
            border-radius: 50%;
            background: ${ui.secondary};
        }
    }
    .hero-rating {
        display: inline-flex;
        color: ${white};
        filter: drop-shadow(0 1px 3px ${ui.shade});
        [role="img"] {
            gap: 0.08em;
        }
        svg {
            width: 1em;
            height: 1em;
        }
    }
    @media ${portraitStage}, (max-height: 510px) and (min-width: 540px) {
        .hero:has(.hero-rating):has(.says) {
            --stars: clamp(64px, 17vw, 74px);
            --mode-inset: calc(var(--stars) + 10px);
            align-items: start;
            .hero-rating {
                grid-area: 2 / 1;
                position: relative;
                z-index: 1;
                pointer-events: auto;
                width: var(--stars);
                height: 1.2em;
                align-items: center;
                font-size: clamp(13px, 3.5vw, 15px);
            }
            .hero-rating [role="img"] {
                width: 100%;
            }
            .hero-rating svg {
                width: 100%;
                min-width: 0;
            }
            [data-play-seats],
            [data-play-seats-full] {
                grid-area: 2 / 1 / 3 / -1;
            }
            .says {
                margin-inline-start: var(--mode-inset);
                max-width: calc(100% - var(--mode-inset));
                column-gap: 0.56em;
                .players {
                    min-width: 0;
                    font-size: 0.88em;
                }
                [data-live] {
                    display: block;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                    &::before {
                        display: inline-block;
                        margin-inline-end: 6px;
                        vertical-align: 0.12em;
                    }
                }
            }
        }
    }
    @media (max-width: 790px) and (min-height: 511px) and (max-height: 660px) {
        /* Keep the end of a game title clear of the avatar's shoes. */
        .hero:has(.hero-rating) h1 {
            font-size: min(9.7vw, 6.25dvh);
        }
        .hero:has(.hero-rating) h1[data-long] {
            font-size: min(6.4vw, 3.6dvh);
        }
    }
    .hero h1 {
        position: relative;
        /* Leave ink beyond the last advance and below Aeonik's baseline
           inside the clamp. Keep the title's layout and wrap width. */
        max-width: calc(100% + 0.14em);
        padding: 0 0.14em 0.04em 0;
        margin: -0.105em -0.14em -0.145em -0.047em;
        font: 500 ${ui.type.title} / 1.2 var(--oc-font);
        color: inherit;
        text-shadow: ${ui.textShadow};
        letter-spacing: -0.052em;
        text-wrap: balance;
        overflow-wrap: anywhere;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
    }
    .hero h1[data-long] {
        font-size: ${ui.type.longTitle};
    }
    .hero .players {
        color: ${ui.secondary};
        font-size: 1em;
        text-shadow: 0 2px 6px ${ui.shade};
    }
    .metadata {
        display: flex;
        width: 100%;
        align-items: center;
        gap: 0.65em;
        line-height: 1.1;
        color: ${ui.detail};
        font-size: 1.05em;
        text-shadow: 0 2px 6px ${ui.shade};
        white-space: nowrap;
    }
    .metadata span {
        display: inline-flex;
        align-items: center;
        gap: 0.38em;
        min-width: 0;
    }
    .metadata span:last-child {
        flex-shrink: 0;
    }
    .metadata bdi {
        text-overflow: ellipsis;
        overflow: hidden;
    }
    .metadata > bdi:first-letter {
        text-transform: uppercase;
    }
    .metadata svg {
        width: 1.08em;
        height: 1.08em;
        flex: none;
    }
    .metadata i {
        width: 3px;
        height: 3px;
        flex: none;
        border-radius: 50%;
        background: ${ui.secondary};
    }
    .shelf {
        position: relative;
    }
    .track {
        position: relative;
        display: flex;
        align-items: center;
        margin-block: -29px;
        padding: 43px 7vw 43px var(--pad);
        gap: var(--gap);
        pointer-events: auto;
        overflow: auto hidden;
        scroll-padding-inline: var(--pad);
        overscroll-behavior-x: contain;
        scrollbar-width: none;
        mask-image: linear-gradient(
            to right,
            transparent,
            ${white} 4%,
            ${white} 87%,
            transparent 99%
        );
    }
    .track::-webkit-scrollbar {
        display: none;
    }
    .tile {
        --ratio: 1.77778;
        --size: var(--tile);
        position: relative;
        height: var(--size);
        width: calc(var(--size) * var(--ratio));
        flex: none;
        background: var(--oc-surface);
        border-radius: var(--tile-radius);
        filter: brightness(0.8);
        transition: width var(--tile-motion), height var(--tile-motion),
            filter var(--oc-standard);
    }
    .tile img {
        width: 100%;
        height: 100%;
        border-radius: inherit;
        object-fit: cover;
        pointer-events: none;
        user-select: none;
    }
    .tile::after {
        content: "";
        position: absolute;
        inset: 0;
        border-radius: inherit;
        background: ${ui.bevel};
        box-shadow: ${ui.tileEdge};
    }
    /* For how many a game is. It stays readable on any picture. */
    .for-how-many {
        position: absolute;
        z-index: 1;
        inset: auto auto 7% 4%;
        display: flex;
        align-items: center;
        gap: 0.34em;
        padding: 0.27em 0.72em 0.27em 0.5em;
        border-radius: 99px;
        background: color-mix(in srgb, ${stage.dark} 70%, transparent);
        box-shadow: inset 0 0 0 1px ${line.subtle};
        backdrop-filter: blur(8px);
        color: ${white};
        font-size: clamp(12px, 0.94vw, 18px);
        font-weight: ${base.font.weight.medium};
        line-height: 1.25;
        font-variant-numeric: tabular-nums;
        pointer-events: none;
        svg {
            width: 1.35em;
            height: 1.35em;
            flex: none;
        }
        @media (max-height: 510px) {
            font-size: ${base.font.size.micro}px;
            gap: 0.28em;
            padding: 0.18em 0.58em 0.18em 0.4em;
        }
    }
    .tile:hover {
        filter: none;
    }
    .tile[aria-pressed="true"] {
        --size: calc(var(--tile) * 1.22);
        filter: none;
        box-shadow: ${ui.tileShadow};
    }
    .tile[aria-pressed="true"]::before {
        content: "";
        position: absolute;
        inset: -7px;
        border-radius: calc(var(--tile-radius) + 6px);
        border: 3px solid currentColor;
        box-shadow: 0 0 17px ${line.hover};
    }
    &&& .tile:focus {
        outline: none;
    }
    /* Keep the row at its full height through loading and selection. A
       gallery's frame lights up without resizing the neighbouring artwork. */
    .stage[data-shelf="Galleries"]:not([data-expanded]) {
        .track {
            box-sizing: content-box;
            height: calc(var(--tile) * 1.22);
        }
        .tile {
            --size: calc(var(--tile) * 1.12);
            --ratio: 1.4;
            transition: filter var(--oc-standard);
        }
        .tile[data-portrait] {
            --ratio: 0.82;
        }
    }
    .edge {
        position: absolute;
        top: 50%;
        transform: translateY(-50%);
        width: 42px;
        height: 42px;
        border-radius: 50%;
        background: ${ui.edge};
        backdrop-filter: blur(18px);
        border: 1px solid ${line.default};
        pointer-events: auto;
    }
    .edge:hover {
        background: ${ui.glass};
    }
    .edge svg {
        width: 24px;
        height: 24px;
    }
    .prev {
        left: 0.7vw;
    }
    .prev svg {
        transform: rotate(90deg);
    }
    .next {
        right: 1.6vw;
    }
    .next svg {
        transform: rotate(-90deg);
    }
    .gallery-options {
        position: relative;
        z-index: 1;
        display: flex;
        align-items: center;
        width: fit-content;
        max-width: calc(100% - 2 * var(--pad));
        margin: 0 var(--pad) 6px;
        gap: 10px;
        color: ${ui.detail};
        font-size: clamp(14px, 1vw, 18px);
        letter-spacing: -0.015em;
        pointer-events: auto;
        .plain {
            border-radius: 40px;
            height: 36px;
            padding: 0 14px;
            flex: none;
            &:hover {
                color: ${white};
                background: ${line.soft};
            }
        }
        .gallery-categories {
            display: flex;
            font-weight: 500;
            .labs-short {
                display: none;
            }
            gap: 2px;
            overflow-x: auto;
            overscroll-behavior-x: contain;
            scrollbar-width: none;
            border-radius: 40px;
            background: ${ui.glass};
            backdrop-filter: blur(18px);
            padding: 3px;
            .plain[aria-pressed="true"] {
                background: ${white};
                color: ${base.color.frame};
            }
        }
        /* Keep the filter strip the same width when the grid isn't offered. */
        &:not(:has(.layout-switch))::after {
            content: "";
            flex: 0 0 42px;
        }
        .plain.layout-switch {
            background: ${ui.glass};
            border: 1px solid ${line.strong};
            width: 42px;
            height: 42px;
            padding: 0;
            svg {
                width: 19px;
                height: 19px;
            }
            &:hover {
                border-color: ${white};
            }
        }
    }
    && .gallery-categories .plain:focus-visible,
    &[data-pad] .gallery-categories .plain:focus {
        outline-offset: -4px;
        &[aria-pressed="true"] {
            outline-color: ${base.color.frame};
        }
    }
    .shelf-status {
        height: var(--tile);
        display: flex;
        align-items: center;
    }
    .stage[data-expanded] {
        .hero:not(.empty) {
            position: static;
            width: auto;
            transform: none;
            margin: 0 var(--pad) 16px;
            gap: 10px;
        }
        .hero h1,
        .hero h1[data-long] {
            font-size: clamp(24px, min(3.5vw, 5dvh), 62px);
            letter-spacing: -0.04em;
            -webkit-line-clamp: 1;
        }
        .track {
            display: grid;
            grid-template-columns: repeat(
                auto-fill,
                minmax(min(100%, clamp(144px, 14vw, 300px)), 1fr)
            );
            align-content: start;
            gap: clamp(18px, 1.6vw, 38px);
            padding: 12px var(--pad);
            margin: 0;
            scroll-padding-block: 12px;
            height: min(38dvh, 30vw);
            overflow: hidden auto;
            overscroll-behavior: contain;
            mask-image: none;
            scrollbar-width: thin;
        }
        .tile {
            width: 100%;
            height: auto;
            aspect-ratio: 16/10;
            transition: filter var(--oc-standard);
            overflow: visible;
        }
        .tile img {
            position: absolute;
            inset: 0;
        }
        .shelf-status {
            grid-column: 1/-1;
        }
    }
    @media ${portraitStage} {
        .gallery-options {
            font-size: 13px;
            gap: 6px;
            .plain {
                padding: 0 10px;
            }
        }
        .stage[data-expanded] {
            .track {
                grid-template-columns: repeat(2, minmax(0, 1fr));
                height: min(33dvh, 60vw);
            }
            .hero h1 {
                max-width: 59vw;
            }
            .metadata {
                display: none;
            }
        }
    }
    @media (max-width: 420px) {
        .gallery-options .gallery-categories {
            .plain {
                padding-inline: clamp(6px, calc(10vw - 26px), 12px);
            }
            .labs-full {
                display: none;
            }
            .labs-short {
                display: inline;
            }
        }
    }
    @media (max-height: 510px) {
        .stage[data-shelf="Galleries"] .hero {
            top: 38%;
            h1 {
                font-size: 7dvh;
                -webkit-line-clamp: 1;
            }
        }
        .stage[data-expanded] .metadata {
            display: none;
        }
        .stage[data-expanded] .track {
            height: 33dvh;
            grid-template-columns: repeat(3, minmax(0, 1fr));
        }
    }
    .interface > footer {
        position: absolute;
        bottom: var(--bottom);
        inset-inline: var(--pad);
        height: var(--foot);
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 1.03em;
        z-index: 4;
        color: ${ui.detail};
        > div {
            display: flex;
            align-items: center;
            gap: var(--tools);
        }
        .plain:not([data-chat-toggle]) {
            min-height: 44px;
        }
        .plain:hover {
            color: ${white};
        }
        .shortcuts svg,
        .utility > .plain svg,
        .social > .plain svg {
            height: 1.45em;
            width: 1.45em;
        }
        .social {
            display: flex;
            align-items: center;
        }
        [data-console-chat] ~ [data-console-mic],
        [data-console-chat] ~ .chat-dock + [data-console-controller] {
            margin-left: var(--chat-gap);
        }
        .social > [data-console-mic] {
            flex: none;
            border-radius: 50%;
            width: 44px;
            height: 44px;
            &:hover,
            &:focus-visible {
                background: ${line.soft};
            }
            &[aria-pressed="true"] {
                color: ${ui.active};
                background: ${ui.glass};
            }
            &[aria-busy="true"] {
                opacity: 0.55;
            }
        }
        .social > [data-console-controller] {
            position: relative;
            flex: none;
            width: 44px;
            height: 44px;
            border-radius: 50%;
            &:hover,
            &:focus-visible {
                background: ${line.soft};
            }
            svg {
                width: 30px;
                height: 30px;
            }
            &::after {
                content: "";
                position: absolute;
                right: 3px;
                top: 6px;
                width: 7px;
                height: 7px;
                border-radius: 50%;
                background: ${base.color.muted};
                box-shadow: 0 0 0 2px ${ui.glass};
            }
            &[data-connected]::after {
                background: ${ui.active};
            }
        }
        .chat-dock {
            display: contents;
        }
        & [data-console-party] {
            position: relative;
            border-radius: 99px;
            color: ${white};
            background: linear-gradient(${line.soft}, transparent), ${ui.glass};
            backdrop-filter: blur(18px);
            box-shadow: inset 0 0 0 1px ${line.hover};
            &:hover {
                background-color: ${base.color.frame};
                box-shadow: inset 0 0 0 1px ${white};
            }
        }
        [data-console-party] {
            padding: 0 16px;
            gap: 8px;
            font-weight: ${base.font.weight.medium};
            letter-spacing: normal;
            &[aria-expanded="true"] {
                background-color: ${base.color.frame};
                box-shadow: inset 0 0 0 1px ${white};
            }
        }
        [data-console-chat] {
            z-index: 2;
            animation: ${appear} ${base.motion.enter}ms ${base.motion.ease};
            @media (prefers-reduced-motion: reduce) {
                animation: none;
            }
            .pad-glyph {
                display: inline-flex;
                font-size: 22px;
            }
            /* The round button has no room inside for its key. */
            [data-hint] {
                position: absolute;
                right: -5px;
                bottom: -5px;
                font-size: ${base.font.size.xs}px;
                background: ${base.color.frame};
                &[data-device="controller"] {
                    background: ${white};
                }
                .pad-glyph {
                    font-size: inherit;
                }
            }
        }
        [data-console-party] .local-count {
            position: absolute;
            top: -6px;
            left: -4px;
            display: inline-grid;
            place-items: center;
            font-size: ${base.font.size.xs}px;
            font-variant-numeric: tabular-nums;
            letter-spacing: 0;
            border-radius: 50%;
            width: 18px;
            height: 18px;
            color: ${base.color.frame};
            background: ${white};
        }
        .party-note {
            display: inline-flex;
            align-items: center;
            gap: 0.55em;
            white-space: nowrap;
            small {
                color: ${ui.secondary};
                font-size: 0.92em;
            }
            &[aria-pressed="true"] svg {
                color: ${ui.active};
            }
            /* Reserve the line directly below the tabs for readiness.
               The next one belongs to the names over the players. */
            @media (max-width: 740px) and (min-height: 511px) {
                position: fixed;
                top: var(--head);
                max-width: calc(100vw - 2 * var(--pad));
                small {
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
                left: var(--pad);
                background: ${ui.glass};
                color: ${white};
                border: 1px solid ${line.strong};
                backdrop-filter: blur(12px);
                border-radius: 24px;
                padding: 0 14px;
                min-height: 38px;
            }
            @media (max-height: 835px) and (max-width: 960px) {
                small {
                    width: 1px;
                    height: 1px;
                    overflow: hidden;
                    position: absolute;
                    clip-path: inset(50%);
                }
            }
        }
        /* The line under the title says it already. */
        .party-note[data-reason] {
            @media (max-width: 1040px) {
                display: none;
            }
        }
        .party-error {
            position: absolute;
            right: 0;
            bottom: 100%;
            max-width: min(420px, 100%);
            background: ${ui.glass};
            backdrop-filter: blur(18px);
        }
        /* A template's action is longer than Play or Visit. Give it the room
           that is left, and a second line only when that isn't enough. */
        @media (max-width: 520px) {
            .utility {
                flex: none;
            }
            .shortcuts {
                min-width: 0;
            }
            .launch[data-template] {
                flex: 0 1 auto;
                max-width: none;
                min-width: 0;
                padding: 0 clamp(9px, 3.5vw, 16px);
                font-size: 14px;
                text-wrap: balance;
            }
        }
        @media (max-width: 359px) {
            inset-inline: 4vw;
            --tools: 3vw;
        }
    }
    .interface .unread {
        position: absolute;
        top: -6px;
        right: -4px;
        min-width: 18px;
        padding: 0 4px;
        border-radius: 99px;
        background: ${ui.active};
        color: ${base.color.frame};
        box-shadow: 0 0 0 2px ${base.color.frame};
        font-size: ${base.font.size.xs}px;
        font-weight: ${base.font.weight.medium};
        font-variant-numeric: tabular-nums;
        letter-spacing: 0;
        line-height: 18px;
    }
    .interface .launch {
        ${actionButton}
        ${whiteAction}
        ${pillAction}
        --hint-line: ${ui.shade};
        --hint-face: ${base.color.frame};
        --hint-ink: ${white};
        font-size: 1.12em;
        min-width: 6.35em;
        padding: 0 0.95em;
        height: clamp(44px, 3.5vw, 66px);
        gap: 0.55em;
        letter-spacing: inherit;
    }
    .notice,
    [data-content] > [role="alert"] {
        position: absolute;
        bottom: var(--foot);
        left: 50%;
        transform: translateX(-50%);
        z-index: 9;
        border-radius: 99px;
        padding: 0.8em 1.4em;
        background: ${white};
        color: ${base.color.frame};
        pointer-events: none;
        max-width: 90%;
    }
    /* Over a page of text or the avatars, the lines need their own ground. */
    &:not([data-state="home"]) .chat-view:not(:empty),
    html[data-keyboard-open] &[data-chat="open"] .chat-view:not(:empty) {
        padding-inline: 14px;
        background: ${ui.glass};
        backdrop-filter: blur(18px);
        border-radius: 18px;
        margin-bottom: 8px;
    }
    /* The chat bar rides on top of an on-screen keyboard. */
    html[data-keyboard-open] &[data-chat="open"] {
        .interface > footer {
            height: 44px;
            bottom: calc(var(--keyboard-lift, 0px) + 10px);
        }
        .stage,
        .shortcuts {
            visibility: hidden;
        }
    }
    /* What stands beside the open chat gives way where room is short. */
    @media (max-width: 1200px) {
        &[data-chat="open"] .utility > .plain {
            display: none;
        }
    }
    @media ${portraitStage}, (max-width: 620px) {
        &[data-chat="open"] {
            .stage,
            .shortcuts {
                visibility: hidden;
            }
            .shortcuts {
                position: absolute;
            }
            .interface > footer :is(.utility, .social) {
                flex: 1;
                min-width: 0;
            }
        }
    }
    @media (max-width: 520px) {
        .utility:has([data-console-mic]) > a.plain {
            display: none;
        }
    }
    @media (max-width: 405px) {
        .utility:has([data-console-mic]) > button.plain {
            display: none;
        }
    }
    @media (max-width: 374px) {
        .social:has(.chat-faces) ~ .plain {
            display: none;
        }
    }
    @media (max-width: 1100px) {
        --tools: 20px;
        .interface > header {
            gap: 3vw;
            nav {
                --tab-gap: 2.4vw;
                font-size: 18px;
            }
            .account-actions {
                gap: 1.8vw;
            }
        }
        .interface > footer {
            font-size: 15px;
        }
        .metadata,
        .hero .players {
            font-size: 14px;
        }
    }
    @media (max-width: 1040px) {
        .interface > header {
            [data-hint] {
                display: none;
            }
            .account-actions {
                gap: 12px;
                font-size: 15px;
            }
        }
    }
    @media (min-width: 791px) and (max-width: 900px) {
        .interface > header nav {
            --tab-gap: 2vw;
            font-size: 16px;
        }
    }
    @media ${portraitStage} {
        --tile: clamp(76px, min(26vw, 14.5dvh), 166px);
        .stage {
            width: 100%;
        }
        .track {
            mask-image: none;
            padding-right: var(--pad);
        }
        .hero:not(.empty) {
            position: relative;
            transform: none;
            width: auto;
            top: auto;
            left: auto;
            margin: 0 var(--pad) 2.25dvh;
            gap: 1.7dvh;
        }
        .hero h1 {
            font-size: min(11.6vw, 7dvh);
            margin-top: -0.08em;
            margin-bottom: -0.12em;
        }
        .hero h1[data-long] {
            font-size: min(8.1vw, 4.53dvh);
        }
        .metadata,
        .hero .players {
            font-size: clamp(12px, 3.25vw, 17px);
        }
        /* Keep the play modes and live activity together below the title. */
        .hero:has(.says) .metadata {
            display: none;
        }
        .crumb {
            top: 25%;
            left: var(--pad);
            font-size: 13px;
        }
        .edge {
            display: none;
        }
        .notice {
            bottom: 43%;
        }
    }
    @media (min-width: 791px) and (max-aspect-ratio: 9/10) {
        --tile: min(21vw, 12dvh);
        .hero h1 {
            font-size: min(9.2vw, 6dvh);
        }
        .hero h1[data-long] {
            font-size: min(7.4vw, 4.8dvh);
        }
    }
    @media (max-width: 790px) {
        --foot: 80px;
        --header-inset: max(19px, env(safe-area-inset-top));
        --head: calc(104px + var(--header-inset));
        .interface > header {
            align-items: flex-start;
            padding-top: var(--header-inset);
            gap: 0;
            .brand img:first-child {
                width: clamp(34px, 10vw, 39px);
            }
            nav {
                position: absolute;
                top: calc(53px + var(--header-inset));
                left: 50%;
                transform: translateX(-50%);
                width: max-content;
                --tab-gap: min(5vw, 32px);
                font-size: clamp(15px, 4.4vw, 17px);
            }
            .account-actions {
                --portrait: 32px;
                gap: clamp(5px, 18vw - 55px, 20px);
            }
            .tool-icon svg {
                width: 24px;
                height: 24px;
            }
            .home-name {
                font-size: ${base.font.size.md}px;
            }
        }
        .interface > footer {
            [data-hint],
            .details span {
                display: none;
            }
            .details::after {
                content: "•••";
                font-size: 14px;
                letter-spacing: 2px;
            }
            .launch {
                max-width: 43vw;
                line-height: 1.1;
                white-space: normal;
                min-width: 5.35em;
                font-size: 16px;
                padding: 0 24px;
            }
        }
    }
    @media (max-width: 620px) {
        --pad: ${ui.space.mobilePad};
        --gap: 19px;
        --tools: 4.5vw;
        --bottom: max(env(safe-area-inset-bottom), 4px);
        --tile-radius: 13px;
        .interface > footer {
            > div {
                gap: 0;
            }
            .utility > .plain,
            .details {
                width: clamp(36px, 11vw, 44px);
            }
            .utility > a .about-label {
                display: none;
            }
            .utility > .plain > svg {
                width: 21px;
                height: 21px;
            }
            .social > [data-console-controller] svg {
                width: 28px;
                height: 28px;
            }
            /* The chat menu, stage and incoming invitation cards already
               manage the group here. Leave room for the game's action. */
            .utility [data-console-party] {
                display: none;
            }
            .launch {
                min-width: 0;
                padding: 0 clamp(14px, 5vw, 23px);
            }
        }
        .tile[aria-pressed="true"]::before {
            border-width: 2px;
            inset: -5px;
        }
    }
    @media (max-width: 390px) {
        --tools: 3.4vw;
        .interface > footer .launch {
            min-width: 0;
            font-size: 14px;
            padding: 0 16px;
        }
    }
    @media (max-width: 374px) {
        .interface > footer {
            .launch:not([data-template]) {
                max-width: calc(100vw - 230px);
                padding-inline: 10px;
            }
            .launch[data-template] {
                font-size: 13px;
            }
        }
    }
    @media (max-height: 835px) and (max-width: 790px) and (min-height: 511px) {
        --foot: 72px;
        --tile: min(26vw, 13.1dvh);
        .hero:not(.empty) {
            gap: 1.3dvh;
            margin-bottom: 2.2dvh;
        }
    }
    @media (max-height: 740px) and (max-width: 790px) and (min-height: 511px) {
        --header-inset: max(12px, env(safe-area-inset-top));
        --head: calc(87px + var(--header-inset));
        --foot: 66px;
        --tile: min(25vw, 12.4dvh);
        .stage[data-shelf="Galleries"] .hero h1 {
            max-width: 58vw;
        }
        .interface:has(.last-message:not([hidden])) .stage {
            /* Keep the title clear of the avatar on short phone screens. */
            margin-bottom: calc(var(--foot) + var(--bottom) + 24px);
            .hero:not(.empty) {
                margin-bottom: 1dvh;
            }
            .hero h1:not([data-long]) {
                font-size: min(11.6vw, 5.85dvh);
            }
        }
        .interface > header nav {
            top: calc(43px + var(--header-inset));
        }
        .hero:not(.empty) {
            gap: 1dvh;
            margin-bottom: 1.7dvh;
        }
        .hero h1 {
            font-size: min(11.6vw, 6.25dvh);
        }
        .hero h1[data-long] {
            font-size: min(8.1vw, 4.65dvh);
        }
    }
    @media (max-height: 660px) and (min-width: 791px),
        (max-height: 510px) and (min-width: 540px) {
        --head: 68px;
        --foot: 68px;
        --tile: 14.2dvh;
        .hero {
            top: 45%;
            gap: 11px;
        }
        .hero h1,
        .hero h1[data-long] {
            font-size: min(5.9vw, 9.2dvh);
        }
        .metadata,
        .hero .players {
            font-size: 12px;
        }
        .crumb {
            font-size: 12px;
            top: 20%;
            padding: 0.5em 0.8em;
        }
    }
    @media (max-height: 510px) and (min-width: 540px) {
        --head: 62px;
        --foot: 55px;
        --pad: max(3.5vw, env(safe-area-inset-left));
        --tools: 14px;
        .interface > header {
            padding-top: 0;
            align-items: center;
            gap: 3vw;
            nav {
                position: static;
                transform: none;
                font-size: 16px;
                --tab-gap: 18px;
            }
            [data-hint] {
                display: none;
            }
            .account-actions {
                --portrait: 32px;
                gap: 10px;
            }
            .brand img:first-child {
                width: 34px;
            }
        }
        .interface > footer .launch {
            height: 38px;
        }
        .hero h1[data-long] {
            -webkit-line-clamp: 1;
        }
        /* As on a phone held upright. */
        .hero:has(.says) .metadata {
            display: none;
        }
    }
    @media (max-width: 620px) and (max-height: 510px) {
        .interface > header nav {
            --tab-gap: 10px;
            font-size: 14px;
        }
        .interface > header .account-actions {
            gap: 5px;
        }
    }
    @media (hover: none) {
        .edge {
            display: none;
        }
    }
`;
