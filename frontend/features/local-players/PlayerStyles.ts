import styled, { keyframes } from "styled-components";
import { baseTokens as base, landingTokens } from "@styles/tokens";
import { consoleCreate as ui } from "@styles/tokens/consoleCreate";
import { Modal } from "@features/landing-carousel/console/PanelStyles";

const { line, white } = base.color;
const slide = keyframes`
    from { transform: translateY(100%); }
`;
const reveal = keyframes`
    from { opacity: 0; transform:translateY(8px) scale(.98); }
`;

export const Sheet = styled(Modal)`
    font: 400 16px/1.35 var(--oc-font);
    letter-spacing: -0.02em;
    width: min(480px, 94vw);
    max-height: 92dvh;
    .grip {
        display: none;
    }
    .players-scroll {
        display: contents;
    }
    .body {
        padding: clamp(18px, 5vw, 28px);
        display: grid;
        gap: 20px;
    }
    .title,
    .exit,
    .art,
    .badge {
        display: flex;
        align-items: center;
    }
    .title {
        justify-content: space-between;
        gap: 14px;
    }
    h2 {
        font-size: clamp(25px, 6vw, 32px);
    }
    .exit,
    .seat {
        padding: 0;
        background: none;
        color: inherit;
        border: 0;
        font: inherit;
        letter-spacing: inherit;
    }
    button {
        cursor: pointer;
    }
    .exit {
        flex: none;
        justify-content: center;
        width: 40px;
        height: 40px;
        border-radius: 50%;
        background: ${line.subtle};
    }
    .exit:hover {
        background: ${line.default};
    }
    .lineup {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(128px, 42%), 1fr));
        gap: 14px 10px;
    }
    .seat {
        min-width: 0;
        text-align: center;
        border-radius: ${base.radius.card}px;
    }
    .art {
        position: relative;
        justify-content: center;
        height: clamp(146px, 28dvh, 232px);
        border-radius: ${base.radius.card}px;
        overflow: hidden;
        background: radial-gradient(
                ellipse at 50% 90%,
                ${line.default},
                transparent 75%
            ),
            ${base.color.frame};
        box-shadow: inset 0 0 0 1px ${line.subtle};
    }
    .art img:not([hidden]) {
        display: block;
        width: 100%;
        height: 85%;
        object-fit: contain;
        filter: drop-shadow(0 8px 10px ${base.color.black});
    }
    .badge {
        position: absolute;
        top: 10px;
        left: 10px;
        padding: 4px 8px;
        gap: 5px;
        font: 500 12px/1.25 var(--oc-font);
        background: ${landingTokens.console.glass};
        border-radius: 18px;
    }
    .badge::before {
        content: "";
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: ${landingTokens.console.active};
    }
    .edit-seat {
        position: absolute;
        top: 10px;
        right: 10px;
        letter-spacing: 1px;
        font-size: 12px;
        padding: 4px;
    }
    [data-offline] img {
        opacity: 0.45;
        filter: grayscale(1);
    }
    .lineup:has(.seat:nth-child(4)) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .lineup:has(.seat:nth-child(3)) .art {
        height: clamp(110px, 20dvh, 180px);
    }
    .waiting {
        background: transparent;
        box-shadow: none;
        border: 1px dashed ${line.strong};
        color: ${landingTokens.console.secondary};
    }
    .waiting .badge::before,
    [data-preview] .badge::before,
    [data-offline] .badge::before {
        background: currentColor;
    }
    .seat bdi {
        display: block;
        margin-top: 10px;
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .seat small {
        margin-top: 1px;
        font-size: 13px;
    }
    .seat:is(:hover, :focus-visible, [aria-pressed="true"]):is(button) .art {
        box-shadow: inset 0 0 0 1px ${white};
    }
    .actions,
    .scan {
        display: grid;
        gap: 10px;
    }
    .body > button,
    .actions button {
        width: 100%;
        font-size: 16px;
        min-height: 48px;
        white-space: normal;
        overflow-wrap: anywhere;
    }
    .scan {
        align-content: center;
        justify-items: center;
        text-align: center;
        min-height: 180px;
    }
    .scan img {
        width: min(240px, 62vw, 45dvh);
        aspect-ratio: 1;
        border-radius: 12px;
        background: ${white};
    }
    p {
        font-size: 15px;
        text-align: center;
        margin: 0 auto 6px;
        text-wrap: balance;
    }
    @media (prefers-reduced-motion: no-preference) {
        &[open],
        .art img {
            animation: ${reveal} ${base.motion.enter}ms ${base.motion.ease};
        }
    }
    @media (max-height: 550px) {
        .body {
            gap: 10px;
            padding-block: 12px;
        }
        .art {
            height: 112px;
        }
        .seat bdi {
            margin-top: 4px;
        }
        .scan {
            min-height: 130px;
        }
        .scan img {
            width: 145px;
        }
    }
    @media (max-width: ${ui.phone}px) {
        --edge: clamp(18px, 5vw, 28px);
        --gap: clamp(10px, 2dvh, 18px);
        position: fixed;
        inset: auto 0 0;
        margin: 0;
        box-sizing: border-box;
        width: 100%;
        max-width: 100%;
        max-height: calc(100dvh - max(12px, env(safe-area-inset-top)));
        border-radius: 26px 26px 0 0;
        border-bottom: 0;
        overflow: hidden;
        &[open] {
            display: flex;
            flex-direction: column;
        }
        .grip {
            display: grid;
            place-items: center;
            height: 26px;
            flex: none;
            touch-action: none;
            cursor: grab;
            &::before {
                content: "";
                width: 36px;
                height: 4px;
                border-radius: 4px;
                background: ${line.hover};
            }
        }
        &[data-dragging] .grip {
            cursor: grabbing;
        }
        .body {
            display: flex;
            flex-direction: column;
            min-height: 0;
            overflow-y: auto;
            gap: var(--gap);
            padding: 0 max(var(--edge), env(safe-area-inset-right))
                calc(16px + env(safe-area-inset-bottom))
                max(var(--edge), env(safe-area-inset-left));
        }
        .body > * {
            flex: none;
        }
        .exit {
            width: 44px;
            height: 44px;
        }
        /* Keep the title and primary action in reach while the lineup or
         * pairing instructions scroll. Leave room for the focus outline. */
        .body .players-scroll {
            display: grid;
            gap: var(--gap);
            min-height: min(130px, 30dvh);
            flex-shrink: 1;
            overflow-y: auto;
            overscroll-behavior: contain;
            margin: -5px;
            padding: 5px;
            scroll-padding: 5px;
            scrollbar-width: thin;
        }
        /* The controller guide owns the next step. The close button and
         * grabber dismiss it without a competing Done action. */
        .players-scroll:has([data-controller-guide]) {
            .art {
                height: clamp(84px, 15dvh, 160px);
            }
            .seat bdi {
                margin-top: 4px;
            }
            + .actions:empty {
                display: none;
            }
        }
        @media (prefers-reduced-motion: no-preference) {
            &[open] {
                animation: ${slide} ${base.motion.enter}ms ${base.motion.ease};
            }
            &:not([data-dragging]) {
                transition: translate ${base.motion.standard}ms
                    ${base.motion.ease};
            }
        }
    }
`;
