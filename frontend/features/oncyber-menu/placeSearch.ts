import styled from "styled-components";
import { nativePhoneControlsQuery as phone } from "@features/content-host/experienceChrome";
import { baseTokens as base, landingTokens as landing } from "@styles/tokens";
import { startScreen as start } from "@styles/tokens/startScreen";
import { Places } from "./startStyles";

/** Only the pictures scroll. The field has its own place beside them,
 * independent of how many results there are. */
export const PlaceStrip = styled(Places)`
    &[data-searchable] {
        --height: ${start.place.height};
        overflow: visible;
        mask: none;
        .tiles {
            display: flex;
            gap: ${start.place.gap};
            align-items: center;
            min-width: 0;
            height: calc(var(--height) + 2 * var(--around));
            margin: calc(-1 * var(--around));
            padding: var(--around);
            overflow-x: auto;
            overscroll-behavior-x: contain;
            scroll-padding-inline: var(--around);
            scrollbar-width: none;
            mask: linear-gradient(
                90deg,
                transparent,
                ${base.color.black} var(--around),
                ${base.color.black} calc(100% - var(--around)),
                transparent
            );
        }
        .find {
            position: relative;
            z-index: 1;
        }
        @media ${phone} {
            --height: ${start.phonePlaces}px;
            --around: var(--pad);
        }
        @media (max-height: 480px) {
            --height: ${start.button.size}px;
            --around: 12px;
        }
    }
    &[data-filtering] {
        /* Reserve one row throughout the search, including an empty result. */
        flex: 1;
        .tiles {
            flex: 1;
        }
        .tiles a {
            animation: none;
        }
        [role="status"] {
            font-size: ${landing.console.type.panel.reading}px;
            line-height: 1;
        }
    }
    [data-place-search] {
        position: relative;
        display: flex;
        align-items: center;
        align-self: flex-start;
        gap: 8px;
        width: clamp(200px, 21vw, 320px);
        height: ${start.tool.size}px;
        padding-left: 14px;
        border-radius: 99px;
        background: ${landing.color.panel};
        box-shadow: inset 0 0 0 1px ${base.color.line.hover};
        color: ${base.color.white};
        &:focus-within {
            box-shadow: inset 0 0 0 ${base.focus.width}px currentColor;
        }
        @media ${phone} {
            align-self: center;
            width: min(60%, 230px);
            gap: 5px;
            padding-left: 10px;
        }
        input {
            flex: 1;
            width: 0;
            min-width: 0;
            padding: 0;
            border: 0;
            outline: none;
            color: inherit;
            background: none;
            font: inherit;
            font-size: ${landing.console.type.panel.cardTitle}px;
            letter-spacing: ${landing.console.type.panel.cardTracking};
            user-select: text;
            &::placeholder {
                color: ${base.color.secondary};
            }
            &::-webkit-search-cancel-button {
                display: none;
            }
        }
        button {
            display: grid;
            place-items: center;
            width: ${start.tool.size}px;
            height: 100%;
            border: 0;
            border-radius: 50%;
            cursor: pointer;
            color: inherit;
            background: none;
            &:focus-visible,
            &:hover {
                color: ${base.color.frame};
                background: ${base.color.white};
            }
        }
    }
`;
