import { useEffect, useSyncExternalStore } from "react";
import { createGlobalStyle } from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import { menuPlace } from "@features/oncyber-menu/menuPlace";
import { baseTokens as base, landingTokens as landing } from "@styles/tokens";
import { startScreen as start } from "@styles/tokens/startScreen";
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
 * of the lobby and spaces. The screen is the SDK's own
 * (games/runtime/src/padRemap.ts), so a game opened outside Oncyber shows the
 * same one; here it wears the page's tokens.
 */
export default function ControllerRemap() {
    const { t } = useCyberTranslation();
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
            game: buttons.game,
            name: buttons.name ? t(buttons.name) : menuPlace()?.title,
            className: "oncyber-page-remap",
            say: (text) => t(text),
            onChange: setRemappedButtons,
            onClose: () => setControllerRemapOpen(false),
        });
        return () => screen.dispose();
    }, [open]);
    // Always there: the screen still wears it while it fades out.
    return <Look />;
}

const { shade, word } = start;

/** The Start screen's look and sizes. */
const Look = createGlobalStyle`
    .oncyber-page-remap {
        --remap-shade: ${shade.left}, ${shade.foot}, ${shade.over};
        --remap-ink: ${base.color.white};
        --remap-soft: ${landing.console.secondary};
        --remap-line: ${base.color.line.strong};
        --remap-hover: ${base.color.line.soft};
        --remap-chosen: ${base.color.white};
        --remap-chosen-ink: ${base.color.frame};
        --remap-font: ${base.font.sans};
        --remap-ease: ${start.easeOut};
        --remap-size: ${landing.console.type.body};
        --remap-word: ${word.size};
        --remap-foot: ${start.foot};
    }
`;
