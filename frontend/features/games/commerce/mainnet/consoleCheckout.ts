import { css } from "styled-components";
import { baseTokens as base, landingTokens } from "@styles/tokens";
import { consoleCreate } from "@styles/tokens/consoleCreate";

const { console: home } = landingTokens;
const { panel } = home.type;

// The console opts in at the sheet boundary so a trip to Add funds keeps the
// same surface, typography and action rail. In-world purchases keep their layout.
export const consoleCheckout = css`
    &[data-console-checkout] {
        --gap: clamp(18px, 5.6vw, ${consoleCreate.space.large}px);
        --pad: ${consoleCreate.space.medium}px;
        font-size: ${panel.reading}px;
        font-synthesis: none;
        letter-spacing: ${panel.cardTracking};
        > aside {
            width: clamp(360px, 27.5vw, 460px);
            background: ${home.bevel}, ${home.glass};
            backdrop-filter: blur(36px) saturate(0.8);
            box-shadow: ${home.tileEdge};
            border: none;
        }
        > aside > header {
            padding: max(var(--pad), env(safe-area-inset-top)) var(--gap) 0;
        }
        > aside > header > button {
            background: ${base.color.line.soft};
            color: var(--oc-ink);
            border-radius: 50%;
            width: 40px;
            height: 40px;
        }
        > aside > header > button:enabled:hover {
            background: ${base.color.line.strong};
        }
        footer {
            padding: 12px var(--gap)
                max(var(--gap), env(safe-area-inset-bottom));
            grid-template-columns: minmax(0, 1fr);
        }
        footer .support {
            margin: 6px 0 0;
            min-height: 40px;
        }
        footer .support:has(small:empty) {
            display: none;
        }
        footer .support .link {
            font-size: ${panel.reading}px;
            color: var(--oc-secondary);
        }
        footer .actions > button {
            letter-spacing: ${panel.cardTracking};
            font-size: ${panel.cardTitle}px;
        }
        .credit-summary {
            display: grid;
            grid-template-columns: minmax(0, 1fr);
            gap: clamp(20px, 3.6dvh, 44px);
            margin-top: clamp(4px, 4dvh, 56px);
            padding-bottom: var(--pad);
        }
        .credit-summary p {
            color: var(--oc-secondary);
            font-size: ${panel.reading}px;
            line-height: 1.4;
            margin: 0;
            text-align: start;
        }
        .credit-amount h2,
        .hero h2 {
            margin: 0;
            font-size: ${panel.title};
            font-weight: ${base.font.weight.medium};
            line-height: 1.25;
            letter-spacing: ${panel.titleTracking};
            text-align: start;
        }
        .credit-amount > strong {
            display: block;
            margin: 12px 0 6px;
            font: ${base.font.weight.medium} ${home.type.title} / 1.04
                var(--oc-font);
            font-variant-numeric: proportional-nums;
            letter-spacing: -0.045em;
            overflow-wrap: anywhere;
        }
        .packs {
            display: grid;
            margin-top: clamp(20px, 3.5dvh, 40px);
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 6px;
        }
        .packs button {
            background: transparent;
            border: 1px solid ${base.color.line.strong};
            border-radius: 99px;
            min-height: 46px;
            font-size: ${panel.cardTitle}px;
            font-weight: ${base.font.weight.medium};
            color: var(--oc-secondary);
            transition: background var(--oc-fast) var(--oc-ease);
        }
        .packs button:hover:enabled,
        .packs button[aria-pressed="true"] {
            color: var(--oc-ink);
            background: ${base.color.line.soft};
        }
        .packs button[aria-pressed="true"] {
            border-color: var(--oc-ink);
        }
        .credit-details .pay-source {
            margin: 0 0 12px;
        }
        .credit-details .pay-source .line {
            padding-inline: 0;
            font-size: inherit;
        }
        .credit-details .pay-source .line:hover {
            background: transparent;
        }
        .credit-details dl {
            margin: 0;
            padding-block: 12px;
            border-block: 1px solid var(--oc-line-strong);
        }
        .credit-details dl > div {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            min-height: clamp(36px, 5.6dvh, 52px);
        }
        .credit-details dt {
            color: var(--oc-secondary);
        }
        .credit-details dd {
            margin: 0;
            font-weight: ${base.font.weight.medium};
            text-align: end;
        }
        .credit-copy {
            display: grid;
            gap: 12px;
        }
        &[data-funding] .content {
            margin-block-start: 0;
            max-width: none;
        }
        &[data-funding] .hero:has(.funding-back) {
            padding: 0 0 0 56px;
            justify-items: start;
        }
        .hero .funding-back {
            border-radius: 50%;
        }
        @media (max-width: ${base.breakpoint.phone}px) {
            padding: 0;
            > aside {
                width: 100%;
                border-radius: 0;
                box-shadow: none;
                background: ${home.bevel}, ${consoleCreate.panel};
            }
        }
        @media (max-height: 720px) {
            --gap: 16px;
            .credit-summary {
                gap: 14px;
                margin-top: 0;
                padding-bottom: 4px;
            }
            .credit-amount > strong {
                margin: 4px 0;
                font-size: 46px;
            }
            .packs {
                margin-top: 12px;
            }
            .credit-details .pay-source {
                margin-bottom: 0;
            }
            .credit-details dl {
                padding-block: 4px;
            }
            footer {
                padding-block: 8px max(10px, env(safe-area-inset-bottom));
            }
            footer .actions button {
                min-height: 46px;
            }
            footer .support {
                margin: 0;
            }
        }
        @media (min-width: 540px) and (max-height: 540px) {
            > aside {
                width: min(680px, 100%);
            }
            .credit-summary,
            footer {
                grid-template-columns: repeat(2, minmax(0, 1fr));
                column-gap: ${consoleCreate.space.large}px;
                align-items: start;
            }
            .credit-details {
                grid-column: 2;
                grid-row: 1 / span 2;
            }
            .credit-details dl > div {
                min-height: 32px;
            }
            .credit-amount > strong {
                font-size: 38px;
            }
            .credit-copy {
                grid-column: 1;
            }
            .credit-copy p,
            .credit-amount p {
                font-size: ${base.font.size.body}px;
            }
            footer {
                align-items: center;
            }
        }
    }
`;
