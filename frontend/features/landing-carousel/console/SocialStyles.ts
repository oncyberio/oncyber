import styled from "styled-components";
import { baseTokens as base } from "@styles/tokens";
import { consoleCreate as ui } from "@styles/tokens/consoleCreate";
import { plainButtons } from "./styles";
import { Modal } from "./PanelStyles";

const { space } = ui;

export const SocialDialog = styled(Modal)`
    ${plainButtons}
    font: 400 15px/1.35 var(--oc-font);
    letter-spacing: -0.018em;
    width: min(540px, 94vw);
    @media (max-width: ${ui.phone}px) {
        width: 100%;
    }
    .plain:not(.dismiss) {
        color: ${ui.secondary};
        min-height: 36px;
    }
    .plain:is(:hover, :focus-visible) {
        color: ${base.color.white};
    }
    .social-heading,
    .row,
    .person,
    form {
        display: flex;
        align-items: center;
        gap: ${space.small}px;
    }
    .social-heading {
        flex-wrap: wrap;
        justify-content: space-between;
        margin-right: 36px;
    }
    h3 {
        font: inherit;
        font-weight: ${base.font.weight.medium};
        margin: ${space.row}px 0 ${space.small}px;
    }
    .panel-actions button {
        max-width: 100%;
        white-space: normal;
    }
    bdi,
    .person > div {
        overflow-wrap: anywhere;
        min-width: 0;
    }
    .person > div,
    .person > bdi,
    form input {
        flex: 1;
        min-width: 0;
    }
    .person {
        padding-block: ${space.small}px;
        line-height: 1.35;
        gap: 12px;
    }
    .person img {
        border-radius: 50%;
        background: var(--oc-surface);
        object-fit: cover;
    }
    .person strong {
        font-weight: ${base.font.weight.medium};
    }
    .person small {
        white-space: normal;
    }
    .person > span,
    .person small {
        color: ${ui.secondary};
    }
    article,
    .roster,
    .chat-log {
        border-top: 1px solid var(--oc-line-strong);
        margin-top: ${space.small}px;
    }
    .roster,
    .chat-log {
        overflow-y: auto;
        scrollbar-width: thin;
        max-height: 24dvh;
    }
    .chat-log {
        height: clamp(160px, 35dvh, 360px);
        max-height: none;
    }
    .chat-log .person {
        align-items: flex-start;
    }
    .row,
    form,
    .plain.leave {
        margin-top: ${space.medium}px;
    }
    .row {
        flex-wrap: wrap;
        gap: ${space.medium}px;
    }
    input {
        border: 1px solid var(--oc-line-strong);
        background: var(--oc-canvas);
        border-radius: var(--oc-radius-control);
        width: 100%;
        padding: 12px;
        font: inherit;
        font-size: max(1em, 16px);
        color: inherit;
        letter-spacing: inherit;
    }
    && :is(input, .chat-log):focus-visible {
        outline: ${base.focus.width}px solid ${base.color.white};
        outline-offset: ${base.focus.offset}px;
    }
    input::placeholder {
        color: ${ui.secondary};
    }
    input::-webkit-search-cancel-button {
        display: none;
    }
    label {
        display: block;
        margin-top: ${space.medium}px;
    }
    .plain:disabled {
        opacity: 0.5;
    }
    [role="alert"],
    [role="status"] {
        margin-bottom: 0;
    }
`;
