import styled from "styled-components";
import { baseTokens as base } from "@styles/tokens";
import { consoleCreate as create } from "@styles/tokens/consoleCreate";

const { space } = create;
const ring = `${base.focus.width}px solid ${base.color.white}`;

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

    .choices,
    .starters {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: ${space.large}px;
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
    .choice:only-child {
        grid-column: 1 / -1;
        justify-self: center;
        width: min(100%, 500px);
    }
    .art {
        position: relative;
        overflow: hidden;
        aspect-ratio: 1.61;
        background: ${create.gameArt};
    }
    .card img {
        object-fit: cover;
        display: block;
        width: 100%;
        pointer-events: none;
    }
    .choice:first-child:not(:only-child) img {
        object-fit: contain;
        transform: translateY(5%) scale(1.07);
        transform-origin: center top;
    }
    @media (prefers-reduced-motion: no-preference) {
        .art img {
            transition: scale ${create.zoom}ms var(--oc-ease);
        }
        .choice:hover img {
            scale: 1.03;
        }
    }
    .caption,
    .destinations,
    .setting,
    .actions,
    .actions > div,
    .setting > div {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: ${space.medium}px;
    }
    .caption {
        flex: 1;
        padding: clamp(20px, 2.1vw, 36px);
        color: ${create.secondary};
    }
    .caption strong {
        display: block;
        color: ${base.color.white};
        font-size: ${create.cardTitle};
        font-weight: ${base.font.weight.medium};
        letter-spacing: -0.045em;
        line-height: 1.1;
        margin-bottom: ${space.small}px;
    }
    .caption svg {
        width: 45px;
        height: 45px;
        padding: 11px;
        flex: none;
        border-radius: 50%;
        background: ${base.color.white};
        color: var(--oc-panel);
    }
    .destinations {
        justify-content: center;
        margin-top: clamp(26px, 4.6vh, 68px);
        gap: 2.2em;
    }

    &.setup {
        width: min(800px, 100%);
    }
    &.setup h2 {
        margin: ${space.row}px 0 13px;
        text-align: left;
    }
    .starters {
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

    @media (min-width: 1800px) {
        width: min(1240px, 84vw);
    }
    @media (max-width: 1100px) {
        width: 100%;
    }
    @media (max-width: 790px) {
        padding-block: ${space.medium}px;
        .choices,
        .caption {
            gap: ${space.small}px;
        }
        .caption {
            padding: ${space.medium}px;
        }
        .caption strong {
            font-size: 25px;
        }
        .caption svg {
            width: 34px;
            height: 34px;
            padding: 7px;
        }
    }
    @media (max-width: ${create.phone}px) {
        h2 {
            font-size: ${create.mobileTitle};
            margin-bottom: ${space.row}px;
            text-align: left;
        }
        .choices {
            grid-template-columns: 1fr;
            gap: ${space.medium}px;
        }
        .art {
            aspect-ratio: auto;
            height: clamp(112px, 18.6svh, 190px);
        }
        .caption {
            font-size: ${base.font.size.body}px;
        }
        .caption strong {
            font-size: 23px;
            margin-bottom: 3px;
        }
        .destinations {
            font-size: ${base.font.size.body}px;
            margin-top: ${space.row}px;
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
        .setting,
        &.setup > .actions {
            flex-direction: column;
            align-items: flex-start;
            gap: 12px;
        }
        .setting {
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
`;
