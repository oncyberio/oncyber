import {
    buttonLabel,
    currentFamily,
    type DrawnButton,
    type PadFamily,
} from "./pad.ts";
import { drawnButton } from "./padLayout.ts";

/**
 * Controller buttons as small round pictures: the shapes on a PlayStation
 * pad, the letters on an Xbox or a Nintendo one. Drawn in the text colour around
 * them, so a game's own colours apply. See docs/games/controllers.md.
 */

const SHAPES: Record<string, string> = {
    "button-a": '<path d="M8 8l8 8M16 8l-8 8"/>',
    "button-b": '<circle cx="12" cy="12" r="4.6"/>',
    "button-x": '<path d="M7.9 7.9h8.2v8.2H7.9z"/>',
    "button-y": '<path d="M12 7l5 8.6H7z"/>',
};
const ARMS: Record<string, string> = {
    "dpad-up": "M10 9.4V5h4v4.4L12 11.6z",
    "dpad-down": "M10 14.6V19h4v-4.4L12 12.4z",
    "dpad-left": "M9.4 10H5v4h4.4L11.6 12z",
    "dpad-right": "M14.6 10H19v4h-4.4L12.4 12z",
};
/** The four buttons of a Nintendo pad, by where they are. */
const PLACES: Record<string, [number, number]> = {
    "button-a": [19, 12],
    "button-b": [12, 19],
    "button-x": [5, 12],
    "button-y": [12, 5],
};
const escapeText = (text: string) =>
    text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const wrap = (width: number, label: string, body: string) =>
    `<svg viewBox="0 0 ${width} 24" width="${
        width / 24
    }em" height="1em" role="img" aria-label="${escapeText(
        label
    )}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/**
 * One button as an SVG string, one em high (longer names are wider).
 * `name` is a game.json button, or `left-stick`, `right-stick`, `dpad`. A
 * player who moved the button sees the one they press now. For a menu's own
 * press and back, `menu-select` and `menu-back`.
 */
export function padGlyph(
    name: string,
    family: PadFamily = currentFamily(),
    { group, exact }: DrawnButton = {}
): string {
    if (!exact) name = drawnButton(name, group);
    const ring = '<circle cx="12" cy="12" r="10.6" stroke-opacity=".45"/>';
    const letter = (text: string, x = 12, size = 11) =>
        `<text x="${x}" y="12" dy=".36em" text-anchor="middle" font-family="inherit" font-weight="600" font-size="${size}" fill="currentColor" stroke="none">${escapeText(
            text
        )}</text>`;
    if (name === "left-stick" || name === "right-stick")
        return wrap(
            24,
            name === "left-stick" ? "Left stick" : "Right stick",
            `${ring}<circle cx="12" cy="12" r="6.4"/>${letter(
                name === "left-stick" ? "L" : "R",
                12,
                8.5
            )}`
        );
    if (name === "dpad" || ARMS[name])
        return wrap(
            24,
            name === "dpad"
                ? "D-pad"
                : buttonLabel(name, family, { exact: true }),
            Object.entries(ARMS)
                .map(
                    ([arm, d]) =>
                        `<path d="${d}" stroke-width="1.2"${
                            name === arm ? ' fill="currentColor"' : ""
                        }${
                            name === "dpad" || name === arm
                                ? ""
                                : ' stroke-opacity=".45"'
                        }/>`
                )
                .join("")
        );
    const label = buttonLabel(name, family, { exact: true });
    if (family === "playstation" && SHAPES[name])
        return wrap(24, label, ring + SHAPES[name]);
    // One Joy-Con on its side: which of the four, not the letter lying down.
    if (/^joy-con-/.test(family) && PLACES[name])
        return wrap(
            24,
            label,
            `<g>${Object.entries(PLACES)
                .map(
                    ([one, [x, y]]) =>
                        `<circle cx="${x}" cy="${y}" r="3.7" stroke-width="1.3"${
                            one === name
                                ? ' fill="currentColor"'
                                : ' stroke-opacity=".45"'
                        }/>`
                )
                .join("")}</g>`
        );
    if (
        (name === "button-start" || name === "button-select") &&
        !/^(switch|joy-con)/.test(family)
    )
        return wrap(
            24,
            label,
            name === "button-start"
                ? `${ring}<path d="M8 9h8M8 12h8M8 15h8" stroke-width="1.5"/>`
                : `${ring}<path d="M7.6 7.6h6v6h-6zM10.4 13.6v2.8h6v-6h-2.8" stroke-width="1.4"/>`
        );
    if (label.length === 1) return wrap(24, label, ring + letter(label));
    const width = Math.max(32, 14 + label.length * 9);
    return wrap(
        width,
        label,
        `<rect x="1.4" y="2.4" width="${
            width - 2.8
        }" height="19.2" rx="7" stroke-opacity=".45"/>${letter(
            label,
            width / 2,
            10.5
        )}`
    );
}
