import { createContext, useContext } from "react";
import styled from "styled-components";
import { PadGlyph } from "@features/controller/PadGlyph";
import { baseTokens as base } from "@styles/tokens";
import type { PadFamily } from "../../../../games/runtime/src/pad";
import { shortcuts, type ShortcutName } from "./shortcuts";

/** What the visitor has in their hands, as useController.ts sees it. */
export interface HintDevice {
    /** The kind of controller, while one is in use. */
    controller?: PadFamily;
    /** They have just used a key, even where the device is a touch screen. */
    keyboard?: boolean;
}
const Device = createContext<HintDevice>({});
/** Home sets this once; every hint inside follows it. */
export const HintProvider = Device.Provider;

/**
 * The key or the button that does the same as the control it stands in: a
 * keycap, or the button as it looks on the controller in use. Keycaps are in
 * the page's first HTML, so nothing moves when it wakes up, and the
 * stylesheet leaves them out on a device that has only a touch screen.
 */
export default function Hint({
    name,
    part = 0,
}: {
    name: ShortcutName;
    /** Which one of a pair, such as Q and E. */
    part?: 0 | 1;
}) {
    const { controller, keyboard } = useContext(Device);
    const { key, cap, buttons } = shortcuts[name];
    return (
        <Key
            aria-hidden="true"
            data-hint={name}
            data-device={
                controller ? "controller" : keyboard ? "keyboard" : undefined
            }
        >
            {controller ? (
                <PadGlyph name={buttons[part]} family={controller} exact />
            ) : name === "search" ? (
                <svg className="slash" viewBox="0 0 16 16" focusable="false">
                    <title>{key}</title>
                    <path
                        d="M10.5 1.5 5.5 14.5"
                        stroke="currentColor"
                        strokeWidth="1.6"
                    />
                </svg>
            ) : (
                cap ?? key.split(" / ")[part]
            )}
        </Key>
    );
}

const Key = styled.kbd`
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    box-sizing: border-box;
    min-width: 1.78em;
    height: 1.78em;
    padding: 0 0.45em;
    border-radius: 0.4em;
    border: 1px solid var(--hint-line, ${base.color.line.hover});
    font: 500 0.78em/1 var(--oc-font);
    letter-spacing: 0;
    color: inherit;
    text-shadow: none;
    /* Keep the slash centred on the key regardless of font metrics. */
    &[data-hint="search"]:not([data-device="controller"]) {
        padding: 0;
        .slash {
            width: 1.1em;
            height: 1.1em;
        }
    }
    /* The button as it is on the controller: light, on every background. */
    &[data-device="controller"] {
        min-width: 0;
        height: auto;
        padding: 0;
        border: 0;
        border-radius: 99px;
        background: var(--hint-face, ${base.color.white});
        color: var(--hint-ink, ${base.color.frame});
        font-size: 1.23em;
        .pad-glyph {
            display: inline-flex;
        }
        /* The page sizes its icons. This one is sized by its text. */
        && svg {
            width: auto;
            height: 1em;
        }
    }
    @media (any-hover: none) and (any-pointer: coarse) {
        &:not([data-device]) {
            display: none;
        }
    }
`;
