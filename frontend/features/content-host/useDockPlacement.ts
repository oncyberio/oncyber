import { useLayoutEffect, type RefObject } from "react";

// More's children can be inside a display:contents wrapper, or mounted
// outside the shell (the controller host). Follow the actual row on resize.
export function observeDockHeight(panel?: HTMLElement | null) {
    if (!panel || typeof ResizeObserver === "undefined") return;
    const host = panel.closest("[data-experience-chrome], #lobby-controls");
    const dock =
        (host ?? panel.parentElement)?.querySelector<HTMLElement>(
            ":scope > .experience-dock, :scope > .lobby-dock"
        ) ??
        panel.ownerDocument.querySelector<HTMLElement>(
            "[data-experience-chrome] > .experience-dock, #lobby-controls[data-visible] > .lobby-dock"
        );
    if (!dock) return;
    if (!host) {
        const gap = getComputedStyle(dock).getPropertyValue("--dock-label-gap");
        if (gap) panel.style.setProperty("--dock-label-gap", gap);
    }
    const observer = new ResizeObserver(([entry]) => {
        panel.style.setProperty(
            "--more-dock-height",
            `${entry.contentRect.height}px`
        );
    });
    observer.observe(dock);
    return () => observer.disconnect();
}

export function useDockPlacement(ref: RefObject<HTMLElement>, active = true) {
    useLayoutEffect(() => {
        if (active) return observeDockHeight(ref.current);
    }, [ref, active]);
}
