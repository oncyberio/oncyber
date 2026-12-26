import type { UserContextState } from "@components/context/UserContext";
import type { LobbyTravelView } from "@features/lobby/lobbyJourneyProtocol";
import { baseTokens } from "@styles/tokens/base";

const PREPARE_MS = 800;
const ROUTE_MS = 4000;

interface ConsoleReturn {
    game: string;
    view: LobbyTravelView;
    overlay: HTMLElement;
    finish(): void;
}

/** Start loading during the game's fade. A missing chunk cannot block exit. */
export const loadReturnFigure = () =>
    import("@features/landing-carousel/console/returnFigure").catch(() => null);

let active: ConsoleReturn | undefined;
let waiting: ConsoleReturn | undefined;

/** A single Home mount can take the shot. The expiry still runs after claim. */
export function claimConsoleReturn(): ConsoleReturn | undefined {
    const shot = waiting;
    waiting = undefined;
    return shot;
}

/** While the game still holds its last frame, stage the same view in a
 * document-owned layer that can survive the change of page. */
export function prepareConsoleReturn(
    game: string,
    view: LobbyTravelView,
    user: UserContextState,
    figure = loadReturnFigure()
) {
    active?.finish();
    const overlay = document.createElement("div");
    overlay.dataset.consoleReturn = "";
    overlay.setAttribute("aria-hidden", "true");
    Object.assign(overlay.style, {
        position: "fixed",
        inset: "0",
        zIndex: "2147483100",
        pointerEvents: "none",
        background: baseTokens.color.black,
        opacity: "0",
    });
    document.body.append(overlay);

    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    let resolve: () => void;
    const ready = new Promise<void>((done) => {
        resolve = done;
    });
    function finish() {
        if (active !== shot) return;
        active = waiting = undefined;
        clearTimeout(timer);
        controller.abort();
        overlay.remove();
        resolve();
    }
    const shot = { game, view, overlay, finish };
    let routing = false;
    active = shot;

    function reveal(rendered: boolean) {
        if (signal.aborted) return;
        clearTimeout(timer);
        overlay.style.opacity = "1";
        if (!rendered) {
            // Late model loads must never paint over the fallback or Home.
            controller.abort();
            if (
                overlay.animate &&
                !window.matchMedia?.("(prefers-reduced-motion: reduce)")
                    ?.matches
            ) {
                try {
                    overlay.animate(
                        [{ opacity: 0 }, { opacity: 1 }],
                        baseTokens.motion.fast
                    );
                    timer = setTimeout(resolve, baseTokens.motion.fast);
                    return;
                } catch {
                    // Animation support is optional.
                }
            }
        }
        resolve();
    }
    timer = setTimeout(() => reveal(false), PREPARE_MS);
    void figure
        .then((module) => {
            if (!module) return reveal(false);
            if (!signal.aborted)
                return module.prepareReturnFigure(view, overlay, signal, user);
        })
        .then(
            () => reveal(true),
            () => reveal(false)
        );

    return {
        ready,
        finish,
        /** An unmount after routing is expected. Home now owns the overlay. */
        cancelPreparation() {
            if (!routing) finish();
        },
        /** Called just before router.replace, when Home may start mounting. */
        route() {
            if (active !== shot) return false;
            routing = true;
            waiting = shot;
            timer = setTimeout(finish, ROUTE_MS);
            return true;
        },
    };
}
