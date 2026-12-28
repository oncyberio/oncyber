/**
 * Live editing: a new version of the game's code replaces the running one
 * in the open page, through the lifecycle, without reloading the frame
 * (docs/games/live.md).
 *
 * A `LiveSession` stands where a `RuntimeSession` would, with the same
 * methods, so a game's host changes one line to take swaps. A swap:
 *
 *   1. the running version `suspend()`s: what it returns is the state;
 *   2. it is disposed, and the new version is made from its factory;
 *   3. the new version `prepare()`s and `enter()`s with the visit's
 *      continuity (the same one the first version entered with), then is
 *      handed the state through `suspend()` and `restore(state)`;
 *   4. it runs on trial for `TRIAL_FRAMES` frames.
 *
 * If any step of the new version throws, or a frame on trial does, the
 * version that was running is made again from its factory and given the
 * same state: bad code never stays on the page. One swap runs at a time;
 * a newer version waiting replaces an older one waiting.
 *
 * Code reaches the frame as an address on the page's site (`live-code`),
 * which `connectLive` imports as a module. Modules that must be one instance for
 * every version (three.js: the renderer, scene objects and materials the
 * versions share) are the host's, handed out by `shareModules`; a draft
 * bundle reads them from there instead of carrying its own copy.
 */
import {
    RuntimeSession,
    type Continuity,
    type GameFactory,
    type GraphicsSurface,
    type Json,
    type Phase,
    type RuntimeOptions,
} from "./index.ts";
import type { Trip } from "./contract.ts";
import { GAME_MESSAGE_PREFIX } from "./contract.ts";
import { pageOrigin } from "./pageOrigin.ts";
import { PartyMirror } from "./partyMirror.ts";

/** Frames a new version plays before it is kept. */
export const TRIAL_FRAMES = 20;

/** A failing driver must not put the frame in an endless restart loop. */
export const MAX_GRAPHICS_RECOVERIES = 3;

interface LiveOptions extends RuntimeOptions {
    /** Each draft's outcome, for the page. */
    onSwap?(swap: LiveSwap): void;
    /** A replacement failed and the game can no longer continue. */
    onError?(error: unknown): void;
}
interface Draft {
    factory: GameFactory;
    version: string;
    at: number;
}

/** How a swap went, as the page is told (`live-status`). */
export interface LiveSwap {
    version: string;
    /** applied: running now. failed: never ran; the old version carries on. */
    state: "applied" | "failed" | "rolled-back";
    /** From the code arriving to the new version running. */
    ms: number;
    error?: string;
    /**
     * Where in the draft the error was thrown: lines and columns of the
     * draft's module, innermost first, as `[line, column, line, column,
     * ...]`. The tool that sent the draft turns them back into the game's
     * own files and lines (`oncyber live`).
     */
    where?: number[];
    /** The error's stack, as thrown: kept in the frame, never sent on. */
    stack?: string;
}

const message = (error: unknown) =>
    (error instanceof Error
        ? `${error.name}: ${error.message}`
        : String(error)
    ).slice(0, 2000);

const stackOf = (error: unknown) =>
    error instanceof Error && typeof error.stack === "string"
        ? error.stack.slice(0, 8000)
        : undefined;

/** How many of the draft's frames are said of an error. */
export const WHERE_FRAMES = 6;

/**
 * The frames of `stack` that are in the module at `href`, innermost first,
 * as `[line, column, ...]`. Every browser ends a frame with the module's
 * address, a line and a column.
 */
export function draftFrames(
    stack: string | undefined,
    href: string | undefined
): number[] {
    if (!stack || !href) return [];
    const where: number[] = [];
    let at = 0;
    while (where.length < WHERE_FRAMES * 2) {
        const found = stack.indexOf(href, at);
        if (found < 0) break;
        at = found + href.length;
        const place = /^:(\d{1,7}):(\d{1,7})/.exec(stack.slice(at, at + 20));
        if (place) where.push(Number(place[1]), Number(place[2]));
    }
    return where;
}

export class LiveSession {
    private current: RuntimeSession;
    private mirror: PartyMirror;
    private factory: GameFactory;
    private continuity: Continuity | null = null;
    private running: Promise<void> | null = null;
    private stopped = false;
    private lost = false;
    private recoveries = 0;
    private replacing: Phase | null = null;
    private building: RuntimeSession | null = null;
    private fatal: unknown = null;
    private waiting: Draft | null = null;
    private trial: {
        left: number;
        factory: GameFactory;
        state: Json;
        version: string;
        at: number;
    } | null = null;
    private paused: { paused: boolean; reason: string } = {
        paused: false,
        reason: "",
    };
    /** The version running: "" for the one the frame was built with. */
    version = "";

    private options: LiveOptions;

    constructor(factory: GameFactory, options: LiveOptions) {
        this.options = options;
        this.factory = factory;
        this.current = this.make(factory);
        this.mirror = new PartyMirror();
    }

    private deviceLost(signal: AbortSignal, canvas: unknown) {
        if (
            this.stopped ||
            signal.aborted ||
            this.lost ||
            canvas !== this.options.graphics.canvas
        )
            return;
        this.lost = true;
        this.building?.interruptGraphics?.();
        this.next();
    }

    private make(factory: GameFactory) {
        // Width, height and pixel ratio stay live on the host's surface.
        // Give each renderer its own callback. A disposed renderer can
        // still report loss when its device goes away.
        return new RuntimeSession((context) => {
            const { signal, graphics: host } = context;
            const graphics = new Proxy<GraphicsSurface>(host, {
                get: (surface, key) =>
                    key === "deviceLost"
                        ? this.deviceLost.bind(this, signal, surface.canvas)
                        : Reflect.get(surface, key),
            });
            return factory({ ...context, graphics });
        }, this.options);
    }

    private replaceCanvas() {
        if (this.recoveries >= MAX_GRAPHICS_RECOVERIES)
            throw new Error("GRAPHICS_RECOVERY_LIMIT");
        const graphics = this.options.graphics;
        // Once a canvas has a context its API cannot change. Keep the
        // element's attributes and position in the page, never reload it.
        const old = graphics.canvas as HTMLCanvasElement;
        const canvas = old.cloneNode(false);
        old.replaceWith(canvas);
        graphics.canvas = canvas;
        graphics.webgl = true;
        delete graphics.device;
        delete graphics.context;
        this.recoveries++;
        this.lost = false;
    }

    get phase(): Phase {
        if (this.stopped) return "disposed";
        if (this.fatal) return "failed";
        return this.replacing ?? this.current.phase;
    }
    get frames() {
        return this.current.frames;
    }
    /** What the running version threw, when its own code ended it. */
    get failure(): unknown {
        return this.fatal ?? this.current.failure;
    }
    get inputPaused() {
        return this.current.inputPaused;
    }
    /** Whether a swap is under way (the frame holds its last picture). */
    get swapping() {
        return !!this.running;
    }

    // One queue for the host, drafts and device loss. In particular an
    // enter sent while a ready game is rebuilding must reach its successor.
    private serial(run: () => Promise<void>) {
        const task = (this.running ?? Promise.resolve()).then(() => {
            if (this.stopped) throw new Error("RUNTIME_DISPOSED");
            if (this.fatal) throw this.fatal;
            return run();
        });
        this.running = task;
        const finish = () => {
            if (this.running !== task) return;
            this.running = null;
            this.next();
        };
        task.then(finish, finish);
        return task;
    }

    prepare() {
        return this.serial(() => this.start());
    }
    enter(continuity: Continuity) {
        const visit = JSON.parse(JSON.stringify(continuity));
        return this.serial(() => this.start(visit));
    }
    private async start(visit?: Continuity) {
        if (visit) this.continuity = visit;
        if (!this.lost) {
            this.building = this.current;
            try {
                if (visit) await this.current.enter(visit);
                else await this.current.prepare();
            } catch (error) {
                if (!this.lost) throw error;
            } finally {
                this.building = null;
            }
        }
        // No game state yet. Finish the host's original call with a new
        // instance, replaying enter only if the visit has been received.
        if (this.lost) await this.replace(false);
    }
    suspend() {
        return this.serial(() => this.current.suspend());
    }
    restore() {
        return this.serial(() => this.current.restore());
    }
    party(trip: Trip | null) {
        if (!this.running) this.current.party(trip);
    }
    setInputPaused(paused: boolean, reason = "page") {
        this.paused = { paused, reason };
        this.current.setInputPaused(paused, reason);
    }
    /** `player`: someone beside the visitor, as in RuntimeSession.action. */
    action(action: string, value = 1, player = "") {
        if (!this.running) this.current.action(action, value, player);
    }
    delta(action: string, value: number) {
        if (!this.running) this.current.delta(action, value);
    }
    clearInput() {
        this.current.clearInput();
    }
    inspect() {
        return {
            ...(this.current.inspect() as object),
            ...(this.fatal ? { hostPhase: this.phase } : {}),
            hostLiveVersion: this.version,
            hostGraphicsRecoveries: this.recoveries,
        } as Json;
    }
    async dispose() {
        this.stopped = true;
        this.mirror.dispose();
        this.waiting = null;
        this.building?.interruptGraphics?.();
        await this.running?.catch(() => undefined);
        return this.current.dispose();
    }

    tick(seconds: number) {
        if (this.running || this.stopped || this.fatal) return;
        try {
            this.current.tick(seconds);
        } catch (error) {
            const trial = this.trial;
            if (!trial || this.current.phase !== "failed") throw error;
            // A version on trial that throws goes; the one before comes back.
            this.trial = null;
            this.serial(() => this.rollback(trial, error));
            return;
        }
        if (this.current.phase === "entered")
            this.mirror.drawn(this.options.graphics.canvas);
        if (this.trial && --this.trial.left <= 0) this.trial = null;
    }

    /** Queue a new version. The outcome goes to `onSwap`. */
    swap(factory: GameFactory, version: string) {
        this.waiting = { factory, version, at: Date.now() };
        this.next();
    }

    private next() {
        if (this.running || this.stopped || this.fatal || !this.current) return;
        const phase = this.current.phase;
        if (this.lost && ["ready", "entered", "suspended"].includes(phase)) {
            this.serial(() => this.replace(phase !== "ready"));
            return;
        }
        // Swapped only once the visit is under way; until then the new
        // version waits (and the newest of those wins).
        if (!this.waiting || (phase !== "entered" && phase !== "suspended"))
            return;
        const job = this.waiting;
        this.waiting = null;
        this.serial(() => this.replace(true, job));
    }

    /** A session of `factory` in the state `state`, as `phase` was. */
    private async revive(
        factory: GameFactory,
        state?: Json,
        suspended = false
    ) {
        // If a replacement itself loses its device, keep the original
        // snapshot. Its half-built replacement has nothing useful to save.
        for (;;) {
            if (this.stopped) throw new Error("RUNTIME_DISPOSED");
            if (this.lost) this.replaceCanvas();
            const session = this.make(factory);
            this.building = session;
            try {
                if (!this.lost) await session.prepare();
                if (this.continuity && !this.lost && !this.stopped) {
                    await session.enter(this.continuity);
                    if (state !== undefined && !this.lost && !this.stopped) {
                        await session.suspend();
                        await session.restore(state);
                        if (suspended) await session.suspend();
                    }
                }
                if (!this.lost && !this.stopped) {
                    if (this.paused.paused)
                        session.setInputPaused(true, this.paused.reason);
                    return session;
                }
            } catch (error) {
                if (!this.lost) {
                    await session.dispose().catch(() => undefined);
                    throw error;
                }
            } finally {
                this.building = null;
            }
            await session.dispose().catch(() => undefined);
        }
    }

    private async replace(entered: boolean, job?: Draft) {
        const old = this.current;
        const suspended = old.phase === "suspended";
        this.replacing = entered ? old.phase : "preparing";
        try {
            // Some games can rebuild only their renderer, keeping even a
            // running match and its connections. No second enter or pause.
            if (entered && !job && old.rebuildGraphics) {
                this.building = old;
                old.clearInput();
                while (this.lost && !this.stopped) {
                    this.replaceCanvas();
                    try {
                        await old.rebuildGraphics();
                    } catch (error) {
                        if (!this.lost) throw error;
                    }
                }
                return;
            }
            if (entered && !suspended) await old.suspend();
            await old.dispose().catch(() => undefined);
            if (job) await this.draft(job, old.savedState, suspended);
            else
                this.current = await this.revive(
                    this.factory,
                    entered ? old.savedState : undefined,
                    suspended
                );
        } catch (error) {
            if (!this.stopped) {
                this.fatal = error;
                await old.dispose().catch(() => undefined);
                this.options.onError?.(error);
            }
            throw error;
        } finally {
            this.building = null;
            this.replacing = null;
        }
    }

    private async draft(job: Draft, state: Json, suspended: boolean) {
        const before = { factory: this.factory, version: this.version };
        try {
            this.current = await this.revive(job.factory, state, suspended);
            this.factory = job.factory;
            this.version = job.version;
            this.trial = {
                left: TRIAL_FRAMES,
                factory: before.factory,
                state,
                version: before.version,
                at: job.at,
            };
            this.options.onSwap?.({
                version: job.version,
                state: "applied",
                ms: Date.now() - job.at,
            });
        } catch (error) {
            this.current = await this.revive(before.factory, state, suspended);
            this.options.onSwap?.({
                version: job.version,
                state: "failed",
                ms: Date.now() - job.at,
                error: message(error),
                stack: stackOf(error),
            });
        }
    }

    private async rollback(
        trial: {
            factory: GameFactory;
            state: Json;
            version: string;
            at: number;
        },
        error: unknown
    ) {
        const failed = this.version;
        await this.current.dispose().catch(() => undefined);
        this.current = await this.revive(trial.factory, trial.state, false);
        this.factory = trial.factory;
        this.version = trial.version;
        this.options.onSwap?.({
            version: failed,
            state: "rolled-back",
            ms: Date.now() - trial.at,
            error: message(error),
            stack: stackOf(error),
        });
    }
}

/** Where a draft bundle finds the host's shared modules. */
export const SHARED_MODULES = "__oncyberShared";

/**
 * Hand modules to every version of the game: `{ three: THREE, ... }`, by
 * the names the game imports them as. A draft bundle (scripts/games/live.mjs)
 * reads these names from here and carries no copy of its own.
 */
export function shareModules(modules: Record<string, unknown>) {
    const scope = globalThis as Record<string, unknown>;
    scope[SHARED_MODULES] = {
        ...((scope[SHARED_MODULES] as object) ?? {}),
        ...modules,
    };
}

export const KEPT_VALUES = "__oncyberKept";

/**
 * A value made once for the frame and handed to every version of the game
 * after: the renderer, a loaded model, a camera's tracker. A swap then
 * costs only what changed. Kept values are the frame's, not a version's:
 * a game's `dispose()` leaves them alone (it detaches what it added to
 * them). Outside live editing it is a plain cache, so the game's code is
 * the same either way. The store is on the frame's global, so a draft that
 * bundles its own copy of this file still reads the same values.
 */
export function kept<T>(key: string, make: () => T): T {
    const scope = globalThis as Record<string, unknown>;
    const store = (scope[KEPT_VALUES] ??= new Map()) as Map<string, unknown>;
    if (!store.has(key)) store.set(key, make());
    return store.get(key) as T;
}

/**
 * A draft as a module, from the page's site: its default export is the
 * game's factory. The page hands the frame a short-lived address on its own
 * origin for each draft (docs/games/live.md), which a game frame's policy
 * lets it load like the release's own files; any other address is refused.
 */
export async function importLiveModule(
    url: string,
    origin: string
): Promise<GameFactory> {
    let address: URL;
    try {
        address = new URL(url, origin);
    } catch {
        throw new Error("LIVE_CODE_INVALID: not an address");
    }
    if (address.origin !== origin)
        throw new Error("LIVE_CODE_INVALID: not the page's site");
    const module = await import(/* @vite-ignore */ address.href);
    if (typeof module.default !== "function")
        throw new Error(
            "LIVE_CODE_NO_FACTORY: the draft's default export is not the game's factory"
        );
    return module.default as GameFactory;
}

/**
 * The frame's end of live editing: hears drafts from the page
 * (`live-code`), imports each and swaps it in, and tells the page how each
 * went (`live-status`). Standalone there is no page and nothing comes.
 */
export function connectLive(
    session: Pick<LiveSession, "swap">,
    win: Window = window
) {
    const embedded = win.parent !== win;
    const origin = pageOrigin(win.location);
    let latest = "";
    /** The address each draft was loaded from: where its frames are found. */
    const loaded = new Map<string, string>();
    const post = (kind: string, data: object) => {
        if (embedded)
            win.parent.postMessage(
                { type: GAME_MESSAGE_PREFIX + kind, ...data },
                origin
            );
    };
    const receive = async (event: MessageEvent) => {
        if (event.source !== win.parent || event.origin !== origin) return;
        if (event.data?.type !== `${GAME_MESSAGE_PREFIX}live-code`) return;
        const version = String(event.data.version ?? "").slice(0, 64);
        if (!version || version === latest) return;
        latest = version;
        const url = String(event.data.url ?? "");
        try {
            const factory = await importLiveModule(url, origin);
            try {
                loaded.set(version, new URL(url, origin).href);
                // A few drafts' addresses are enough: a swap is told at once.
                if (loaded.size > 8)
                    loaded.delete(loaded.keys().next().value as string);
            } catch {
                // importLiveModule took it, so it parses.
            }
            // A newer draft came while this one loaded: that one runs.
            if (version === latest) session.swap(factory, version);
        } catch (error) {
            post("live-status", {
                version,
                state: "failed",
                ms: 0,
                error: message(error),
            });
        }
    };
    if (embedded) win.addEventListener("message", receive);
    return {
        embedded,
        /** Tell the page how a swap went: pass as the session's `onSwap`. */
        report(swap: LiveSwap) {
            const { stack, ...told } = swap;
            const where = draftFrames(stack, loaded.get(swap.version));
            post("live-status", where.length ? { ...told, where } : told);
        },
        stop() {
            win.removeEventListener("message", receive);
        },
    };
}
