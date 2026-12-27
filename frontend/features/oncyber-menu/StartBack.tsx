import React, { forwardRef } from "react";
import { useBentGlass } from "@features/content-host/clearGlass";
import { PadGlyph, usePadInHand } from "@features/controller/PadGlyph";
import Icon from "@features/landing-carousel/components/Icon";
import { startScreen } from "@styles/tokens/startScreen";
import { Back } from "./startStyles";

/**
 * The way back, exactly where the menu's button is while the menu is closed
 * (./MenuButton): the press that opened the menu closes it again. With a
 * controller in hand it shows the button that does the same. Its border
 * fills while it is held to leave (./useHoldBack).
 */
const StartBack = forwardRef<
    HTMLButtonElement,
    { label: string; onBack(): void }
>(function StartBack({ label, onBack }, ref) {
    const family = usePadInHand();
    const button = useBentGlass(ref);
    return (
        <Back
            ref={button}
            type="button"
            data-menu-back=""
            aria-label={label}
            onClick={onBack}
        >
            {family ? (
                <PadGlyph name="menu-back" family={family} />
            ) : (
                <Icon name="close" size={startScreen.button.icon} />
            )}
        </Back>
    );
});
export default StartBack;
