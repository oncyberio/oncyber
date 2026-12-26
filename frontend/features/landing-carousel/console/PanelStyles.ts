import styled, { css } from "styled-components";
import { baseTokens as base, landingTokens, lobbyTokens } from "@styles/tokens";
import { consoleCreate as ui } from "@styles/tokens/consoleCreate";

const { space } = ui;
const { white, line } = base.color;
const secondary = landingTokens.console.secondary;

const common = css`
    h2 {
        font-weight: ${base.font.weight.medium};
        letter-spacing: -0.05em;
        line-height: 1.04;
        margin: 0;
        overflow-wrap: anywhere;
    }
    p {
        line-height: 1.5;
        color: ${ui.secondary};
        overflow-wrap: anywhere;
    }
    && :is(button, a):focus-visible {
        outline: ${base.focus.width}px solid ${white};
        outline-offset: ${base.focus.offsetLoose}px;
    }
    .plain {
        color: ${ui.secondary};
    }
    .plain:hover,
    .plain:focus-visible {
        color: ${white};
    }
    .thumbnail {
        display: grid;
        place-items: center;
        position: relative;
        width: 100%;
        aspect-ratio: 16/9;
        overflow: hidden;
        border-radius: var(--oc-radius-control);
        background: ${base.color.frame};
    }
    .thumbnail img {
        position: absolute;
        width: 100%;
        height: 100%;
        object-fit: cover;
        pointer-events: none;
    }
    .cover-placeholder svg {
        height: 2em;
    }
    .thumbnail + span {
        min-width: 0;
        max-width: 100%;
        text-align: left;
        font-weight: ${base.font.weight.medium};
        color: ${white};
    }
    .thumbnail + span bdi,
    small {
        display: block;
        white-space: nowrap;
        text-overflow: ellipsis;
        overflow: hidden;
    }
    small {
        font-size: 0.82em;
        font-weight: ${base.font.weight.regular};
        color: ${secondary};
        margin-top: 4px;
    }
`;

export const Grid = styled.section`
    ${common}
    flex:none;
    padding: ${space.panel}px var(--pad);
    .grid-head,
    .grid-links {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: ${space.medium}px;
    }
    h2 {
        font-size: ${ui.title};
    }
    /* As on every page of Create: the way back above, then the title. */
    .grid-head {
        flex-direction: column;
        align-items: flex-start;
        gap: ${space.small}px;
        margin-bottom: clamp(20px, 3.4vh, 40px);
    }
    .grid-head .plain {
        min-height: 40px;
    }
    .grid-links {
        margin-top: ${space.panel}px;
        justify-content: center;
        flex-wrap: wrap;
    }
    .collection {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(24%, 290px), 1fr));
        gap: ${space.panel}px ${space.medium}px;
    }
    .plain.entry {
        min-width: 0;
        flex-direction: column;
        align-items: stretch;
        justify-content: flex-start;
        font-size: 1.16em;
    }
    .entry:hover .thumbnail {
        outline: ${base.focus.width}px solid ${white};
        outline-offset: ${base.focus.offsetLoose}px;
    }
    @media (max-width: 1100px) {
        .collection {
            grid-template-columns: repeat(3, minmax(0, 1fr));
        }
    }
    [role="status"] {
        min-height: 38dvh;
    }
    @media (max-height: 660px) {
        padding-block: ${space.small}px ${space.medium}px;
        .grid-head {
            flex-direction: row;
            align-items: center;
            justify-content: flex-start;
            gap: ${space.medium}px;
            margin-bottom: ${space.medium}px;
        }
        h2 {
            font-size: clamp(24px, 7dvh, 42px);
        }
    }
    @media (max-width: 790px) {
        padding-block: ${space.small}px ${space.medium}px;
        h2 {
            font-size: clamp(22px, 4vw, 30px);
        }
        .collection {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: ${space.row}px 12px;
        }
        .plain.entry {
            font-size: 1em;
        }
    }
`;

export const Modal = styled.dialog`
    ${common}
    width:min(480px,94vw);
    padding: 0;
    margin: auto;
    max-height: 84dvh;
    border: 1px solid var(--oc-line-strong);
    background: ${ui.panel};
    color: ${white};
    border-radius: ${base.radius.panel}px;
    box-shadow: var(--oc-shadow);
    overflow: hidden;
    &::backdrop {
        background: ${ui.backdrop};
        backdrop-filter: blur(12px);
    }
    .body {
        position: relative;
        box-sizing: border-box;
        max-height: inherit;
        padding: ${space.panel}px;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
    }
    .plain.dismiss {
        position: absolute;
        top: 14px;
        right: 14px;
        width: 36px;
        height: 36px;
        z-index: 2;
        border-radius: 50%;
        background: ${landingTokens.console.glass};
        color: ${white};
    }
    .dismiss:hover {
        background: var(--oc-hover);
    }
    h2 {
        font-size: 2.15em;
    }
    .metadata {
        font-size: 0.93em;
        flex-wrap: wrap;
        margin-block: 0 12px;
    }
    .panel-actions,
    .result-status,
    dl > div {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: ${space.small}px;
    }
    .panel-actions {
        justify-content: flex-start;
        margin-top: ${space.large}px;
        flex-wrap: wrap;
    }
    .controls-heading {
        margin-inline-end: ${lobbyTokens.control.size}px;
    }
    .plain.saved-link {
        min-height: ${lobbyTokens.control.dockTouchSize}px;
    }
    .panel-actions button {
        font-size: 1em;
        letter-spacing: inherit;
    }
    .panel-actions .plain {
        margin-right: 1em;
    }
    .panel-actions button[aria-pressed="true"] {
        border-color: ${white};
        background: ${line.default};
    }
    .manual {
        margin-top: ${space.medium}px;
    }
    .manual,
    .manual input {
        display: block;
    }
    .manual input {
        width: 100%;
        margin-top: ${space.small}px;
        padding: ${space.small}px;
        font: inherit;
        color: inherit;
        border: 1px solid var(--oc-line-strong);
        border-radius: var(--oc-radius-inset);
        background: var(--oc-canvas);
    }
    dl > div {
        padding: 12px 0;
        border-top: 1px solid var(--oc-line-strong);
    }
    kbd {
        display: inline-block;
        border-radius: 0.4em;
        border: 1px solid ${line.hover};
        font: inherit;
        font-size: 0.86em;
        padding: 0.26em 0.55em;
    }
    /* The cover and the actions keep their place. Only the text scrolls. */
    &[data-console-dialog="details"] {
        --side: ${space.panel}px;
        .body {
            display: flex;
            flex-direction: column;
            padding: 0;
            overflow: hidden;
        }
        .wide {
            flex: none;
            border-radius: 0;
        }
        .reading {
            flex: 0 1 auto;
            min-height: 0;
            overflow-y: auto;
            overscroll-behavior: contain;
            scrollbar-width: thin;
            padding: ${space.large}px var(--side) 2px;
        }
        && .reading:focus-visible {
            outline: ${base.focus.width}px solid ${white};
            outline-offset: -4px;
        }
        .reading p {
            margin: 12px 0 0;
        }
        .panel-actions {
            flex: none;
            margin: 0;
            padding: ${space.row}px var(--side) var(--side);
        }
        .plain.library-link {
            margin: 0 0 0 4px;
            min-height: 40px;
        }
        /* Too short to stack: the cover goes beside the text. */
        @media (max-height: 620px) and (min-width: 600px) {
            &:not([data-reviews]) {
                --side: ${space.large}px;
                width: min(840px, 94vw);
                max-height: 90dvh;
                .body {
                    display: grid;
                    grid-template:
                        "cover reading" minmax(0, 1fr)
                        "cover actions" auto / minmax(0, 1fr) minmax(0, 1fr);
                    min-height: min(320px, 90dvh);
                }
                .wide {
                    grid-area: cover;
                    height: 100%;
                    aspect-ratio: auto;
                }
                .reading {
                    grid-area: reading;
                    align-self: center;
                    max-height: 100%;
                    box-sizing: border-box;
                    padding-right: 62px;
                }
                .panel-actions {
                    grid-area: actions;
                    padding-top: ${space.medium}px;
                }
                h2 {
                    font-size: 1.8em;
                }
            }
        }
        &[data-reviews] {
            width: min(532px, 94vw);
            .reading {
                padding: 0;
                scroll-padding-block: 72px 16px;
                overflow-wrap: anywhere;
            }
            .wide {
                aspect-ratio: 2.8;
                max-height: 22dvh;
            }
            .game-copy {
                padding: ${space.large}px var(--side) ${space.small}px;
            }
            /* Keep the game name and the close control together when
               long conversations scroll past the artwork. */
            .game-copy h2 {
                position: sticky;
                top: 0;
                z-index: 1;
                display: flex;
                align-items: center;
                min-height: 62px;
                margin: -10px calc(-1 * var(--side)) 0;
                padding: 0 64px 0 var(--side);
                background: ${ui.panel};
                pointer-events: none;
            }
            .game-copy h2 bdi {
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            .panel-actions {
                border-top: 1px solid ${line.default};
            }
            @media (max-height: 660px) {
                .game-copy {
                    padding-top: ${space.medium}px;
                }
                .panel-actions {
                    padding-block: ${space.medium}px;
                }
                .wide {
                    max-height: 15dvh;
                }
            }
            @media (max-height: 520px) {
                max-height: 94dvh;
                .wide {
                    display: none;
                }
                .plain.dismiss {
                    top: 6px;
                }
                .game-copy h2 {
                    min-height: 48px;
                    margin-block: -6px 0;
                    font-size: 1.6em;
                }
                .game-copy > .metadata {
                    padding-inline-end: 44px;
                }
            }
            @media (max-width: ${ui.phone}px) {
                width: 100%;
            }
        }
    }
    &[data-console-dialog="controls"] {
        .panel-actions {
            margin-top: ${space.medium}px;
        }
        .paired,
        .plain.bindings {
            display: flex;
            align-items: center;
            gap: ${space.small}px;
            margin-top: ${space.medium}px;
            color: ${base.color.paper};
        }
        .plain.bindings {
            width: 100%;
            justify-content: space-between;
            min-height: ${lobbyTokens.control.dockTouchSize}px;
            font-size: ${base.font.size.body}px;
        }
        @media (max-width: ${ui.phone}px) {
            .body {
                padding: ${space.medium}px;
            }
        }
    }
    &[data-console-dialog="search"] {
        margin: 12dvh auto auto;
        width: min(645px, 94vw);
        .body {
            padding: 0;
            display: flex;
            flex-direction: column;
            max-height: inherit;
        }
        .search-field,
        .search-filters,
        .result-status {
            flex: none;
        }
    }
    .search-field {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: ${space.row}px 62px ${space.row}px ${space.large}px;
        font-size: 1.22em;
        border-bottom: 1px solid var(--oc-line-strong);
    }
    .search-field input {
        color: inherit;
        font: inherit;
        width: 100%;
        min-width: 0;
        border: 0;
        padding: 0;
        background: none;
        appearance: none;
        letter-spacing: inherit;
    }
    .search-field input:focus {
        outline: none;
    }
    .search-field:focus-within {
        border-bottom-color: ${line.hover};
    }
    .search-field input::-webkit-search-cancel-button {
        display: none;
    }
    .search-field input::placeholder {
        color: ${secondary};
    }
    .search-filters {
        display: flex;
        align-items: center;
        gap: ${space.small}px;
        padding: ${space.medium}px ${space.large}px 6px;
        overflow-x: auto;
        scrollbar-width: none;
        scroll-padding-inline: ${space.medium}px;
    }
    .search-filters .plain {
        flex: none;
        border-radius: 999px;
        min-height: 34px;
        padding: 0 14px;
        color: ${base.color.ink};
        background: ${line.subtle};
        font-size: ${base.font.size.body}px;
        font-weight: ${base.font.weight.medium};
    }
    .search-filters .plain:hover {
        background: ${line.default};
    }
    .search-filters .plain[aria-pressed="true"] {
        color: ${base.color.paperInk};
        background: ${base.color.paper};
    }
    .results-list {
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scroll-padding-block: ${space.small}px;
        padding: 6px 14px max(${space.medium}px, env(safe-area-inset-bottom));
    }
    .result-status {
        padding: 0 ${space.large}px;
        color: ${secondary};
        font-size: 0.93em;
    }
    .plain.result {
        gap: ${space.medium}px;
        width: 100%;
        justify-content: flex-start;
        font-size: 1.08em;
        padding: 10px;
        border-radius: var(--oc-radius-control);
    }
    .result .thumbnail {
        width: 90px;
        flex: none;
        border-radius: var(--oc-radius-inset);
    }
    .result > svg {
        margin-left: auto;
        flex: none;
    }
    .result:hover,
    .result:focus-visible {
        background: ${line.subtle};
    }

    @media (max-width: ${ui.phone}px) {
        &,
        &[data-console-dialog="search"] {
            width: 100%;
            max-width: 100%;
        }
        margin: auto 0 0;
        max-height: 86dvh;
        border-radius: ${base.radius.panel}px ${base.radius.panel}px 0 0;
        .body {
            padding: ${space.large}px ${space.row}px
                max(${space.panel}px, env(safe-area-inset-bottom));
        }
        h2 {
            font-size: 1.9em;
        }
        &[data-console-dialog="details"] {
            --side: ${space.row}px;
            .panel-actions {
                padding-bottom: max(
                    ${space.large}px,
                    env(safe-area-inset-bottom)
                );
            }
        }
        &[data-console-dialog="search"] {
            margin: 0;
            border-radius: 0 0 ${base.radius.panel}px ${base.radius.panel}px;
        }
        .search-field {
            font-size: 16px;
            padding-left: ${space.medium}px;
        }
        .search-filters {
            gap: 4px;
            padding: 12px ${space.medium}px 6px;
        }
        .search-filters .plain {
            min-height: 38px;
            min-width: 38px;
            padding-inline: clamp(4px, calc(9vw - 25px), 12px);
            font-size: ${base.font.size.md}px;
        }
        .result-status {
            padding-inline: ${space.medium}px;
        }
        .results-list {
            padding-inline: 6px;
        }
        .plain.result {
            font-size: 1em;
            gap: 12px;
        }
        .result .thumbnail {
            width: 72px;
        }
    }
`;
