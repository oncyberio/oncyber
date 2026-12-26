import styled, { keyframes } from "styled-components";
import { baseTokens as base, landingTokens } from "@styles/tokens";
import { sidebarRows } from "@styles/brand/sidebar";

const { line, white, black, frame } = base.color;
const reveal = keyframes`
    from { opacity: 0; transform: translateY(8px); }
`;

/** What the Local players sidebar holds, one page at a time. */
export const Body = styled.div`
    ${sidebarRows}
    padding: 4px 8px 0;
    .lineup {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 18px 10px;
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .lineup :is(strong, small) {
        display: block;
        overflow: hidden;
        text-align: center;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    strong {
        margin-top: 10px;
        font-weight: ${base.font.weight.medium};
    }
    small {
        color: var(--oc-muted);
        font-size: ${base.font.size.md}px;
        font-weight: ${base.font.weight.regular};
    }
    .seat {
        display: block;
        width: 100%;
        padding: 0;
        border: 0;
        border-radius: var(--oc-radius-card);
        background: none;
        color: inherit;
        font: inherit;
        cursor: pointer;
    }
    .seat:is(:hover, :focus-visible) .figure {
        border-color: ${line.selected};
    }
    /* A light from the floor behind whoever stands there, down to the hips. */
    .figure {
        display: block;
        height: clamp(136px, 22dvh, 208px);
        border: 1px solid ${line.subtle};
        border-radius: var(--oc-radius-card);
        background: radial-gradient(
                ellipse at 50% 92%,
                ${line.default},
                transparent 72%
            ),
            ${frame};
        overflow: hidden;
        transition: border-color var(--oc-fast);
    }
    .figure img {
        display: block;
        width: 100%;
        height: 170%;
        object-fit: contain;
        object-position: 50% 0;
        filter: drop-shadow(0 8px 10px ${black});
    }
    .figure.empty {
        display: grid;
        place-items: center;
        border: 1px dashed ${line.strong};
        background: none;
        color: ${landingTokens.console.secondary};
    }
    .figure[data-offline] img {
        opacity: 0.45;
        filter: grayscale(1);
    }
    > .figure,
    .looks .figure {
        height: clamp(172px, 46dvh, 460px);
    }
    .looks {
        position: relative;
    }
    .looks > button {
        position: absolute;
        z-index: 1;
        top: calc(50% - 22px);
        left: 8px;
        display: grid;
        place-items: center;
        width: 44px;
        height: 44px;
        padding: 0;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: var(--oc-secondary);
        cursor: pointer;
        &:last-child {
            right: 8px;
            left: auto;
        }
        &:is(:hover, :focus-visible) {
            background: var(--oc-hover);
            color: var(--oc-ink);
        }
        .pad-glyph {
            font-size: 32px;
        }
    }
    .status {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        margin: 14px 0 20px;
    }
    .lineup + p {
        margin-top: 18px;
        text-align: center;
        text-wrap: balance;
    }
    section > :is(h3, .option) {
        margin-inline: 0;
    }
    .option small {
        display: block;
        margin-top: 2px;
        text-wrap: balance;
    }
    > button {
        width: 100%;
        min-height: 48px;
        margin-top: 10px;
        font-size: ${base.font.size.body}px;
    }
    .lineup ~ button {
        margin-top: 24px;
    }
    /* A controller presses what is chosen, so only then says how. */
    > button:not(:focus) .pad-glyph {
        display: none;
    }
    .scan {
        display: grid;
        justify-items: center;
        align-content: center;
        gap: 12px;
        min-height: 300px;
        color: var(--oc-secondary);
        text-align: center;
        text-wrap: balance;
    }
    .scan img {
        width: min(260px, 100%);
        aspect-ratio: 1;
        border-radius: var(--oc-radius-card);
        background: ${white};
    }
    .scan strong {
        color: var(--oc-ink);
    }
    /* A window too short for both has the avatar beside its buttons. */
    @media (max-height: 510px) {
        .lineup {
            grid-template-columns: repeat(3, minmax(0, 1fr));
        }
        .lineup .figure {
            height: 104px;
        }
        &:has(> .looks, > .figure) {
            display: grid;
            grid-template: repeat(4, auto) 1fr / 4fr 5fr;
            column-gap: 16px;
        }
        > * {
            grid-column: 2;
            min-width: 0;
        }
        > .status ~ button {
            padding-inline: 10px;
        }
        > .figure,
        > .looks {
            grid-area: 1 / 1 / -1;
        }
        .looks > button {
            left: 0;
            &:last-child {
                right: 0;
            }
        }
        .scan {
            gap: 8px;
            min-height: 200px;
        }
        .scan img {
            width: 176px;
        }
    }
    @media (prefers-reduced-motion: no-preference) {
        .figure img,
        .scan img {
            animation: ${reveal} var(--oc-enter) var(--oc-ease);
        }
    }
`;
