import React from "react";
import { PadOr } from "@features/controller/PadGlyph";
import { ExperienceIcon } from "./ExperienceShell";

/** A panel's way out: a cross, or the button that does it on a controller. */
export function PanelClose({
    label,
    onClick,
}: {
    label: string;
    onClick(): void;
}) {
    return (
        <button
            type="button"
            className="panel-close"
            aria-label={label}
            onClick={onClick}
        >
            <PadOr name="menu-back">
                <ExperienceIcon name="x" size={16} />
            </PadOr>
        </button>
    );
}
