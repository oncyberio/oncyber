import { useEffect, type RefObject } from "react";
import Router from "next/router";
import { offerRouteData, seedRouteData } from "@features/lobby/routeDataSeed";
import { registerConsoleTravel } from "@utils/consoleGameTravel";
import { captureWorldTravelFrame } from "@utils/nativeWorldTravel";
import type { LobbyTravelView } from "@features/lobby/lobbyJourneyProtocol";
import type { Character } from "./AvatarLooks";
import { connectionAllowsPrefetch } from "@features/lobby/enginePrefetch";
import { loadTravelAnimationPack } from "@features/lobby/travelAnimationPack";
import { gameFigure, requestGameFigure, type GameFigure } from "./gameFigure";
import { orbitMs } from "./useJump";

/** Start server props on the Play gesture. Next prefetch alone only
 * fetches the route script and middleware for this server-rendered page. */
export function gameDataUrl(
    href: string,
    origin: string,
    buildId: string,
    locale?: string
) {
    const url = new URL(href, origin);
    if (
        !buildId ||
        url.origin !== origin ||
        !/^\/games\/[a-z0-9_-]+\/?$/i.test(url.pathname)
    )
        return null;
    const prefix = locale ? "/" + encodeURIComponent(locale) : "";
    return (
        origin +
        "/_next/data/" +
        encodeURIComponent(buildId) +
        prefix +
        url.pathname.replace(/\/$/, "") +
        ".json" +
        url.search
    );
}

const preparedModels = new WeakMap<
    GameFigure["model"],
    ReturnType<GameFigure["prepare"]>
>();

function prepareOnce(figure: GameFigure) {
    let pending = preparedModels.get(figure.model);
    if (!pending) {
        pending = figure.prepare();
        preparedModels.set(figure.model, pending);
        void pending.catch(() => {
            if (preparedModels.get(figure.model) === pending)
                preparedModels.delete(figure.model);
        });
    }
    return pending;
}

function visibleFigure(root: HTMLElement) {
    for (const canvas of root.querySelectorAll<HTMLCanvasElement>(
        "[data-console-figure] canvas"
    )) {
        if (canvas.hidden || canvas.style.opacity === "0") continue;
        const figure = gameFigure(canvas)?.read();
        if (figure) return { canvas, figure };
    }
}

function reduceMotion() {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}

function mayWarm() {
    return (
        !document.hidden &&
        connectionAllowsPrefetch((navigator as any).connection)
    );
}

// The Home shell can outlive its router during a navigation or in previews.
async function prefetchPage(href: string, dataUrl?: string) {
    try {
        await Router.prefetch(href, undefined, { priority: true });
        if (dataUrl) await offerRouteData(dataUrl);
    } catch {
        // A normal route change can retry.
    }
}

// Give the first Home paint, live avatar and quick card changes priority.
// Load the shared route module, never mount a sandbox or join a room here.
// The exact server response (including private and party data) waits for Play.
export function useWarmGame(root: RefObject<HTMLElement>, href?: string) {
    useEffect(() => {
        if (!href || !/^\/games\/[a-z0-9_-]+\/?$/i.test(href)) return;
        let timer: number | undefined, idle: number | undefined;
        const warm = () => {
            if (!root.current || !mayWarm()) return;
            void prefetchPage(href);
            if (/^\/games\/(hotfoot|hoop3000)\/?$/.test(href)) {
                void import("@features/games/motion/useGameMotion")
                    .then(({ warmGameMotion }) => warmGameMotion())
                    .catch(() => {});
            }
            if (reduceMotion()) return;
            const current = visibleFigure(root.current);
            if (current) void prepareOnce(current.figure);
            else void loadTravelAnimationPack().catch(() => {});
            void import("./travelStage")
                .then(({ warmTravelStage }) => warmTravelStage())
                .catch(() => {});
        };
        const cancel = () => {
            window.clearTimeout(timer);
            if (idle !== undefined) window.cancelIdleCallback?.(idle);
        };
        const schedule = () => {
            cancel();
            if (!mayWarm()) return;
            timer = window.setTimeout(() => {
                if (window.requestIdleCallback)
                    idle = window.requestIdleCallback(warm, { timeout: 800 });
                else warm();
            }, 750);
        };
        schedule();
        document.addEventListener("visibilitychange", schedule);
        return () => {
            cancel();
            document.removeEventListener("visibilitychange", schedule);
        };
    }, [root, href]);
}

function warmGame(href: string) {
    const next = (window as any).__NEXT_DATA__;
    const url = gameDataUrl(href, location.origin, next?.buildId, next?.locale);
    if (url) void seedRouteData(url);
    void prefetchPage(href, url ?? undefined);
}

// Let a Play during hydration start the live preview immediately. The stage,
// selected rig and clip data all load in parallel under one startup budget.
async function prepareDeparture(
    root: HTMLElement,
    signal: AbortSignal,
    shared: boolean
) {
    const current = visibleFigure(root);
    const needsParty =
        !!root.querySelector("[data-party-present]") &&
        !root.querySelector("[data-party-present][data-party-live]");
    // A missing companion can use the 500 ms cue plus a little of the
    // stage's 400 ms catch-up window. Ready rigs never wait for this.
    const lateCompanion = needsParty && shared;
    if (!current || needsParty) {
        const target = root.querySelector<HTMLCanvasElement>(
            "[data-console-figure] canvas"
        );
        if (
            !target ||
            target.dataset.avatarRenderer === "software" ||
            typeof window.WebGL2RenderingContext === "undefined"
        ) {
            if (!current) return;
        } else {
            target.dispatchEvent(
                new CustomEvent(requestGameFigure, { detail: signal })
            );
        }
    }
    void loadTravelAnimationPack().catch(() => {});
    let frame = 0,
        timer: number;
    let cancel: () => void;
    const deadline = new Promise<null>((resolve) => {
        cancel = () => resolve(null);
        signal.addEventListener("abort", cancel, { once: true });
        const timeout = current && !lateCompanion ? 650 : 1000;
        timer = window.setTimeout(cancel, timeout);
    });
    const collectUntil = performance.now() + (lateCompanion ? 850 : 470);
    const rig = new Promise<ReturnType<typeof visibleFigure>>((resolve) => {
        function check() {
            const live = current || visibleFigure(root);
            const awaitingParty =
                needsParty &&
                performance.now() < collectUntil &&
                root.querySelector("[data-party-present]") &&
                !root.querySelector("[data-party-present][data-party-live]");
            if (live && !awaitingParty) resolve(live);
            else frame = requestAnimationFrame(check);
        }
        check();
    }).then(async ({ canvas, figure }) => {
        // Consume a sampler only on the rig that produced it. Binding the
        // final stance does not wait for the optional motion download.
        const prepared = prepareOnce(figure);
        preparedModels.delete(figure.model);
        await prepared;
        return { canvas, figure, prepared };
    });
    try {
        return await Promise.race([
            Promise.all([import("./travelStage"), rig]),
            deadline,
        ]);
    } catch {
        // A missing graphics chunk can still use the portrait.
    } finally {
        window.clearTimeout(timer);
        if (frame) cancelAnimationFrame(frame);
        signal.removeEventListener("abort", cancel);
    }
}

/** Preserve the visitor's last turn on black until the game stages the
 * same third-person entry used by the lobby. Only touch the selected model. */
export function departingFigure(root: HTMLElement) {
    const figure = root.querySelector<HTMLElement>("[data-console-figure]");
    if (!figure) return;
    const canvas = Array.from(figure.querySelectorAll("canvas")).find(
        (canvas) => !canvas.hidden && canvas.style.opacity !== "0"
    );
    const model =
        canvas ??
        figure.querySelector<HTMLImageElement>(
            "img:not([data-profile-preview])"
        );
    if (!model) return;
    // A throttled tab can still be between CSS frames when the turn
    // completes. Sample the destination pose, never an in-flight offset.
    for (const motion of figure.getAnimations?.() ?? []) {
        if (
            "transitionProperty" in motion &&
            ["height", "top", "left", "transform"].includes(
                String(motion.transitionProperty)
            )
        )
            motion.finish();
    }
    const box = model.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const width = window.innerWidth,
        height = window.innerHeight;
    const frame = document.createElement("canvas");
    const scale = Math.min(
        devicePixelRatio || 1,
        1920 / Math.max(width, height),
        2
    );
    frame.width = Math.round(width * scale);
    frame.height = Math.round(height * scale);
    const ctx = frame.getContext("2d");
    if (!ctx) return;
    // The model fills ~89% of its portrait. Match its visible height to
    // the vertical field of view and the same horizon on the other side.
    const tall = (figure.getBoundingClientRect().height * 0.89) / height;
    const fov = 50;
    const view: LobbyTravelView = {
        cameraOffset: {
            x: 0,
            y: 1.12,
            z:
                1.8 /
                (2 * Math.max(0.25, tall) * Math.tan((fov * Math.PI) / 360)),
        },
        cameraTargetOffset: { x: 0, y: 0.91, z: 0 },
        avatarRotation: 0,
        avatarLift: 0,
        avatarHeight: 1.8,
        avatarTravelPose: "idle",
        cameraMode: "third-person",
        fov,
    };
    captureWorldTravelFrame(view, frame, () => {
        // Present once immediately before the copy. WebGL clears its
        // drawing buffer after presenting to the compositor.
        canvas?.dispatchEvent(new Event("console-travel-frame"));
        ctx.scale(scale, scale);
        ctx.drawImage(
            model,
            (width - box.width) / 2,
            box.top,
            box.width,
            box.height
        );
    });
    return view;
}
export function useGameEntrance(
    root: RefObject<HTMLElement>,
    enabled: boolean,
    setDeparting: (value: boolean) => void,
    character?: Character
) {
    useEffect(() => {
        if (!enabled) return;
        return registerConsoleTravel({
            character,
            restore: () => setDeparting(false),
            async depart(href, signal, cue) {
                warmGame(href);
                if (
                    !root.current ||
                    document.hidden ||
                    reduceMotion() ||
                    signal.aborted
                )
                    return;
                const stage = root.current;
                const ready = await prepareDeparture(stage, signal, !!cue);
                // Load the local rig immediately, then move on the shared
                // party cue. A late rig still plays the complete gesture.
                const startAt = cue && (await cue);
                if (
                    signal.aborted ||
                    stage !== root.current ||
                    document.hidden ||
                    reduceMotion()
                )
                    return;
                setDeparting(true);
                if (ready) {
                    const [module, { canvas, figure, prepared }] = ready;
                    const id = href
                        .match(/^\/games\/([^/?#]+)\/?(?:[?#]|$)/i)?.[1]
                        ?.toLowerCase();
                    if (gameFigure(canvas)?.read()?.model === figure.model)
                        return module.liveStage(
                            stage,
                            canvas,
                            figure,
                            prepared,
                            startAt,
                            id === "hoop3000" || id === "hotfoot"
                                ? id
                                : undefined
                        );
                }
                // Start the clock once the browser can paint the turn.
                await new Promise<void>((resolve) => {
                    const fallback = setTimeout(resolve, orbitMs + 150);
                    requestAnimationFrame(() => {
                        clearTimeout(fallback);
                        setTimeout(resolve, orbitMs);
                    });
                });
                if (
                    !signal.aborted &&
                    root.current === stage &&
                    !document.hidden
                )
                    return departingFigure(stage);
            },
        });
    }, [root, enabled, setDeparting, character]);
}
