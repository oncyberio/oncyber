import { css } from "styled-components";
import {
    nativePhoneControlsQuery,
    phoneHeaderLeft,
    phoneHeaderRight,
} from "@features/content-host/experienceChrome";
import {
    baseTokens as base,
    landingTokens as landing,
    lobbyTokens as lobby,
} from "@styles/tokens";
import { commerceTokens as commerce } from "@styles/tokens/commerce";

// Checkouts can be portaled to body. Keep the dialog over the whole game
// while placing only its visible panel beneath the existing profile.
export const checkoutPlacement = css`
    body:has([data-experience-chrome]) &[data-game-overlay="purchase"] {
        --checkout-safe-top: 0px;
        padding-top: ${lobby.header.experienceHeight}px;
        padding-right: ${lobby.header.experienceGutter}px;
        @media ${nativePhoneControlsQuery} {
            padding-left: ${phoneHeaderLeft};
            padding-right: ${phoneHeaderRight};
            > aside {
                height: 100%;
            }
        }
        /* Even a narrow phone now has space around the sheet. */
        @media (max-width: ${commerce.checkoutWidth +
            2 * landing.sidebar.inset}px) {
            padding-bottom: ${lobby.header.phoneGutter}px;
            > aside {
                border: 1px solid var(--oc-line-strong);
                border-radius: ${base.radius.panel}px;
            }
        }
        /* Let the whole sheet scroll when fixed actions crowd out the body. */
        @media (max-height: 440px) {
            > aside {
                display: block;
                overflow-y: auto;
                overscroll-behavior: contain;
            }
            > aside > :is(.body, .scroll) {
                overflow: visible;
            }
        }
    }
`;
