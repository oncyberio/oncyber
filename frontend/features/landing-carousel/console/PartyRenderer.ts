import { bindArrivalLight } from "./arrivalNodeLight";
import {
    Color,
    PerspectiveCamera,
    Scene,
    WebGPURenderer,
    type Material,
    type Mesh,
} from "three/webgpu";
import {
    createAvatar,
    type LobbyAvatar,
} from "@features/lobby/webgpu/avatarAdapter";
import { lobbyPortraitUrl } from "@features/lobby/lobbyIdentity";
import { feetAt, standAt } from "./partyStage";
import { partyPreviews } from "./partyTravel";
import { bindProfileTravel } from "./profileTravel";

type Figure = {
    id: string;
    model: { id: string; url: string };
    avatar?: string;
    away?: boolean;
};
type Seat = {
    model: Figure["model"];
    photo?: string;
    request: AbortController;
    actor?: LobbyAvatar;
    /** Time since this one last moved. */
    waiting: number;
    away: boolean;
    node?: HTMLElement;
};

const fov = 21;
const idleFrame = 1000 / 24;
/** Sharp on a laptop and a phone, and no more than this on a large screen. */
const mostPixels = 1_800_000;
/** Frames without a change of place before the pace goes down again. */
const settled = 4;
/** The loader makes every avatar this tall. The stills show a Regular at its
 * own height, this much of it in a picture. */
const loadedHeight = 1.8;
const stillHeight = 2.02;

/** The lights go down on someone whose connection dropped. */
function dim(actor: LobbyAvatar, away: boolean) {
    actor.root.traverse((object) => {
        const material = (object as Mesh).material;
        for (const one of [material].flat() as (Material & {
            color?: Color;
        })[]) {
            if (!one?.color?.isColor) continue;
            const full = (one.userData.full ??= one.color.clone()) as Color;
            one.color.copy(full).multiplyScalar(away ? 0.3 : 1);
        }
    });
}

/**
 * Everyone beside the visitor on one canvas, so that they share a context, a
 * camera and a frame loop. The lobby loader caches the model bytes while
 * giving each player their own skeleton and profile texture.
 *
 * The page has the places. While its elements move, each figure is drawn over
 * its own element in every frame, so the two can't drift apart.
 */
export function createPartyRenderer(canvas: HTMLCanvasElement) {
    if (!window.WebGL2RenderingContext) return;
    const renderer = new WebGPURenderer({
        canvas,
        alpha: true,
        antialias: true,
        forceWebGL: true,
    });
    const scene = new Scene();
    const camera = new PerspectiveCamera(fov, 1, 1, 300);
    const stage = canvas.parentElement;
    const seats = new Map<string, Seat>();
    let members: readonly Figure[] = [];
    let limit = 0;
    let travelling = false;
    let retired = false;
    let paused = false,
        disposed = false,
        ready = false,
        loading = false;
    let frame = 0,
        last = 0,
        turn = 0,
        still = settled;

    function hide() {
        cancelAnimationFrame(frame);
        canvas.hidden = true;
        for (const { node } of seats.values())
            node?.removeAttribute("data-party-live");
    }

    const element = (id: string) =>
        [...stage.querySelectorAll<HTMLElement>("[data-party-id]")].find(
            (node) => node.dataset.partyId === id
        );

    /** Puts everyone over their element. True while somebody moves. */
    function place() {
        const area = canvas.getBoundingClientRect();
        let moved = false;
        for (const { actor, node, model } of seats.values()) {
            if (!actor || !node) continue;
            const { left, top, width, height } = node.getBoundingClientRect();
            const { x, y, z } = standAt(
                {
                    x: left + width / 2,
                    feet: top + height * feetAt,
                    body: height,
                },
                area,
                fov,
                model.id.startsWith("regulars-")
                    ? stillHeight * actor.root.scale.y
                    : loadedHeight
            );
            const { position, rotation } = actor.root;
            if (
                Math.abs(position.x - x) +
                    Math.abs(position.y - y) +
                    Math.abs(position.z - z) >
                0.001
            ) {
                position.set(x, y, z);
                // Everyone faces the viewer, wherever they stand.
                rotation.y = Math.PI - 0.2 - Math.atan2(x, -z);
                moved = true;
            }
        }
        return moved;
    }

    function draw(now: number) {
        if (
            disposed ||
            travelling ||
            !ready ||
            paused ||
            document.hidden ||
            !scene.children.length
        )
            return;
        if (!last || still < settled || now - last >= idleFrame) {
            const step = Math.min((now - last) / 1000, 0.06);
            last = now;
            try {
                still = place() ? 0 : still + 1;
                // A large party takes turns, so its rigs cost half as much.
                const turns = scene.children.length > 4 ? 2 : 1;
                turn++;
                let index = 0;
                for (const seat of seats.values()) {
                    if (!seat.actor) continue;
                    seat.waiting += step;
                    if ((index++ + turn) % turns) continue;
                    seat.actor.update(seat.waiting, "IDLE");
                    seat.waiting = 0;
                }
                renderer.render(scene, camera);
            } catch {
                return hide();
            }
        }
        frame = requestAnimationFrame(draw);
    }

    function layout() {
        cancelAnimationFrame(frame);
        if (disposed || !ready || travelling) return;
        // An empty canvas is hidden while the first model loads. Unhide it
        // before measuring or the browser will always report zero by zero.
        canvas.hidden = !scene.children.length;
        if (canvas.hidden) return;
        const w = canvas.clientWidth,
            h = canvas.clientHeight;
        if (!w || !h) return;
        const ratio = Math.min(
            2,
            devicePixelRatio || 1,
            Math.sqrt(mostPixels / (w * h))
        );
        const width = Math.round(w * ratio),
            height = Math.round(h * ratio);
        if (canvas.width !== width || canvas.height !== height)
            renderer.setSize(width, height, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        for (const { actor, node } of seats.values())
            if (actor && node) node.dataset.partyLive = "true";
        last = 0;
        still = 0;
        draw(performance.now());
    }

    /** One model at a time, from the nearest person on. */
    async function load() {
        if (loading || disposed || paused || travelling) return;
        const next = [...seats.values()].find(
            ({ actor, request }) => !actor && !request.signal.aborted
        );
        if (!next) return;
        loading = true;
        const { signal } = next.request;
        try {
            const actor = await createAvatar(next.model.url, {
                signal,
                profilePhoto: lobbyPortraitUrl(next.photo),
            });
            if (signal.aborted) actor.dispose();
            else {
                bindArrivalLight(actor.root);
                next.actor = actor;
                void actor.prepareTravel?.().catch(() => {});
                if (next.away) dim(actor, true);
                actor.root.visible = !travelling;
                scene.add(actor.root);
                layout();
            }
        } catch {
            // A failed model keeps just that player's still in place.
            next.request.abort();
        }
        loading = false;
        void load();
    }

    function update(
        next: readonly Figure[],
        covered: boolean,
        most = Infinity
    ) {
        if (travelling) {
            pending = { next, covered, most };
            return;
        }
        const same =
            paused === covered &&
            limit === most &&
            members.length === next.length &&
            next.every(
                ({ id, model, avatar, away }, i) =>
                    id === members[i].id &&
                    model === members[i].model &&
                    avatar === members[i].avatar &&
                    !!away === !!members[i].away
            );
        members = next;
        paused = covered;
        limit = most;
        // Someone may stand on another element after a change of the page.
        for (const [id, seat] of seats) seat.node = element(id);
        if (same) return;
        // A model without a still of its own comes first: its stand-in shows
        // someone else.
        const own = ({ model }: Figure) =>
            Number(model.id.startsWith("regulars-"));
        const alive = [...members]
            .sort((a, b) => own(a) - own(b))
            .slice(0, limit);
        for (const [id, seat] of seats) {
            const member = alive.find((item) => item.id === id);
            if (
                member &&
                member.model === seat.model &&
                member.avatar === seat.photo
            )
                continue;
            seat.request.abort();
            seat.actor?.dispose();
            seat.node?.removeAttribute("data-party-live");
            seats.delete(id);
        }
        for (const { id, model, avatar, away = false } of alive) {
            const seat = seats.get(id);
            if (seat) {
                if (seat.away !== away) {
                    seat.away = away;
                    if (seat.actor) dim(seat.actor, away);
                }
                continue;
            }
            if (covered) continue;
            seats.set(id, {
                model,
                photo: avatar,
                away,
                request: new AbortController(),
                waiting: 0,
                node: element(id),
            });
        }
        layout();
        void load();
    }

    function destroy() {
        if (disposed) return;
        disposed = true;
        hide();
        for (const { actor, request } of seats.values()) {
            request.abort();
            actor?.dispose();
        }
        if (ready) renderer.dispose();
    }

    let pending: { next: readonly Figure[]; covered: boolean; most: number };
    partyPreviews.set(canvas, () => {
        if (disposed || travelling || !ready || paused) return;
        const members = [...seats.values()].flatMap(({ actor, node, away }) => {
            if (!actor || !node || away || !node.getBoundingClientRect().height)
                return [];
            return [{ actor, node, pose: bindProfileTravel(actor) }];
        });
        if (!members.length) return;
        travelling = true;
        cancelAnimationFrame(frame);
        for (const seat of seats.values())
            if (seat.actor) seat.actor.root.visible = !seat.away;
        let w = 0,
            h = 0;
        return {
            members,
            render(lens, width, height) {
                if (disposed) return;
                if (width !== w || height !== h) {
                    w = width;
                    h = height;
                    const ratio = Math.min(1, Math.sqrt(960000 / (w * h)));
                    renderer.setSize(
                        Math.ceil(w * ratio),
                        Math.ceil(h * ratio),
                        false
                    );
                }
                renderer.render(scene, lens);
            },
            restore() {
                if (disposed || !travelling) return;
                travelling = false;
                if (retired) return destroy();
                for (const seat of seats.values())
                    if (seat.actor) seat.actor.root.visible = true;
                if (pending) {
                    update(pending.next, pending.covered, pending.most);
                    pending = undefined;
                }
                layout();
                void load();
            },
        };
    });
    const observer = new ResizeObserver(layout);
    observer.observe(canvas);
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
            retired = true;
            partyPreviews.delete(canvas);
            observer.disconnect();
            document.removeEventListener("visibilitychange", layout);
            canvas.removeEventListener("webglcontextlost", hide);
            // The stage owns the canvas across the route change. It will
            // release it after the last shared frame, or on cancellation.
            if (!travelling) destroy();
            else
                for (const { actor, request } of seats.values()) {
                    if (!actor) request.abort();
                }
        },
    };
}
