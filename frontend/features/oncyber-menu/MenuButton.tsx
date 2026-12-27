import React, {
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import styled from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import {
    oncyberMenuHosted,
    openOncyberMenu,
    subscribeControllerSettings,
} from "@features/controller/controllerStore";
import { bendGlass, tintedGlass } from "@features/content-host/clearGlass";
import { experienceDockControl } from "@features/content-host/experienceChrome";
import Shortcut from "@features/controller/Shortcut";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import { startScreen as start } from "@styles/tokens/startScreen";
import { MENU_KEY_LABEL } from "./menuKey";
import { useOncyberMenuOpen } from "./menuPlace";

/**
 * Oncyber's own mark in the top left corner of every world, with the key or
 * the button that presses it: the way to everything else, which is on the
 * Start screen behind it. The menu's way back stands in the same spot, so a
 * second press closes what the first one opened.
 *
 * While a world is on its way it says which one, and for a moment after
 * arriving what it is itself.
 */
export default function MenuButton({
    keyboard = true,
    title,
    line,
}: {
    /** The menu's key reaches the page from this place. */
    keyboard?: boolean;
    /** Where the visitor is, said for as long as this is given. */
    title?: string;
    /** How it stands there: "Loading…". */
    line?: string;
}) {
    const { t } = useCyberTranslation();
    const open = useOncyberMenuOpen();
    // A page without the menu has no button for it (pages/gl).
    const hosted = useSyncExternalStore(
        subscribeControllerSettings,
        oncyberMenuHosted,
        () => false
    );
    const [says, setSays] = useState(false);
    /** Once is enough, and whoever has opened the menu knows. */
    const said = useRef(false);
    useEffect(() => {
        said.current ||= open;
        if (said.current || !hosted || title) return;
        setSays(true);
        const timer = setTimeout(() => {
            said.current = true;
            setSays(false);
        }, start.button.saysMs);
        return () => {
            clearTimeout(timer);
            setSays(false);
        };
    }, [open, hosted, !title]);
    if (!hosted) return null;
    const key = keyboard ? MENU_KEY_LABEL : undefined;
    return (
        <Place data-game-overlay="menu" data-game-overlay-edge="top">
            <button
                ref={bendGlass}
                type="button"
                className="experience-menu-button"
                data-dock-action="menu"
                aria-label={t("Menu")}
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-keyshortcuts={key}
                onClick={() => openOncyberMenu()}
            >
                <span className="glyph" aria-hidden="true">
                    <img
                        // Out of the way back, which was here in the menu.
                        key={String(open)}
                        src="/brand/oncyber-original.svg"
                        alt=""
                        draggable={false}
                    />
                </span>
                <span
                    className="says"
                    aria-hidden="true"
                    data-says={says || !!title || undefined}
                >
                    <span className="name">{title ?? t("Menu")}</span>
                    {line && <small>{line}</small>}
                </span>
            </button>
            {/* Always there: the one key to know, in any world. */}
            <span className="cap" aria-hidden="true">
                <Shortcut keyboard={key} pad="button-start" />
            </span>
        </Place>
    );
}

const { size, icon } = start.button;

const Place = styled.div`
    position: relative;
    flex: none;
    min-width: 0;
    pointer-events: auto;
    .experience-menu-button {
        ${experienceDockControl}
        display: flex;
        align-items: center;
        width: auto;
        min-width: ${size}px;
        max-width: 100%;
        overflow: hidden;
        border-radius: 99px;
    }
    .glyph {
        display: grid;
        place-items: center;
        flex: none;
        width: ${size}px;
        img {
            width: ${icon + 2}px;
            filter: ${lobby.clear.mark};
            translate: var(--ride, none);
            animation: menu-mark-in ${start.move}ms ${start.easeOut};
        }
        @keyframes menu-mark-in {
            from {
                opacity: 0;
                transform: rotate(90deg) scale(0.5);
            }
        }
        @media (prefers-reduced-motion: reduce) {
            img {
                animation: none;
            }
        }
    }
    /* It opens out of the disc, and is gone into it again. */
    .says {
        display: flex;
        align-items: baseline;
        gap: 8px;
        min-width: 0;
        max-width: 0;
        opacity: 0;
        white-space: nowrap;
        font-size: ${base.font.size.body}px;
        transition: max-width ${base.motion.enter}ms ${base.motion.ease},
            opacity ${base.motion.standard}ms ease;
        &::after {
            content: "";
            flex: none;
            width: 10px;
        }
        &[data-says] {
            max-width: 46vw;
            margin-left: -4px;
            opacity: 1;
        }
        @media (prefers-reduced-motion: reduce) {
            transition: none;
        }
    }
    .name {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    small {
        flex: none;
        color: ${lobby.clear.secondary};
        font-size: ${base.font.size.sm}px;
    }
    .cap {
        position: absolute;
        top: -4px;
        right: -3px;
        display: flex;
        border-radius: ${base.radius.inset / 2}px;
        ${tintedGlass}
        font-size: ${base.font.size.xs}px;
        pointer-events: none;
        &:empty {
            display: none;
        }
        &:has([data-shortcut="pad"]) {
            border-radius: 99px;
        }
    }
`;
