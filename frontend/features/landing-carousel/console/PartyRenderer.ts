import { PerspectiveCamera, Scene, WebGPURenderer } from "three/webgpu";
import {
    createAvatar,
    type LobbyAvatar,
} from "@features/lobby/webgpu/avatarAdapter";
import { lobbyPortraitUrl } from "@features/lobby/lobbyIdentity";

type Figure = {
    id: string;
    model: { id: string; url: string };
    avatar?: string;
};
type Seat = {
    model: Figure["model"];
    photo?: string;
    request: AbortController;
    actor?: LobbyAvatar;
};

// Share one context, camera and frame loop. The lobby loader caches the model
// bytes while giving each player their own skeleton and profile texture.
export function createPartyRenderer(canvas: HTMLCanvasElement) {
    if (!window.WebGL2RenderingContext) return;
    const renderer = new WebGPURenderer({
        canvas,
        alpha: true,
        antialias: true,
        forceWebGL: true,
    });
    const scene = new Scene();
    const camera = new PerspectiveCamera(21, 1, 0.1, 30);
    camera.position.set(0, 1.1, 5.72);
    camera.lookAt(0, 0.97, 0);
    const row = canvas.parentElement;
    const seats = new Map<string, Seat>();
    let members: readonly Figure[] = [];
    let paused = false,
        disposed = false,
        ready = false;
    let frame = 0,
        last = 0;

    function hide() {
        cancelAnimationFrame(frame);
        canvas.hidden = true;
        for (const node of Array.from(row.children))
            node.removeAttribute("data-party-live");
    }

    function draw(now: number) {
        if (
            disposed ||
            !ready ||
            paused ||
            document.hidden ||
            !scene.children.length
        )
            return;
        if (!last || now - last >= 1000 / 24) {
            const dt = Math.min((now - last) / 1000, 0.06);
            last = now;
            try {
                for (const { actor } of seats.values())
                    actor?.update(dt, "IDLE");
                renderer.render(scene, camera);
            } catch {
                return hide();
            }
        }
        frame = requestAnimationFrame(draw);
    }

    function layout() {
        cancelAnimationFrame(frame);
        const w = row.clientWidth,
            h = row.clientHeight;
        if (disposed || !ready || !w || !h) return;
        const ratio = Math.min(2, devicePixelRatio || 1, 1280 / Math.max(w, h));
        const width = Math.round(w * ratio),
            height = Math.round(h * ratio);
        if (canvas.width !== width || canvas.height !== height)
            renderer.setSize(width, height, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        // Project equal-width CSS slots onto the plane through the feet.
        const span =
            2 *
            camera.position.z *
            Math.tan((camera.fov * Math.PI) / 360) *
            camera.aspect;
        members.forEach(({ id }, i) => {
            const actor = seats.get(id)?.actor;
            const node = row.children[i] as HTMLElement;
            if (!actor) {
                delete node.dataset.partyLive;
                return;
            }
            const x = ((i + 0.5) / members.length - 0.5) * span;
            actor.root.position.x = x;
            actor.root.rotation.y =
                Math.PI - 0.2 - Math.atan2(x, camera.position.z);
            node.dataset.partyLive = "true";
        });
        canvas.hidden = !scene.children.length;
        last = 0;
        draw(performance.now());
    }

    function update(next: readonly Figure[], covered: boolean) {
        if (
            paused === covered &&
            members.length === next.length &&
            next.every(
                ({ id, model, avatar }, i) =>
                    id === members[i].id &&
                    model === members[i].model &&
                    avatar === members[i].avatar
            )
        )
            return;
        members = next;
        paused = covered;
        for (const [id, seat] of seats) {
            const member = members.find((item) => item.id === id);
            if (
                member &&
                member.model === seat.model &&
                member.avatar === seat.photo
            )
                continue;
            seat.request.abort();
            seat.actor?.dispose();
            seats.delete(id);
        }
        for (const { id, model, avatar } of members) {
            if (covered || seats.has(id)) continue;
            const request = new AbortController();
            const seat: Seat = { model, photo: avatar, request };
            seats.set(id, seat);
            void createAvatar(model.url, {
                signal: request.signal,
                profilePhoto: lobbyPortraitUrl(avatar),
            })
                .then((actor) => {
                    if (request.signal.aborted) return actor.dispose();
                    seat.actor = actor;
                    scene.add(actor.root);
                    layout();
                })
                .catch(() => {
                    // A failed model keeps just that player's still in place.
                });
        }
        layout();
    }

    const observer = new ResizeObserver(layout);
    observer.observe(row);
    document.addEventListener("visibilitychange", layout);
    canvas.addEventListener("webglcontextlost", hide);
    void renderer
        .init()
        .then(() => {
            if (disposed) return renderer.dispose();
            ready = true;
            layout();
        })
        .catch(hide);

    return {
        update,
        dispose() {
            disposed = true;
            hide();
            observer.disconnect();
            document.removeEventListener("visibilitychange", layout);
            canvas.removeEventListener("webglcontextlost", hide);
            for (const { actor, request } of seats.values()) {
                request.abort();
                actor?.dispose();
            }
            if (ready) renderer.dispose();
        },
    };
}
