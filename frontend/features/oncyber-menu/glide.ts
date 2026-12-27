import { css } from "styled-components";
import { baseTokens as base } from "@styles/tokens";
import { startScreen as start } from "@styles/tokens/startScreen";

/**
 * What is chosen fills white, and the white goes along: one piece of it
 * moves from the last choice to the next, instead of going out in one place
 * and on in another. It takes the size and the corners of whatever it is
 * behind, so it goes from a row to a small button in it as well.
 */
export function glide(box: HTMLElement, what: string) {
    // Behind everything in there; React never looks at it.
    const white = box.ownerDocument.createElement("i");
    white.className = "glide";
    white.setAttribute("aria-hidden", "true");
    box.append(white);
    box.setAttribute("data-glides", "");
    let on: HTMLElement | null = null;

    const place = (moves: boolean) => {
        if (!on?.isConnected) return;
        let x = 0;
        let y = 0;
        // By the layout, so it is right too while its panel is coming in.
        for (
            let one: HTMLElement | null = on;
            one && one !== box;
            one = one.offsetParent as HTMLElement | null
        ) {
            x += one.offsetLeft;
            y += one.offsetTop;
        }
        white.toggleAttribute("data-moves", moves);
        Object.assign(white.style, {
            transform: `translate(${x}px, ${y}px)`,
            width: `${on.offsetWidth}px`,
            height: `${on.offsetHeight}px`,
            borderRadius: getComputedStyle(on).borderTopLeftRadius,
        });
    };
    const enter = ({ target }: FocusEvent) => {
        const next = (target as Element).closest<HTMLElement>(what);
        const from = on;
        on = next && box.contains(next) ? next : null;
        white.toggleAttribute("data-on", !!on);
        // From elsewhere on the screen it is simply there.
        if (on) place(!!from);
    };
    const leave = ({ relatedTarget }: FocusEvent) => {
        if (box.contains(relatedTarget as Node | null)) return;
        on = null;
        white.removeAttribute("data-on");
    };
    box.addEventListener("focusin", enter);
    box.addEventListener("focusout", leave);
    const sizes =
        typeof ResizeObserver === "function"
            ? new ResizeObserver(() => place(false))
            : null;
    sizes?.observe(box);
    const { activeElement } = box.ownerDocument;
    if (box.contains(activeElement))
        enter({ target: activeElement } as unknown as FocusEvent);
    return () => {
        box.removeEventListener("focusin", enter);
        box.removeEventListener("focusout", leave);
        sizes?.disconnect();
        box.removeAttribute("data-glides");
        white.remove();
    };
}

/** For the box: the white itself, under what is written there. */
export const glides = css`
    isolation: isolate;
    > .glide {
        position: absolute;
        z-index: -1;
        left: 0;
        top: 0;
        background: ${base.color.white};
        opacity: 0;
        pointer-events: none;
        transition: opacity ${base.motion.fast}ms ease;
        &[data-on]:not([data-touch] *) {
            opacity: 1;
        }
        &[data-moves] {
            transition: opacity ${base.motion.fast}ms ease,
                transform ${start.glideMs}ms ${start.easeOut},
                width ${start.glideMs}ms ${start.easeOut},
                height ${start.glideMs}ms ${start.easeOut},
                border-radius ${start.glideMs}ms ${start.easeOut};
        }
    }
`;
