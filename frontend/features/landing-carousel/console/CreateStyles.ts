import styled from "styled-components";
import { portraitStage } from "./display";
import { baseTokens as base, landingTokens } from "@styles/tokens";
import { consoleCreate as create } from "@styles/tokens/consoleCreate";

const ring = `${base.focus.width}px solid ${base.color.white}`;

const ui = landingTokens.console;

export const ChoiceStage = styled.section`
    width: min(65vw, 1320px);
    margin: auto var(--pad) 0;
    padding-block: 10px;
    flex: none;
    &[inert] {
        pointer-events: none;
        will-change: opacity;
    }
    .intro {
        margin-bottom: clamp(24px, 9dvh, 130px);
        text-shadow: ${ui.textShadow};
    }
    h2 {
        margin: 0 0 0 -0.04em;
        font-size: min(5.35vw, 8.2dvh);
        font-weight: ${base.font.weight.medium};
        line-height: 1.02;
        letter-spacing: -0.055em;
    }
    p {
        margin: 0.8em 0 0;
        color: ${ui.detail};
        font-size: clamp(15px, 1.26vw, 24px);
        text-wrap: pretty;
    }
    .choices {
        display: grid;
        grid-auto-flow: column;
        grid-auto-columns: minmax(0, 1fr);
        gap: var(--gap);
    }
    .choice {
        display: flex;
        position: relative;
        flex-direction: column;
        justify-content: flex-end;
        gap: 0.22em;
        border-radius: var(--tile-radius);
        border: 0;
        padding: 0.68em 0.78em;
        height: clamp(96px, min(14vw, 22dvh), 300px);
        background: ${create.gameArt};
        color: inherit;
        cursor: pointer;
        isolation: isolate;
        overflow: hidden;
        box-shadow: ${ui.tileShadow};
        font: inherit;
        font-size: clamp(18px, 1.85vw, 36px);
        line-height: 1.05;
        text-align: left;
        text-decoration: none;
    }
    .choice img,
    .choice::after {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        z-index: -1;
        pointer-events: none;
    }
    .choice[data-game] img {
        object-position: 55% 12%;
    }
    .choice::after {
        content: "";
        box-shadow: ${ui.tileEdge};
        border-radius: inherit;
        background: linear-gradient(transparent 12%, ${base.color.black}e);
    }
    .choice span {
        display: flex;
        align-items: center;
        justify-content: space-between;
        width: 100%;
        gap: 0.3em;
        letter-spacing: -0.035em;
        font-weight: ${base.font.weight.medium};
    }
    .choice small {
        color: ${ui.detail};
        font-size: clamp(${base.font.size.sm}px, 0.62em, 20px);
        line-height: 1.2;
        text-wrap: balance;
    }
    .choice svg {
        width: 0.85em;
        height: 0.85em;
        flex: none;
    }
    .choice[data-preview],
    .choice:focus-visible,
    .quiet:focus-visible {
        outline: ${ring};
        outline-offset: ${base.focus.offsetLoose}px;
    }
    @media (prefers-reduced-motion: no-preference) {
        .choice img {
            transition: scale ${create.zoom}ms var(--oc-ease);
        }
        .choice[data-preview] img {
            scale: 1.045;
        }
    }
    .destinations {
        display: flex;
        align-items: center;
        gap: 2em;
        margin-top: 1em;
    }
    .quiet {
        font: inherit;
        letter-spacing: inherit;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 0.5em;
        min-height: 40px;
        color: ${ui.detail};
        background: none;
        border: none;
        padding: 0;
        text-decoration: none;
    }
    .quiet:hover {
        color: ${base.color.white};
    }
    .quiet svg {
        width: 1em;
        height: 1em;
    }
    @media ${portraitStage} {
        width: calc(100% - 2 * var(--pad));
        padding-bottom: 0;
        .intro {
            margin-bottom: 2.5dvh;
        }
        h2 {
            font-size: min(8.6vw, 5.3dvh);
        }
        p {
            font-size: clamp(13px, 3.7vw, 18px);
            min-height: 2.56em;
            margin-top: 0.55em;
        }
        .choices {
            gap: clamp(12px, 3.5vw, 24px);
        }
        .choice {
            height: min(34vw, 14.5dvh);
            font-size: clamp(14px, 4.4vw, 24px);
            padding: 0.55em;
        }
        .choice svg {
            display: none;
        }
        .destinations {
            font-size: clamp(12px, 3.6vw, 18px);
            gap: 1.5em;
            margin-top: 1.4dvh;
        }
    }
    @media (max-height: 650px) {
        .choice {
            height: max(80px, 12dvh);
            font-size: clamp(14px, 2.1vw, 21px);
        }
        .intro {
            margin-bottom: ${create.space.medium}px;
        }
        p {
            margin-top: 0.5em;
        }
        .destinations {
            margin-top: 6px;
        }
        .quiet {
            min-height: 32px;
        }
    }
    @media (max-height: 510px) and (min-width: 540px) {
        padding: 0;
        .choice {
            height: max(72px, 22dvh);
        }
        p,
        .destinations {
            font-size: 13px;
        }
    }
`;

export const CloudFrame = styled.section`
    width: min(75vw, 1900px);
    height: calc(100% - 18px);
    margin: auto;
    position: relative;
    flex: none;
    background: ${create.panel} url(/console-home/empty-grid.webp) center /
        cover;
    outline: ${ring};
    outline-offset: ${base.focus.offsetLoose}px;
    border-radius: var(--tile-radius);
    transform-origin: top left;
    box-shadow: ${ui.tileShadow};
    overflow: hidden;
    @media (max-width: 1100px) {
        width: calc(100% - 2 * var(--pad));
    }
`;
