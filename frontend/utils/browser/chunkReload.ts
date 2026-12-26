/**
 * A script chunk that fails to load (a network blip, or a deploy that
 * replaced the chunk while the page was open) leaves the page blank. Reload
 * once to fetch the current build; never loop.
 */

const KEY = "oncyber:chunk-reload";
/** A second failure this soon after reloading is not fixed by another one. */
const QUIET_MS = 60_000;

export function isChunkLoadError(reason: unknown): boolean {
    const error = reason as { name?: string; message?: string } | null;
    return (
        error?.name === "ChunkLoadError" ||
        /Loading (CSS )?chunk [\w-]+ failed|Failed to fetch dynamically imported module/i.test(
            error?.message || ""
        )
    );
}

/** Reloads the page for a chunk failure, at most once a minute. */
export function reloadForChunkError(
    reason: unknown,
    {
        // Left out, sessionStorage is used. Reading it can itself throw
        // when the browser denies storage, so that happens inside the
        // guarded block below.
        storage = undefined as
            | Pick<Storage, "getItem" | "setItem">
            | null
            | undefined,
        reload = () => window.location.reload(),
        now = Date.now(),
    } = {}
): boolean {
    if (!isChunkLoadError(reason)) return false;
    try {
        const store =
            storage !== undefined
                ? storage
                : typeof sessionStorage !== "undefined"
                ? sessionStorage
                : null;
        const last = Number(store?.getItem(KEY) || 0);
        if (now - last < QUIET_MS) return false;
        store?.setItem(KEY, String(now));
    } catch {
        // Storage unavailable: reloading could loop, so don't.
        return false;
    }
    reload();
    return true;
}

/**
 * Next handles the loader promise itself, so report the failure directly
 * instead of relying on a window event.
 */
export function withChunkReload<T>(
    loader: () => Promise<T>,
    report: (reason: unknown) => unknown = reloadForChunkError
): () => Promise<T> {
    return () =>
        loader().catch((error) => {
            report(error);
            throw error;
        });
}

// Webpack's prefetch hook creates a second promise for the same chunk.
// It can reject with the very same Error even after next/dynamic has
// handled it. Only an optional loader with its own retry UI opts in.
const locallyHandled = new WeakSet<object>();

export function withLocalChunkRetry<T>(loader: () => Promise<T>) {
    return withChunkReload(loader, (error) => {
        if (error instanceof Error && isChunkLoadError(error))
            locallyHandled.add(error);
    });
}

/** Watches for chunk failures; returns the cleanup. */
export function watchChunkErrors(target: Window = window): () => void {
    const onError = (event: ErrorEvent) => reloadForChunkError(event.error);
    const onRejection = (event: PromiseRejectionEvent) => {
        if (locallyHandled.has(event.reason)) {
            event.preventDefault();
            return;
        }
        reloadForChunkError(event.reason);
    };
    target.addEventListener("error", onError);
    target.addEventListener("unhandledrejection", onRejection);
    return () => {
        target.removeEventListener("error", onError);
        target.removeEventListener("unhandledrejection", onRejection);
    };
}
