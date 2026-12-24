import styled, { keyframes } from "styled-components";
import { baseTokens as base, landingTokens } from "@styles/tokens";
import { Modal } from "@features/landing-carousel/console/PanelStyles";

const { line, white } = base.color;
const reveal = keyframes`
    from { opacity: 0; transform:translateY(8px) scale(.98); }
`;

export const Sheet = styled(Modal)`
    font: 400 16px/1.35 var(--oc-font);
    letter-spacing: -0.02em;
    width: min(480px, 94vw);
    max-height: 92dvh;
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
    @media (max-width: 620px) {
        width: 100%;
        .body {
            padding-bottom: max(22px, env(safe-area-inset-bottom));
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
`;
