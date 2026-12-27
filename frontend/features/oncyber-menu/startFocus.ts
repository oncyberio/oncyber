import { isTypingTarget } from "@features/games/contract/gameInput";
import {
    focusables,
    moveFocus,
    nextBox,
    type Direction,
} from "../../../games/runtime/src/padMenu";

/**
 * Where a step leads on the Start screen, by arrow key, d-pad or stick. The
 * focus is the browser's own, so what is chosen is what a press, Tab and a
 * screen reader are on. The screen has four parts (`data-zone`): the places
 * on top, the big words, the panel beside them, the tools along the bottom.
 */
export type Zone = "places" | "words" | "panel" | "tools";

const box = (element: HTMLElement) => element.getBoundingClientRect();
export const inZone = (root: ParentNode, zone: Zone): HTMLElement[] =>
    Array.from(
        root.querySelectorAll<HTMLElement>(`[data-zone="${zone}"]`)
    ).flatMap((part) => focusables(part));
export const zoneOf = (element: Element | null) =>
    element?.closest<HTMLElement>("[data-zone]")?.dataset.zone as
        | Zone
        | undefined;

/** "back": out of the panel, the way it was opened. */
export type Step = "moved" | "back" | null;

/** A list that is only read goes on past the last row to choose. */
function scrolls(panel: HTMLElement, by: 1 | -1) {
    const rows = panel.querySelector<HTMLElement>(".rows");
    if (!rows) return false;
    const { scrollTop, scrollHeight, clientHeight } = rows;
    const left = by > 0 ? scrollHeight - clientHeight - scrollTop : scrollTop;
    if (left < 2) return false;
    rows.scrollBy({ top: by * clientHeight * 0.4, behavior: "smooth" });
    return true;
}
/** The list has been scrolled on past this one, which is still chosen. */
const pastRow = (at: HTMLElement) => {
    const rows = at.closest<HTMLElement>(".rows");
    return !!rows && box(at).top < box(rows).top - 1;
};

/** Moves the focus one step inside the open Start screen. */
export function step(root: HTMLElement, direction: Direction): Step {
    const at = document.activeElement as HTMLElement | null;
    const zone = root.contains(at) ? zoneOf(at) : undefined;
    const to = (next: HTMLElement | undefined): Step => {
        if (!next || next === at) return null;
        next.focus({ preventScroll: true });
        next.scrollIntoView?.({ block: "nearest", inline: "nearest" });
        return "moved";
    };
    /** The one the way leads to in another part, seen from here. */
    const nearest = (part: Zone) => {
        const all = inZone(root, part);
        // Up leads to the places. The way back is in the corner beside them.
        const places = all.filter((one) => !one.matches("[data-menu-back]"));
        const there = places.length ? places : all;
        return there[nextBox(box(at), there.map(box), direction)] ?? there[0];
    };
    const words = () => {
        const all = inZone(root, "words");
        return all.find((one) => one.hasAttribute("data-kept")) ?? all[0];
    };
    // With a panel open the words are out of reach: the panel is the middle.
    const middle = () => {
        const panel = inZone(root, "panel");
        return direction === "up" && panel.length
            ? panel[panel.length - 1]
            : panel[0] ?? words();
    };
    const beside = (part: Zone, by: 1 | -1) => {
        const all = inZone(root, part);
        return all[all.indexOf(at) + by];
    };

    switch (zone) {
        case "words":
            if (direction === "right") {
                if (!at.hasAttribute("data-opens")) return null;
                at.click();
                return "moved";
            }
            if (direction === "left") return null;
            return to(
                beside("words", direction === "down" ? 1 : -1) ??
                    nearest(direction === "down" ? "tools" : "places")
            );
        case "places":
            if (direction === "up") return null;
            if (direction === "down") return to(middle());
            return to(beside("places", direction === "right" ? 1 : -1));
        case "tools": {
            if (direction === "left" || direction === "right")
                return to(beside("tools", direction === "right" ? 1 : -1));
            // On a phone they stand in rows.
            const all = inZone(root, "tools");
            const next = all[nextBox(box(at), all.map(box), direction)];
            return to(next ?? (direction === "up" ? middle() : undefined));
        }
        case "panel": {
            const panel = at.closest<HTMLElement>("[data-zone]");
            const slider =
                (at as HTMLInputElement).type === "range" &&
                (direction === "left" || direction === "right");
            if (!isTypingTarget(at) || slider) {
                const by = direction === "down" ? 1 : -1;
                const along = direction === "down" || direction === "up";
                // Further down a list than its last row: back up it first.
                const past = along && pastRow(at);
                if (past && scrolls(panel, by)) return "moved";
                if (!past && moveFocus(panel, direction)) return "moved";
                if (by > 0 && scrolls(panel, by)) return "moved";
            }
            if (isTypingTarget(at)) {
                // Up and down leave a field; left and right are its own.
                if (direction === "left" || direction === "right") return null;
                const next = beside("panel", direction === "down" ? 1 : -1);
                if (next) return to(next);
            }
            if (direction === "left") return "back";
            return direction === "down" ? to(nearest("tools")) : null;
        }
        default:
            return to(middle() ?? inZone(root, "tools")[0]);
    }
}

/** Onto the first or the last of the part the focus is in. */
export function toEnd(root: HTMLElement, last: boolean) {
    const all = inZone(root, zoneOf(document.activeElement) ?? "words");
    all[last ? all.length - 1 : 0]?.focus({ preventScroll: true });
}
