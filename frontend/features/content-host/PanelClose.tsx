import React from "react";
import { PadGlyph, usePadInHand } from "@features/controller/PadGlyph";
import { ExperienceIcon } from "./ExperienceShell";

/** A panel's way out: a cross, or the button that does it on a controller. */
export function PanelClose({
    label,
    onClick,
}: {
    label: string;
    onClick(): void;
}) {
    const family = usePadInHand();
    return (
        <button
            type="button"
            className="panel-close"
            aria-label={label}
            onClick={onClick}
        >
            {family ? (
                <PadGlyph name="menu-back" family={family} />
            ) : (
                <ExperienceIcon name="x" size={16} />
            )}
        </button>
    );
}
