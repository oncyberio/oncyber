import styled from "styled-components";
import { portraitStage } from "./display";
import { baseTokens as base, landingTokens } from "@styles/tokens";
import { consoleCreate as create } from "@styles/tokens/consoleCreate";

const { space } = create;
const ring = `${base.focus.width}px solid ${base.color.white}`;

const ui = landingTokens.console;

export const ChoiceStage = styled.section`
    width: min(65vw, 1320px);
    margin: auto var(--pad) 0;
    padding-block: 10px;
    flex: none;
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
            margin-bottom: ${space.medium}px;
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

export const CreatePanel = styled.section`
    flex: none;
    width: min(1030px, 78vw);
    max-width: calc(100% - 2 * var(--pad));
    margin: auto;
    padding-block: clamp(16px, 2.6vh, 30px);
    color: ${base.color.white};

    h2,
    h3,
    p {
        margin: 0;
        font: inherit;
    }
    h2,
    h3 {
        font-weight: ${base.font.weight.medium};
        line-height: 1.03;
    }
    h2 {
        font-size: ${create.title};
        letter-spacing: -0.055em;
        text-align: center;
        margin-bottom: clamp(25px, 5.5vh, 65px);
    }
    p {
        color: ${create.secondary};
        line-height: 1.5;
        text-wrap: pretty;
    }
    button,
    a {
        cursor: pointer;
        touch-action: manipulation;
    }
    .quiet,
    .card {
        display: inline-flex;
        align-items: center;
        border: 0;
        padding: 0;
        background: none;
        color: inherit;
        font: inherit;
        letter-spacing: inherit;
    }
    .quiet {
        gap: 0.5em;
        border-radius: ${base.radius.inset}px;
        white-space: nowrap;
        color: ${create.secondary};
        transition: color var(--oc-standard);
    }
    .quiet:hover {
        color: ${base.color.white};
    }
    && :is(button, a, textarea):focus-visible {
        outline: ${ring};
        outline-offset: ${base.focus.offsetLoose}px;
    }

    .card {
        flex-direction: column;
        align-items: stretch;
        border: 1px solid var(--oc-line-strong);
        background: ${create.card};
        text-align: left;
        overflow: hidden;
        border-radius: var(--oc-radius-card);
        transition: border-color var(--oc-standard),
            background var(--oc-standard);
    }
    .card:hover {
        background-color: ${create.hover};
        border-color: ${base.color.line.selected};
    }
    .card img {
        object-fit: cover;
        display: block;
        width: 100%;
        pointer-events: none;
    }
    .setting,
    .actions,
    .actions > div,
    .setting > div {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: ${space.medium}px;
    }
    &.setup {
        width: min(800px, 100%);
    }
    &.setup h2 {
        margin: ${space.row}px 0 13px;
        text-align: left;
    }
    .starters {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        margin: ${space.panel}px auto ${space.row}px;
        gap: ${space.medium}px;
    }
    .starter {
        border-radius: ${base.radius.card}px;
        font-weight: ${base.font.weight.medium};
    }
    .starter[aria-pressed="true"] {
        outline: ${ring};
        outline-offset: ${base.focus.offsetLoose}px;
    }
    .starter[aria-pressed="true"]:focus-visible {
        border-color: ${base.color.white};
    }
    .starter img {
        aspect-ratio: 2.04;
    }
    .starter span {
        padding: ${space.medium}px;
    }
    .setting {
        padding-block: ${space.row}px;
        border-bottom: 1px solid var(--oc-line-strong);
    }
    .setting h3 {
        font-size: 1.1em;
        letter-spacing: -0.02em;
    }
    .setting > div {
        gap: ${space.small}px;
        flex-wrap: wrap;
        justify-content: flex-start;
    }
    .chip {
        font: inherit;
        padding: 0.7em 1.08em;
        color: ${create.secondary};
        background: ${base.color.line.faint};
        border-color: var(--oc-line-strong);
    }
    .chip[aria-pressed="true"] {
        color: ${base.color.white};
        border-color: currentColor;
        background: var(--oc-line-strong);
    }
    .actions {
        margin-top: ${space.large}px;
        flex-wrap: wrap;
    }
    .actions > div {
        flex-wrap: wrap;
        gap: ${space.row}px;
    }
    .copy {
        font-size: inherit;
        padding: 0 1.55em;
        min-height: 48px;
    }
    dialog h3 {
        font-size: 2em;
        letter-spacing: -0.045em;
        padding-right: ${space.panel}px;
    }
    dialog p {
        margin-block: ${space.medium}px;
    }
    /* In a short window the prompt scrolls, and Copy stays in view. */
    dialog .body {
        display: flex;
        flex-direction: column;
        > * {
            flex: none;
        }
        > textarea {
            flex: 0 1 auto;
            min-height: 84px;
        }
    }
    textarea {
        width: 100%;
        display: block;
        padding: ${space.medium}px;
        border-radius: var(--oc-radius-control);
        border: 1px solid var(--oc-line-strong);
        background: var(--oc-canvas);
        color: inherit;
        font: inherit;
        font-size: max(16px, 1em);
        line-height: 1.5;
        resize: vertical;
        user-select: text;
    }

    @media (max-width: ${create.phone}px) {
        padding-block: ${space.medium}px;
        h2 {
            font-size: ${create.mobileTitle};
        }
        .starters {
            gap: 9px;
            margin: ${space.large}px auto ${space.small}px;
        }
        .starter {
            border-radius: var(--oc-radius-control);
        }
        .starter img {
            aspect-ratio: 1.3;
        }
        .starter span {
            padding: ${space.small}px 2px;
            font-size: ${base.font.size.md}px;
            text-align: center;
        }
        .setting {
            flex-direction: column;
            align-items: flex-start;
            gap: 12px;
            padding-block: ${space.medium}px;
        }
        .setting > div {
            gap: 5px;
        }
        .chip {
            padding: 0.65em 0.8em;
            font-size: ${base.font.size.body}px;
        }
    }
    /* Leave room for the brief actions above the console footer. */
    @media (max-height: 850px) {
        padding-block: ${space.small}px;
        &.setup h2 {
            margin-block: ${space.small}px;
        }
        .starters {
            margin-block: ${space.medium}px ${space.small}px;
        }
        .starter img {
            max-height: 12dvh;
        }
        .starter span,
        .setting {
            padding-block: ${space.small}px;
        }
        &.setup > .actions {
            margin-top: ${space.medium}px;
        }
    }
    @media (max-height: 620px) {
        .starter img {
            display: none;
        }
        .starter {
            min-height: 44px;
            justify-content: center;
        }
        .setting {
            gap: ${space.small}px;
        }
        &.setup > .actions {
            margin-top: ${space.small}px;
        }
    }
    /* The options can be longer than a small phone. Keep Copy in reach. */
    @media (max-width: ${create.phone}px) and (min-height: 511px) {
        &.setup > .actions {
            display: contents;
            > div {
                position: sticky;
                bottom: 0;
                justify-content: flex-start;
                margin: ${space.small}px calc(-1 * var(--pad)) 0;
                padding: 14px var(--pad) 16px;
                background: ${create.stickyShade};
            }
            > .quiet {
                margin-top: ${space.small}px;
            }
        }
    }
    /* Place the brief beside its options on a landscape phone. */
    @media (max-height: 510px) and (min-width: 540px) {
        &.setup {
            display: grid;
            grid-template-columns: 1fr minmax(0, 2fr);
            grid-auto-flow: dense;
            column-gap: ${space.medium}px;
            align-items: center;
            padding-block: 4px;
        }
        & > .quiet,
        & > h2,
        & > p {
            grid-column: 1;
        }
        &.setup h2 {
            font-size: clamp(25px, 4vw, 38px);
            margin: 0;
        }
        .starters {
            grid-column: 2;
            grid-row: 1;
            margin: 0;
            gap: ${space.small}px;
        }
        .starter span {
            padding-inline: 2px;
            text-align: center;
            font-size: ${base.font.size.md}px;
        }
        .setting {
            flex-direction: row;
            align-items: center;
            grid-column: 2;
            padding-block: 4px;
        }
        .setting > div {
            gap: 5px;
        }
        .setting h3 {
            font-size: ${base.font.size.body}px;
        }
        .chip {
            padding: 0.65em;
            font-size: ${base.font.size.md}px;
        }
        &.setup > .actions {
            grid-column: 1 / -1;
            margin-top: 4px;
        }
    }
`;

export const CloudFrame = styled.section`
    width: min(75vw, 1900px);
    height: calc(100% - 18px);
    margin: auto;
    position: relative;
    flex: none;
    background: ${create.panel} url(/console-home/wonder-pier.webp) center /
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
