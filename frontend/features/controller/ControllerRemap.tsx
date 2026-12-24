import { useEffect, useSyncExternalStore } from "react";
import { createGlobalStyle } from "styled-components";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import { createPadRemap } from "../../../games/runtime/src/padRemap";
import {
    controllerGameButtons,
    controllerRemapOpen,
    setControllerRemapOpen,
    setGameButtons,
    subscribeControllerSettings,
} from "./controllerStore";

/**
 * Where a visitor changes a game's buttons, over the paused game. The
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
        const buttons = controllerGameButtons();
        if (!open || !buttons) return;
        const screen = createPadRemap(document.body, {
            map: buttons.map,
            layout: buttons.layout,
            className: "oncyber-page-remap",
            onChange: setGameButtons,
            onClose: () => setControllerRemapOpen(false),
        });
        return () => screen.dispose();
    }, [open]);
    return open ? <Look /> : null;
}

const Look = createGlobalStyle`
    .oncyber-page-remap {
        --remap-shade: ${lobby.vr.panel};
        --remap-ink: ${lobby.color.ink};
        --remap-soft: ${lobby.color.secondary};
        --remap-line: ${base.color.line.strong};
        --remap-hover: ${base.color.line.soft};
        --remap-chosen: ${base.color.paper};
        --remap-chosen-ink: ${base.color.paperInk};
        --remap-font: ${base.font.sans};
        --remap-radius: ${base.radius.control}px;
    }
`;
