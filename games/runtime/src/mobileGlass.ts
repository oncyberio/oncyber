/** Only sample while the controller can actually use a backdrop filter. */
export const mobileGlassQuery =
    "(min-height:320px) and (prefers-reduced-transparency:no-preference)";

// Measure the document drawing the controls. This is frame cadence, not
// GPU time. Avoid per-frame allocations, style reads and iframe messages.
export function mobileGlassBudget() {
    let lean = false;
    let retry = 8;
    let restored = -Infinity;
    let last = -1,
        start = -1,
        frames = 0,
        streak = 0;

    function pause() {
        last = start = -1;
        frames = streak = 0;
    }

    /** Report a mode only when it changes. A long gap breaks the sample. */
    function sample(now: number): boolean | undefined {
        if (last < 0 || now - last > 250 || now <= last) {
            pause();
            last = start = now;
            return;
        }
        last = now;
        frames++;
        const elapsed = now - start;
        if (elapsed < 1000) return;
        const fps = (frames * 1000) / elapsed;
        frames = 0;
        start = now;

        if (lean ? fps >= 55 : fps < 45) streak++;
        else streak = 0;
        if (streak < (lean ? retry : 2)) return;
        streak = 0;
        lean = !lean;
        if (lean) {
            // If restoring blur immediately costs frames, try less often.
            retry = now - restored < 15000 ? Math.min(60, retry * 2) : 8;
        } else {
            restored = now;
        }
        return lean;
    }
    return { sample, pause };
}

export function monitorMobileGlass(root: HTMLElement, signal: AbortSignal) {
    const media = window.matchMedia?.(mobileGlassQuery);
    if (
        !media?.addEventListener ||
        !(
            window.CSS?.supports?.("backdrop-filter", "blur(4px)") ||
            window.CSS?.supports?.("-webkit-backdrop-filter", "blur(4px)")
        )
    )
        return;

    const budget = mobileGlassBudget();
    let frame: number | undefined;
    function tick(now: number) {
        const lean = budget.sample(now);
        if (lean !== undefined) root.toggleAttribute("data-lean-ui", lean);
        frame = requestAnimationFrame(tick);
    }
    function stop() {
        if (frame !== undefined) cancelAnimationFrame(frame);
        frame = undefined;
        budget.pause();
    }
    function sync() {
        if (signal.aborted || root.hidden || document.hidden || !media.matches)
            return stop();
        if (frame === undefined) frame = requestAnimationFrame(tick);
    }
    signal.addEventListener("abort", stop, { once: true });
    media.addEventListener("change", sync, { signal });
    document.addEventListener("visibilitychange", sync, { signal });
    window.addEventListener("pagehide", stop, { signal });
    window.addEventListener("pageshow", sync, { signal });
    sync();
    return sync;
}
