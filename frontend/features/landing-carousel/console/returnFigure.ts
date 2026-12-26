import type { UserContextState } from "@components/context/UserContext";
import type { LobbyTravelView } from "@features/lobby/lobbyJourneyProtocol";
import {
    type LobbyAvatarIdentity,
    resolveLobbyAvatar,
} from "@features/lobby/avatarSelection";
import { lobbyPortraitUrl } from "@features/lobby/lobbyIdentity";
import { readTravelAvatar } from "@utils/travelAvatar";
import {
    initialOutfit,
    restoreOutfit,
    shirts,
    stageDefault,
} from "./AvatarLooks";
import { gameFigure } from "./gameFigure";
import { returnCamera } from "./returnCamera";

type Land = (root: HTMLElement, done: () => void) => void;
const flights = new WeakMap<HTMLElement, Land>();
const reduced = () =>
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
const ease = (value: number) => {
    const x = Math.min(1, Math.max(0, value));
    return x * x * (3 - 2 * x);
};

export function landReturnFigure(
    overlay: HTMLElement,
    root: HTMLElement,
    done: () => void
) {
    const land = flights.get(overlay);
    if (land) return land(root, done);
    if (!overlay.isConnected || reduced() || !overlay.animate) return done();
    try {
        void overlay
            .animate([{ opacity: 1 }, { opacity: 0 }], 220)
            .finished.then(done, done);
    } catch {
        done();
    }
}

function selection(account: UserContextState) {
    const outfit = restoreOutfit(account);
    const identity = account.userData as LobbyAvatarIdentity & {
        avatar?: string;
    };
    const travel = readTravelAvatar(identity);
    const custom =
        (!travel && (identity?.vrmUrl || identity?.VRM)) ||
        (outfit === initialOutfit &&
            (travel?.url || identity?.settings?.vrm || account.isSignedIn));
    return { outfit, identity, custom };
}

export function warmReturnPreview(account: UserContextState) {
    return selection(account).custom
        ? import("./ProfilePreview")
        : import("./AvatarRenderer");
}

/** Render while both pages are changing. The overlay owns only the local
 * preview. No new room connection, iframe or second game is needed. */
export async function prepareReturnFigure(
    view: LobbyTravelView,
    overlay: HTMLElement,
    signal: AbortSignal,
    account: UserContextState
) {
    if (signal.aborted || reduced() || view.cameraMode === "first-person")
        throw new Error("Skip orbit");
    const canvas = document.createElement("canvas");
    overlay.append(canvas);
    let preview: { dispose(): void };
    let release: (() => void) | undefined;
    let frame = 0;
    let done: (() => void) | undefined;
    let failed = false;
    const finish = () => {
        const end = done;
        done = undefined;
        end?.();
    };
    const fail = () => {
        failed = true;
        finish();
    };
    let hidden: HTMLElement | undefined;
    let previous = "";
    const dispose = () => {
        cancelAnimationFrame(frame);
        flights.delete(overlay);
        if (hidden) hidden.style.visibility = previous;
        canvas.remove();
        preview?.dispose();
        release?.();
        finish();
    };
    signal.addEventListener("abort", dispose, { once: true });
    const { outfit, identity, custom } = selection(account);
    if (custom) {
        const [{ createProfilePreview }, avatar] = await Promise.all([
            import("./ProfilePreview"),
            resolveLobbyAvatar(identity),
        ]);
        if (signal.aborted) return;
        const player = createProfilePreview(canvas, () => {});
        preview = player;
        player.present({ covered: false, turning: false, gameFocus: false });
        await player.load(
            avatar.url,
            lobbyPortraitUrl(identity?.avatar),
            signal
        );
    } else {
        const { createAvatarRenderer } = await import("./AvatarRenderer");
        if (signal.aborted) return;
        const player = createAvatarRenderer(canvas, () => {});
        if (!player) throw new Error("Preview unavailable");
        preview = player;
        if (player.software) throw new Error("3D unavailable");
        player.paint(shirts[outfit.shirt].paint);
        await player.change(
            outfit === initialOutfit ? stageDefault : outfit.character
        );
    }
    if (signal.aborted) return;
    const owner = gameFigure(canvas);
    const source = owner?.read();
    const camera = source && returnCamera(source, view);
    if (!camera || !(release = owner.claim()))
        throw new Error("Preview unavailable");
    Object.assign(canvas.style, {
        position: "absolute",
        inset: "0",
        width: "100%",
        height: "100%",
    });
    const backdrop = document.createElement("div");
    Object.assign(backdrop.style, {
        position: "absolute",
        inset: "0",
        background: overlay.style.background,
    });
    overlay.prepend(backdrop);
    overlay.style.background = "transparent";
    let w = 0,
        h = 0,
        last = performance.now(),
        elapsed = 0,
        landing = 0;
    let target: HTMLElement;
    let portrait = { x: 0.5, y: 0.5, height: 0.6 };
    function draw(now: number) {
        const dt = Math.min(50, Math.max(0, now - last));
        last = now;
        elapsed += dt;
        if (w !== innerWidth || h !== innerHeight) {
            w = innerWidth;
            h = innerHeight;
            const scale = Math.min(
                1.5,
                devicePixelRatio,
                Math.sqrt((1440 * 900) / (w * h))
            );
            source.resize(Math.ceil(w * scale), Math.ceil(h * scale));
        }
        if (target && elapsed >= 560) {
            const figure = target.querySelector<HTMLElement>(
                "[data-console-figure]"
            );
            const rect = figure?.getBoundingClientRect();
            if (rect?.height && rect.width) {
                if (hidden !== figure) {
                    if (hidden) hidden.style.visibility = previous;
                    hidden = figure;
                    previous = figure.style.visibility;
                    figure.style.visibility = "hidden";
                }
                portrait = {
                    x: (rect.left + rect.width / 2) / w,
                    y: (rect.top + rect.height / 2) / h,
                    height: rect.height / h,
                };
                landing += dt;
            }
        }
        const shelf = ease(landing / 680);
        backdrop.style.opacity = String(1 - ease(landing / 510));
        source.idle(now, dt);
        source.render(camera(w / h, portrait, ease(elapsed / 800), shelf));
        if (shelf === 1) return finish();
        frame = requestAnimationFrame(() => {
            if (signal.aborted) return;
            try {
                draw(performance.now());
            } catch {
                fail();
            }
        });
    }
    flights.set(overlay, (root, end) => {
        target = root;
        done = end;
        if (failed) finish();
    });
    canvas.addEventListener("webglcontextlost", fail, { once: true, signal });
    draw(last);
}
