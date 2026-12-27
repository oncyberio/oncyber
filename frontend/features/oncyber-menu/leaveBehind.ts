import { startScreen as start } from "@styles/tokens/startScreen";

/**
 * A picture of something that is going, which goes on leaving for a moment
 * after it: the menu and its panels are gone at once, with the focus and the
 * keys back where they belong, and only this is still seen on its way out.
 * How it goes is in the styles, under `[data-leaving]`.
 */
export function leaveBehind(node: HTMLElement | null, into?: HTMLElement) {
    if (
        !node?.isConnected ||
        typeof matchMedia !== "function" ||
        matchMedia("(prefers-reduced-motion: reduce)").matches
    )
        return;
    const { activeElement } = node.ownerDocument;
    const chosen = node.contains(activeElement) ? activeElement : null;
    // Nothing has the focus in a picture: this is where it was.
    chosen?.setAttribute("data-chosen", "");
    const ghost = node.cloneNode(true) as HTMLElement;
    chosen?.removeAttribute("data-chosen");
    // No panel of the page's, and none of its names twice.
    for (const name of [
        "role",
        "aria-modal",
        "aria-label",
        "tabindex",
        "data-oncyber-menu",
        "data-machine",
        "data-zone",
        "data-hold-back",
    ])
        ghost.removeAttribute(name);
    for (const one of [ghost, ...ghost.querySelectorAll("[id], [name]")]) {
        one.removeAttribute("id");
        one.removeAttribute("name");
    }
    ghost.setAttribute("data-leaving", "");
    ghost.setAttribute("aria-hidden", "true");
    ghost.setAttribute("inert", "");
    (into ?? node.ownerDocument.body).append(ghost);
    // A copy starts at the top of its lists.
    const copies = ghost.querySelectorAll("*");
    node.querySelectorAll("*").forEach((one, i) => {
        if (one.scrollTop) copies[i].scrollTop = one.scrollTop;
    });
    setTimeout(() => ghost.remove(), start.goMs);
    return ghost;
}
