import dynamic from "next/dynamic";
import { css } from "styled-components";
import { startScreen } from "@styles/tokens/startScreen";

// An unavailable world has no control panel to host Start. Only load the
// replacement when a visit fails, even if WebGL never starts.
export const VisitorMenu = dynamic(
    () => import("@features/content-host/VisitorMenu"),
    { ssr: false }
);

const { size, top } = startScreen.button;

/** Keep recovery actions reachable below Start on short, sideways phones. */
export const visitorNoticeLayout = css`
    box-sizing: border-box;
    padding: calc(max(${top}px, env(safe-area-inset-top)) + ${size + 12}px)
        max(24px, env(safe-area-inset-right))
        max(24px, env(safe-area-inset-bottom))
        max(24px, env(safe-area-inset-left));

    & [data-visitor-notice] {
        max-height: 100%;
        overflow: auto;
        touch-action: pan-y;
    }
`;
