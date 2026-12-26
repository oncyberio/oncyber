import { useEffect, type RefObject } from "react";
import Router from "next/router";
import { offerRouteData, seedRouteData } from "@features/lobby/routeDataSeed";
import { registerConsoleTravel } from "@utils/consoleGameTravel";
import { captureWorldTravelFrame } from "@utils/nativeWorldTravel";
import type { LobbyTravelView } from "@features/lobby/lobbyJourneyProtocol";
import type { Character } from "./AvatarLooks";
import { gameFigure } from "./gameFigure";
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

function warmGame(href: string) {
    const next = (window as any).__NEXT_DATA__;
    const url = gameDataUrl(href, location.origin, next?.buildId, next?.locale);
    if (url) void seedRouteData(url);
    try {
        void Router.prefetch(href)
            .then(() => url && offerRouteData(url))
            .catch(() => {});
    } catch {}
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
            async depart(href, signal) {
                warmGame(href);
                if (
                    !root.current ||
                    document.hidden ||
                    window.matchMedia?.("(prefers-reduced-motion: reduce)")
                        ?.matches
                )
                    return;
                const stage = root.current;
                const canvas = Array.from(
                    stage.querySelectorAll<HTMLCanvasElement>(
                        "[data-console-figure] canvas"
                    )
                ).find((item) => !item.hidden && item.style.opacity !== "0");
                const figure = canvas && gameFigure(canvas)?.read();
                if (figure) {
                    // Only a visitor who actually presses Play needs travel
                    // clips. Start retargeting while the stage code arrives.
                    const prepared = figure.prepare();
                    void prepared.catch(() => {});
                    // A slow optional graphics chunk must never hold Play.
                    let timer: ReturnType<typeof setTimeout>;
                    const fallback = new Promise<null>((resolve) => {
                        timer = setTimeout(() => resolve(null), 650);
                    });
                    const module = await Promise.race([
                        import("./travelStage").catch(() => null),
                        fallback,
                    ]);
                    clearTimeout(timer);
                    if (signal.aborted || stage !== root.current) return;
                    if (
                        module &&
                        gameFigure(canvas)?.read()?.model === figure.model
                    ) {
                        setDeparting(true);
                        return module.liveStage(
                            stage,
                            canvas,
                            figure,
                            prepared
                        );
                    }
                }
                setDeparting(true);
                // Start the clock once the browser can paint the turn.
                await new Promise<void>((resolve) => {
                    const fallback = setTimeout(resolve, orbitMs + 150);
                    requestAnimationFrame(() => {
                        clearTimeout(fallback);
                        setTimeout(resolve, orbitMs);
                    });
                });
                if (root.current) return departingFigure(root.current);
            },
        });
    }, [root, enabled, setDeparting, character]);
}
