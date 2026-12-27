import styled from "styled-components";
import { bendGlass, clearGlass } from "@features/content-host/clearGlass";
import { baseTokens as base } from "@styles/tokens";

/** The same lens on Home and in Start, behind the existing mic button. */
export default function MicGlass() {
    return <Lens aria-hidden="true" ref={bendGlass} />;
}

const Lens = styled.span`
    position: absolute;
    inset: 0;
    z-index: -1;
    border-radius: inherit;
    pointer-events: none;
    ${clearGlass}
    opacity: 0;
    visibility: hidden;
    transition: opacity ${base.motion.fast}ms ease,
        visibility ${base.motion.fast}ms;
    button:is(:focus, :active, [data-chosen], [aria-pressed="true"]) > & {
        opacity: 1;
        visibility: inherit;
    }
    @media (hover: hover) {
        button:enabled:hover > & {
            opacity: 1;
            visibility: inherit;
        }
    }
    @media (prefers-reduced-motion: reduce) {
        transition: none;
    }
`;
