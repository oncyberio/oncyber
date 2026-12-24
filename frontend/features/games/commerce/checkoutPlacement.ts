import { css } from "styled-components";
import { slide, slideOut } from "@styles/brand/sidebar";
import { commerceTokens as commerce } from "@styles/tokens/commerce";
import { inWorld, worldCheckoutFrame, worldHeader } from "./worldCheckoutFrame";

const purchase = '&[data-game-overlay="purchase"]';
const cap = `${worldHeader} .account-actions::before`;
const landscapePanel = `body:has(${purchase}[open][data-birdwatch] .bird-limit, ${purchase}[open][data-bridge])`;

export const checkoutPlacement = css`
    ${worldCheckoutFrame(purchase, `${purchase} > aside`)}
    ${inWorld} ${purchase} {
        padding: var(--checkout-edge);
        > aside {
            height: 100%;
        }
        /* Keep headings and the bridge's Back action below the account. */
        > aside > header > [data-checkout-brand] {
            display: none;
        }
    }
    @media (min-width: 640px) and (max-height: 540px) {
        ${landscapePanel} {
            --checkout-width: min(100vw, 624px);
        }
        @media (max-width: 1440px) {
            ${landscapePanel} ${worldHeader} > .brand {
                visibility: hidden;
            }
        }
        @media (max-width: 800px) {
            ${landscapePanel} [data-experience-chrome] > .experience-place {
                visibility: hidden;
            }
        }
    }
    @media (min-width: 540px) and (max-width: 639px) and (max-height: 540px) {
        body:has(${purchase}[open][data-bridge]) {
            --checkout-width: min(100vw, 624px);
        }
        body:has(${purchase}[open][data-bridge])
            [data-experience-chrome]
            > .experience-place {
            visibility: hidden;
        }
    }
    @media (prefers-reduced-motion: no-preference) {
        body:has(${purchase}[open]) ${cap} {
            animation: ${slide} var(--oc-enter) var(--oc-ease) both;
        }
        body:has(${purchase}[open][data-closing]) ${cap} {
            animation: ${slideOut} var(--oc-standard) var(--oc-ease) both;
        }
        body:has(${purchase}[open][data-closing][data-paid]) ${cap} {
            animation-delay: ${commerce.paidHold}ms;
        }
    }
`;
