import styled from "styled-components";
import { actionTokens, baseTokens, landingTokens } from "@styles/tokens";
import { consoleCreate } from "@styles/tokens/consoleCreate";

const { color, font, radius, focus } = baseTokens;
const { secondary, detail, star, type } = landingTokens.console;
const { space } = consoleCreate;
const { panel } = type;

export const Reviews = styled.section`
    margin-top: ${space.large}px;
    border-top: 1px solid ${color.line.default};
    padding: ${space.row}px 0 ${space.small}px;
    font: ${font.weight.regular} ${panel.reading}px / 1.4 var(--oc-font);
    letter-spacing: ${panel.cardTracking};
    color: ${color.ink};
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
    .review-heading,
    .review-picker,
    .review-actions,
    .review-sort,
    .review-remove,
    [role="alert"] {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: ${space.small}px ${space.medium}px;
    }
    .review-heading,
    .review-picker,
    [role="alert"] {
        justify-content: space-between;
    }
    h3 {
        margin: 0;
        font-size: ${panel.title};
        font-weight: ${font.weight.medium};
        letter-spacing: ${panel.titleTracking};
    }
    && .plain {
        gap: 0.3em;
        color: ${secondary};
        font-weight: ${font.weight.medium};
        min-height: ${space.panel}px;
        &:is(
                :hover,
                :focus-visible,
                [aria-pressed="true"],
                [aria-expanded="true"]
            ) {
            color: ${color.white};
        }
        &:disabled,
        &[aria-disabled="true"] {
            opacity: ${actionTokens.state.disabledOpacity};
        }
    }
    /* Real scores use warm stars. The interactive preview is confined to the form. */
    [role="img"],
    && .review-picker .plain {
        color: ${star};
    }
    .review-breakdown {
        display: grid;
        grid-template-columns: minmax(96px, 1fr) minmax(0, 2fr);
        align-items: center;
        gap: ${space.large}px;
        padding: ${space.medium}px 0;
        color: ${secondary};
        font-size: ${font.size.md}px;
    }
    .review-average {
        display: grid;
        justify-items: start;
        gap: ${space.small / 2}px;
        strong {
            color: ${color.white};
            font-weight: ${font.weight.medium};
            font-size: ${consoleCreate.mobileTitle};
            line-height: 1;
            letter-spacing: -0.045em;
        }
    }
    .review-histogram {
        display: grid;
        grid-template-columns: auto auto minmax(0, 1fr) auto;
        align-items: center;
        gap: 0 ${space.small / 2}px;
        font-size: ${font.size.sm}px;
        text-align: end;
        > div {
            display: contents;
        }
    }
    .review-track {
        margin: 0 ${space.small / 2}px;
        height: ${space.small - 2}px;
        border-radius: ${actionTokens.radius.pill}px;
        background: ${color.line.default};
        span {
            display: block;
            height: 100%;
            border-radius: inherit;
            background: ${star};
        }
    }
    .review-composer {
        display: grid;
        gap: ${space.small}px;
        margin-block: ${space.small}px ${space.medium}px;
    }
    .review-picker {
        font-weight: ${font.weight.medium};
        [role="radiogroup"] {
            display: flex;
        }
        .plain {
            width: ${space.panel}px;
            min-height: ${actionTokens.size.minHeight}px;
            border-radius: ${radius.inset}px;
        }
    }
    textarea {
        width: 100%;
        min-width: 0;
        box-sizing: border-box;
        padding: ${space.small}px ${space.medium}px;
        border: 1px solid ${color.line.strong};
        border-radius: ${radius.control}px;
        background: ${color.line.faint};
        color: inherit;
        font: inherit;
        font-size: ${panel.cardTitle}px;
        resize: vertical;
        &::placeholder {
            color: ${secondary};
        }
        &:focus {
            outline: ${focus.width}px solid ${color.white};
            outline-offset: ${focus.offset}px;
        }
    }
    .review-composer .review-actions {
        justify-content: flex-end;
        > span {
            margin-right: auto;
            font-size: ${font.size.sm}px;
        }
    }
    .review-sort {
        gap: ${space.small}px;
        font-size: ${font.size.md}px;
        margin: ${space.small}px 0 ${space.medium}px;
        .plain {
            padding-inline: ${space.medium}px;
            border-radius: ${actionTokens.radius.pill}px;
            background: ${color.line.subtle};
        }
        .plain[aria-pressed="true"] {
            background: ${color.paper};
            color: ${color.paperInk};
        }
    }
    .player-review {
        border-top: 1px solid ${color.line.default};
        padding: ${space.medium}px 0 ${space.small}px;
    }
    .review-byline {
        display: grid;
        align-items: center;
        grid-template-columns: auto minmax(0, 1fr) auto;
        gap: ${actionTokens.size.gap}px;
        time {
            display: block;
            font-size: ${font.size.sm}px;
            color: ${secondary};
        }
    }
    .review-name {
        display: flex;
        align-items: center;
        gap: ${space.small}px;
        font-weight: ${font.weight.medium};
        bdi {
            text-overflow: ellipsis;
            white-space: nowrap;
            overflow: hidden;
        }
        span {
            color: ${secondary};
            font-size: ${font.size.sm}px;
        }
    }
    .review-portrait {
        position: relative;
        display: grid;
        place-items: center;
        width: ${space.panel}px;
        height: ${space.panel}px;
        border-radius: 50%;
        overflow: hidden;
        color: ${secondary};
        background: ${color.line.subtle};
        img {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            object-fit: cover;
        }
    }
    .review-text {
        margin: ${space.small}px 0;
        color: ${detail};
        line-height: 1.5;
        white-space: pre-wrap;
    }
    .review-actions,
    .review-remove {
        font-size: ${font.size.md}px;
        color: ${secondary};
        row-gap: 0;
        > span {
            display: inline-flex;
            align-items: center;
            gap: 0.3em;
        }
        .thread-toggle[aria-expanded="true"] svg {
            transform: rotate(180deg);
        }
        .plain[aria-pressed="true"] svg {
            color: ${landingTokens.console.active};
        }
        .plain.confirm-remove {
            color: ${color.white};
            text-decoration: underline;
        }
    }
    .review-thread {
        display: grid;
        gap: ${space.medium}px;
        margin: ${space.small}px 0 ${space.small}px ${space.medium}px;
        padding-left: ${space.row}px;
        border-left: 1px solid ${color.line.strong};
        .review-portrait {
            width: ${space.large}px;
            height: ${space.large}px;
        }
        .review-text {
            margin-bottom: 0;
        }
    }
    [role="alert"],
    [role="status"] {
        font-size: ${font.size.body}px;
        color: ${secondary};
        margin-top: ${space.small}px;
    }
    [role="status"] {
        display: flex;
        align-items: center;
        gap: ${space.small}px;
    }
    [role="alert"] {
        position: sticky;
        bottom: 0;
        padding: ${space.small}px 0;
        background: ${consoleCreate.panel};
        border-top: 1px solid ${color.line.strong};
        .plain {
            text-decoration: underline;
        }
    }
    @media (pointer: coarse) {
        && .plain {
            min-height: ${actionTokens.size.minHeight}px;
        }
        .review-picker .plain {
            width: ${actionTokens.size.minHeight}px;
        }
    }
`;
