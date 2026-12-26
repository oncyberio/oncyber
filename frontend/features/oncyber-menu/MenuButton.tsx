import React, { useSyncExternalStore } from "react";
import {
    oncyberMenuHosted,
    oncyberMenuOpen,
    openOncyberMenu,
    subscribeControllerSettings,
} from "@features/controller/controllerStore";
import { PadGlyph, usePadInHand } from "@features/controller/PadGlyph";
import Shortcut from "@features/controller/Shortcut";
import { MENU_KEY_LABEL } from "./menuKey";

const no = () => false;

/**
 * Opens the Oncyber menu with a mouse or a finger, beside the way back. On a
 * controller it is drawn as the button that does the same.
 */
export default function MenuButton({
    keyboard = true,
}: {
    /** The menu's key reaches the page from this place. */
    keyboard?: boolean;
}) {
    const open = useSyncExternalStore(
        subscribeControllerSettings,
        oncyberMenuOpen,
        no
    );
    // A page without the menu has no button for it (pages/gl).
    const hosted = useSyncExternalStore(
        subscribeControllerSettings,
        oncyberMenuHosted,
        no
    );
    const family = usePadInHand();
    if (!hosted) return null;
    const key = keyboard ? MENU_KEY_LABEL : undefined;
    return (
        <span className="experience-menu">
            <span className="experience-tooltip" aria-hidden="true">
                Menu
                <Shortcut keyboard={key} />
            </span>
            <button
                type="button"
                aria-label="Menu"
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-keyshortcuts={key}
                onClick={() => openOncyberMenu()}
            >
                {family ? (
                    <PadGlyph name="button-start" family={family} />
                ) : (
                    // The three lines every menu button has, as Start does.
                    <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        aria-hidden="true"
                    >
                        <path d="M4 7h16M4 12h16M4 17h16" />
                    </svg>
                )}
            </button>
        </span>
    );
}
