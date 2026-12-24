import { useEffect, useSyncExternalStore } from "react";
import { createGlobalStyle } from "styled-components";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import { createPadRemap } from "../../../games/runtime/src/padRemap";
import {
    controllerRemapOpen,
    remappedButtons,
    setControllerRemapOpen,
    setRemappedButtons,
    subscribeControllerSettings,
} from "./controllerStore";

/**
 * Where a visitor changes the buttons of a game, over the paused game, or
 * of the lobby and spaces. The
 * screen is the SDK's own (games/runtime/src/padRemap.ts), so a game opened
 * outside Oncyber shows the same one; here it wears the page's tokens.
 */
export default function ControllerRemap() {
    const open = useSyncExternalStore(
        subscribeControllerSettings,
        controllerRemapOpen,
        () => false
    );
    useEffect(() => {
        const buttons = remappedButtons();
        if (!open || !buttons) return;
        const screen = createPadRemap(document.body, {
            map: buttons.map,
            layout: buttons.layout,
            name: buttons.name,
            className: "oncyber-page-remap",
            onChange: setRemappedButtons,
            onClose: () => setControllerRemapOpen(false),
        });
        return () => screen.dispose();
    }, [open]);
    // Always there: the screen still wears it while it fades out.
    return <Look />;
}

const Look = createGlobalStyle`
    .oncyber-page-remap {
        /* Twice: nothing on the page shows through behind the drawing. */
        --remap-shade: linear-gradient(${lobby.vr.panel}, ${lobby.vr.panel}),
            ${lobby.vr.panel};
        --remap-ink: ${lobby.color.ink};
        --remap-soft: ${lobby.color.secondary};
        --remap-line: ${base.color.line.strong};
        --remap-hover: ${base.color.line.soft};
        --remap-chosen: ${base.color.paper};
        --remap-chosen-ink: ${base.color.paperInk};
        --remap-font: ${base.font.sans};
        --remap-ease: ${base.motion.ease};
        --remap-radius: ${base.radius.control}px;
    }
`;
