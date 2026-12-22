import styled from "styled-components";
import { studioFoundation } from "@features/studio/styles/foundation";
import {
    studioAction,
    studioField,
    studioHeading,
    studioPanel,
} from "@features/studio/styles/primitives";
import { baseTokens as base, studioTokens as studio } from "@styles/tokens";

export const Editor = styled.div`
    ${studioFoundation}
    position:fixed;
    inset: 0;
    height: 100dvh;
    display: flex;
    flex-direction: column;
    background: var(--studio-bg);
    isolation: isolate;
    * {
        box-sizing: border-box;
    }
    header,
    .cluster,
    .row,
    nav,
    .top,
    .bottom,
    .palette,
    small {
        display: flex;
        align-items: center;
    }
    header,
    .row,
    .top,
    .bottom {
        justify-content: space-between;
    }
    header {
        height: 64px;
        flex-shrink: 0;
        padding: 0 18px;
        gap: 8px;
        border-bottom: var(--panel-border);
        background: var(--studio-panel);
    }
    .cluster {
        gap: 8px;
        min-width: 0;
    }
    .row {
        gap: 8px;
    }
    .actions,
    svg {
        flex-shrink: 0;
    }
    strong {
        font-weight: ${base.font.weight.medium};
    }
    a {
        display: inline-flex;
        color: inherit;
        text-decoration: none;
    }
    .divider {
        background: var(--studio-line-strong);
        height: 20px;
        width: 1px;
        margin: 0 6px;
    }
    .tool {
        ${studioAction} min-width:36px;
        min-height: 36px;
        padding: 8px;
        gap: 7px;
    }
    .tool[aria-pressed="true"] {
        background: var(--studio-selected);
        color: var(--studio-ink);
    }
    .project {
        font: var(--studio-font-heading);
        min-width: 0;
    }
    .project strong {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .project svg,
    .muted,
    small,
    p {
        color: var(--studio-muted);
    }
    .muted,
    .small {
        font-size: ${base.font.size.sm}px;
    }
    .saveStatus {
        white-space: nowrap;
    }
    small {
        gap: 6px;
        font: var(--studio-font-label);
    }
    h2 {
        ${studioHeading}
    }
    p {
        margin: 0;
        line-height: 1.55;
        text-wrap: pretty;
    }
    main {
        min-height: 0;
        flex: 1;
        display: flex;
    }
    aside {
        display: flex;
        flex-direction: column;
        width: ${studio.layout.inspectorWidth}px;
        background: var(--studio-panel);
        border-right: var(--panel-border);
    }
    nav {
        gap: 4px;
        padding: 14px 16px 0;
    }
    nav .tool {
        flex: 1;
        color: var(--studio-secondary);
    }
    nav .tool[aria-pressed="true"] {
        background: var(--studio-hover);
    }
    .scroll {
        flex: 1;
        overflow: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        padding: 18px;
    }
    .themes {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 8px;
    }
    .themes button.tool {
        display: flex;
        flex-direction: column;
        overflow: hidden;
        padding: 0 0 8px;
        background: var(--studio-surface);
        gap: 8px;
        font: var(--studio-font-body);
    }
    .themes img {
        width: 100%;
        aspect-ratio: 1.45;
        display: block;
        object-fit: cover;
    }
    .themes .tool:hover img {
        filter: brightness(1.1);
    }
    .starters {
        padding-bottom: 22px;
        margin-bottom: 22px;
        border-bottom: var(--panel-border);
    }
    .starters .row {
        margin-bottom: 8px;
    }
    .thread {
        display: grid;
        gap: 12px;
        font-size: ${base.font.size.body}px;
    }
    .thread p {
        color: var(--studio-secondary);
    }
    .suggestions {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 8px;
        padding-top: 6px;
    }
    .suggestions .tool {
        border: var(--panel-border);
        padding: 8px 12px;
        border-radius: ${base.radius.card}px;
        color: var(--studio-secondary);
        text-align: left;
    }
    .suggestions svg {
        color: var(--studio-muted);
    }
    .exchange {
        display: grid;
        gap: 6px;
        overflow-wrap: anywhere;
    }
    .exchange > div {
        padding: 10px 13px;
        background: var(--studio-hover);
        border-radius: var(--studio-radius-card);
        justify-self: end;
        max-width: 93%;
        line-height: 1.5;
    }
    .exchange small svg,
    .cost > svg {
        color: ${base.color.selectionStart};
    }
    .composer {
        ${studioPanel} margin:8px 16px 0;
        padding: 12px;
        background: var(--studio-surface);
        border-color: var(--studio-line-strong);
    }
    .composer:focus-within {
        border-color: var(--studio-muted);
    }
    .composer textarea {
        display: block;
        background: transparent;
        color: var(--studio-ink);
        width: 100%;
        padding: 2px;
        border: none;
        outline: none;
        resize: none;
        font: var(--studio-font-body);
        font-size: ${base.font.size.body}px;
    }
    .composer textarea::placeholder {
        color: var(--studio-muted);
    }
    .composer button {
        min-height: 34px;
        width: 34px;
        padding: 0;
    }
    .creditBar {
        justify-content: space-between;
        margin: var(--studio-grid-gap) var(--studio-panel-padding) 0;
        background: var(--studio-surface);
        font-size: ${studio.font.size.sm}px;
    }
    .creditBar strong {
        font: var(--studio-font-numeric);
    }
    .creditBar .cluster:last-child {
        color: var(--studio-secondary);
    }
    .creditBar + .aiBudget {
        margin-top: 0;
    }
    .aiBudget {
        margin: 10px 20px 0;
        flex-wrap: wrap;
        color: var(--studio-secondary);
    }
    .aiBudget span {
        font: var(--studio-font-numeric);
    }
    .cost {
        margin: 4px 12px 8px;
        font-size: ${base.font.size.sm}px;
        color: var(--studio-secondary);
    }
    .cost span {
        margin-left: auto;
        font: var(--studio-font-numeric);
        color: var(--studio-muted);
    }
    .addGrid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 6px;
        margin: 12px 0 22px;
    }
    .addGrid .tool {
        background: var(--studio-surface);
        justify-content: start;
    }
    .list {
        width: 100%;
        justify-content: space-between;
        text-align: left;
        overflow-wrap: anywhere;
        min-height: 40px;
    }
    .revision {
        border-top: var(--panel-border);
        margin-top: 14px;
        padding-top: 10px;
        overflow-wrap: anywhere;
    }
    .revision strong {
        display: block;
        margin: 6px 0;
    }
    .preview {
        position: relative;
        flex: 1;
        min-width: 0;
        min-height: 0;
        overflow: hidden;
        background: var(--studio-inset);
    }
    .preview canvas {
        display: block;
        width: 100%;
        height: 100%;
        touch-action: none;
        cursor: grab;
        outline-offset: -3px;
    }
    .preview canvas:active {
        cursor: grabbing;
    }
    .top,
    .bottom {
        position: absolute;
        left: 16px;
        right: 16px;
        pointer-events: none;
        gap: 8px;
    }
    .top {
        top: 16px;
    }
    .bottom {
        bottom: 16px;
    }
    .surface {
        ${studioPanel} pointer-events:auto;
        padding: 4px;
        border-radius: var(--studio-radius-card);
        gap: 3px;
        background: var(--studio-panel);
    }
    .surface.tool {
        padding: 8px;
    }
    .zoom .tool {
        font-size: 18px;
    }
    .bottom > .cluster {
        pointer-events: auto;
    }
    .surface .tool {
        color: var(--studio-secondary);
        min-height: 34px;
        min-width: 34px;
    }
    .surface .tool[aria-pressed="true"] {
        background: var(--studio-selected);
    }
    .surface.help {
        padding: 9px 12px;
        color: var(--studio-secondary);
        font: var(--studio-font-label);
        line-height: 18px;
    }
    .inspector {
        position: absolute;
        top: 74px;
        right: 16px;
        padding: 8px 12px 12px;
        width: 238px;
        max-height: calc(100% - 88px);
        overflow: auto;
        z-index: 1;
    }
    fieldset {
        border: 0;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 10px;
    }
    .palette {
        padding: 6px 2px;
    }
    .palette button {
        width: 24px;
        height: 24px;
        border-radius: 50%;
        cursor: pointer;
        border: 0;
    }
    .palette button[aria-pressed="true"] {
        outline: 1px solid var(--studio-ink);
        outline-offset: 2px;
    }
    .notice {
        ${studioPanel} padding:10px 14px;
        font-weight: 400;
        max-width: 100%;
        overflow-wrap: anywhere;
    }
    .preview > .notice {
        position: absolute;
        z-index: 2;
        bottom: 68px;
        left: 16px;
        max-width: min(410px, calc(100% - 32px));
    }
    dialog {
        ${studioPanel} padding:0;
        max-height: 85dvh;
        width: min(404px, 92vw);
        margin: auto;
        position: fixed;
        inset: 0;
    }
    dialog::backdrop {
        background: ${base.color.black}99;
    }
    dialog section,
    dialog form {
        display: grid;
        gap: 16px;
    }
    dialog section {
        padding: 20px;
    }
    dialog input:not([hidden]) {
        ${studioField}
    }
    dialog p {
        color: var(--studio-secondary);
    }
    .creditDialog {
        overflow: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
    }
    .creditDialog section {
        grid-template-columns: minmax(0, 1fr);
        gap: ${studio.space.sectionGap}px;
        overflow-wrap: anywhere;
    }
    .creditDialog .notice {
        position: sticky;
        bottom: 0;
    }
    .creditDialog .packs {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: var(--studio-grid-gap);
    }
    .creditDialog .packs .tool {
        padding-inline: 0;
        border: var(--panel-border);
    }
    .creditDialog .packs .tool[aria-pressed="true"] {
        border-color: var(--studio-ink);
    }
    .creditDialog .creditDetails,
    .creditDialog .creditSummary,
    .creditDialog .creditBalance {
        display: grid;
        gap: var(--studio-grid-gap);
        background: var(--studio-surface);
        border-radius: var(--studio-radius-card);
        padding: var(--studio-panel-padding);
    }
    .creditDialog .creditSummary {
        background: var(--studio-inset);
    }
    .creditSummary strong,
    .creditBalance strong {
        text-align: right;
        font-variant-numeric: tabular-nums;
    }
    .creditDialog .creditSummary .row:last-child {
        border-top: var(--panel-border);
        padding-top: var(--studio-grid-gap);
    }
    .creditDetails span {
        font: var(--studio-font-numeric);
        user-select: text;
    }
    .creditDetails .tool {
        border: 1px solid var(--studio-line-strong);
    }
    .creditDetails p {
        font-size: ${studio.font.size.sm}px;
    }
    .creditDialog summary {
        cursor: pointer;
        padding-block: var(--studio-grid-gap);
    }
    .mobile {
        display: none;
    }
    @media (max-width: 890px) {
        .saveStatus {
            display: none;
        }
        aside {
            width: 308px;
        }
    }
    @media (max-width: 740px) {
        header {
            height: 55px;
            padding: 0 10px;
        }
        header img {
            width: 28px;
            height: 18px;
        }
        .desktop,
        .divider,
        .project svg:first-child {
            display: none;
        }
        .mobile {
            display: inline-flex;
        }
        nav .tool.mobile {
            flex: none;
        }
        main {
            flex-direction: column-reverse;
        }
        aside {
            width: 100%;
            height: 48%;
            border: 0;
            min-height: 215px;
        }
        .preview {
            flex: 1;
        }
        main.expanded aside {
            display: none;
        }
        nav {
            padding: 6px 12px 0;
        }
        .scroll {
            padding: 10px 16px;
        }
        .themes img {
            aspect-ratio: 2.2;
        }
        .starters {
            margin: 0 0 10px;
            padding-bottom: 12px;
        }
        .composer {
            margin: 4px 12px 0;
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 5px 8px;
        }
        .composer textarea {
            height: 42px;
            line-height: 20px;
            font-size: 16px;
        }
        .hasCredits {
            min-height: min(57dvh, 300px);
        }
        .creditBar {
            margin: var(--studio-grid-gap) ${studio.space.sectionGap}px 0;
        }
        .creditDialog section {
            padding: var(--studio-panel-padding);
        }
        .composer small {
            display: none;
        }
        .aiBudget {
            margin: 6px 16px 0;
        }
        .cost {
            min-height: 32px;
            margin: 0 12px;
            padding: 2px 4px;
        }
        .cluster {
            gap: 3px;
        }
        .project {
            font: var(--studio-font-action);
            padding: 4px;
        }
        .top,
        .bottom {
            left: 8px;
            right: 8px;
        }
        .top {
            top: 8px;
        }
        .bottom {
            bottom: 8px;
        }
        .surface .tool {
            min-height: 36px;
            min-width: 34px;
            padding: 6px;
        }
        .inspector {
            right: 8px;
            top: auto;
            bottom: 60px;
            max-height: calc(100% - 120px);
        }
        .inspector .tool {
            min-height: 40px;
        }
        .palette button {
            height: 28px;
            width: 28px;
        }
        .surface.help {
            font-size: 11px;
        }
        @media (max-height: 520px) {
            aside {
                height: 52%;
                min-height: 0;
            }
            .hasCredits {
                min-height: 0;
                height: min(70%, 250px);
                overflow: auto;
            }
            .hasCredits .scroll {
                flex: 1 0 48px;
            }
            .cost {
                display: none;
            }
            .bottom .help {
                display: none;
            }
        }
    }
`;
