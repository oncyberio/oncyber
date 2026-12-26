import { useCallback, useEffect, useRef, useState } from "react";

export type JumpPhase = "loading" | "turning" | "arriving";
export const orbitMs = 760;
export const revealMs = 300;

/** A direct lobby link has no stage to leave. For Jump In keep the same
 * avatar until the lobby has actually rendered the visitor's model. */
export function useJump(inside: boolean, ready: boolean, closing: boolean) {
    const [phase, set] = useState<JumpPhase>();
    const entered = useRef(false);
    const finish = useCallback(() => set(undefined), []);
    const start = useCallback(() => {
        entered.current = false;
        set("loading");
    }, []);
    useEffect(() => {
        if (!phase) return;
        if (inside) entered.current = true;
        if (closing || (entered.current && !inside)) return finish();
        if (!inside || !ready) {
            // Even a chunk that never resolves must expose Retry/Exit.
            const timeout = window.setTimeout(finish, inside ? 12500 : 3500);
            return () => clearTimeout(timeout);
        }
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
            return finish();
        if (phase === "loading") {
            set("turning");
            return;
        }
        const timer = window.setTimeout(
            () => {
                if (phase === "turning") set("arriving");
                else finish();
            },
            phase === "turning" ? orbitMs : revealMs
        );
        return () => clearTimeout(timer);
    }, [phase, inside, ready, closing, finish]);
    return { phase, start, finish };
}
