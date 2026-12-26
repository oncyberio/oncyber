import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { canWalk, type Plan, radius, spawn } from "./plan";
import { buildScene } from "./scene";
import { fitIsometric } from "./isoCamera";
import type { LobbyAvatar } from "@features/lobby/webgpu/avatarAdapter";

export type View = "orbit" | "walk" | { ride: string };
export type Capture = (plan: Plan) => Promise<Blob | null>;
type Props = {
    capture: { current: Capture | null };
    plan: Plan;
    avatar?: LobbyAvatar;
    view: View;
    selected: string;
    select: (id: string) => void;
    reset: number;
    focus: number;
    zoom: number;
    leave: () => void;
};

/** One renderer for the whole session. Replace the model on edits, preserving
 * the camera so moving the lamp in front of you doesn't reset the visit. */
function mount(canvas: HTMLCanvasElement, current: { current: Props }) {
    const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
    });
    const perspective = new THREE.PerspectiveCamera(52, 1, 0.05, 320);
    const isometric = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 320);
    let camera: THREE.PerspectiveCamera | THREE.OrthographicCamera =
        perspective;
    let player: LobbyAvatar;
    const scene = new THREE.Scene();
    const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.96, 1, 80),
        new THREE.MeshBasicMaterial({
            side: THREE.DoubleSide,
            depthWrite: false,
        })
    );
    ring.rotation.x = -Math.PI / 2;
    scene.add(ring);
    function resize() {
        const w = canvas.clientWidth,
            h = canvas.clientHeight;
        if (!w || !h) return;
        perspective.aspect = w / h;
        perspective.updateProjectionMatrix();
        fitIsometric(isometric, w / h);
        renderer.setPixelRatio(
            Math.min(
                1.65,
                window.devicePixelRatio,
                Math.sqrt(2500000 / (w * h))
            )
        );
        renderer.setSize(w, h, false);
    }
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    const pressed = new Set<string>();
    const clear = () => pressed.clear();
    const moveKeys = [
        "KeyW",
        "KeyS",
        "KeyA",
        "KeyD",
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "ShiftLeft",
        "ShiftRight",
    ];
    const key = (event: KeyboardEvent) => {
        if (event.code === "Escape") current.current.leave();
        if (moveKeys.includes(event.code) && !event.metaKey && !event.ctrlKey) {
            event.preventDefault();
            if (event.type === "keydown") pressed.add(event.code);
            else pressed.delete(event.code);
        }
    };
    canvas.addEventListener("keydown", key);
    canvas.addEventListener("keyup", key);
    canvas.addEventListener("blur", clear);
    const ray = new THREE.Raycaster();
    const spot = new THREE.Vector3();
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    let yaw = 0,
        pitch = 0.34,
        distance = 38;
    const visitor = { ...spawn };
    const pan = { x: 0, z: 0 };
    let click: {
        id: number;
        sx: number;
        sy: number;
        x: number;
        y: number;
        dragged: boolean;
    } | null = null;
    let stick: {
        id: number;
        x: number;
        y: number;
        dx: number;
        dy: number;
    } | null = null;
    const down = (event: PointerEvent) => {
        const { clientX: x, clientY: y, pointerId: id } = event;
        canvas.focus({ preventScroll: true });
        canvas.setPointerCapture(id);
        if (
            current.current.view === "walk" &&
            event.pointerType !== "mouse" &&
            x - canvas.getBoundingClientRect().left < canvas.clientWidth * 0.4
        ) {
            stick = { id, x, y, dx: 0, dy: 0 };
        } else click = { id, sx: x, sy: y, x, y, dragged: false };
    };
    const clamp = THREE.MathUtils.clamp;
    const move = (event: PointerEvent) => {
        if (event.pointerId === stick?.id) {
            stick.dx = clamp((event.clientX - stick.x) / 45, -1, 1);
            stick.dy = clamp((event.clientY - stick.y) / 45, -1, 1);
        }
        if (!click || click.id !== event.pointerId) return;
        const { clientX: x, clientY: y } = event;
        if (!click.dragged && Math.hypot(x - click.sx, y - click.sy) < 4)
            return;
        click.dragged = true;
        const orbit = current.current.view === "orbit";
        yaw -= (x - click.x) * 0.006;
        pitch = clamp(
            pitch + (y - click.y) * (orbit ? 0.005 : -0.005),
            orbit ? 0.075 : -1.32,
            orbit ? 1.49 : 1.32
        );
        click.x = x;
        click.y = y;
    };
    const up = (event: PointerEvent) => {
        if (stick?.id === event.pointerId) stick = null;
        if (!click || click.id !== event.pointerId) return;
        const pick = !click.dragged && event.type === "pointerup";
        click = null;
        if (!pick || current.current.view !== "orbit") return;
        const rect = canvas.getBoundingClientRect();
        ray.setFromCamera(
            new THREE.Vector2(
                ((event.clientX - rect.left) * 2) / rect.width - 1,
                1 - ((event.clientY - rect.top) * 2) / rect.height
            ),
            camera
        );
        // Instances of the same kind are batched together. Pick the closest
        // projected footprint at several heights, including tall landmarks.
        let best = 1.08,
            id = "";
        for (const item of current.current.plan.items) {
            const high = {
                wheel: 13,
                arch: 5.5,
                pond: 0.2,
                lamp: 3,
                garden: 0.6,
                tree: 4,
                booth: 3.6,
                fountain: 3,
                carousel: 6,
                cottage: 5,
            }[item.kind];
            for (let y = 0; y <= high; y += 0.45) {
                ground.constant = -y;
                if (!ray.ray.intersectPlane(ground, spot)) continue;
                const score =
                    Math.hypot(spot.x - item.x, spot.z - item.z) /
                    Math.max(0.9, radius[item.kind]);
                if (score < best) {
                    best = score;
                    id = item.id;
                }
            }
        }
        current.current.select(id);
    };
    function zoomBy(factor: number) {
        const grid = current.current.plan.theme === "empty";
        distance = clamp(distance * factor, grid ? 2.75 : 7, 83);
    }
    const zoom = (event: WheelEvent) => {
        if (current.current.view !== "orbit") return;
        event.preventDefault();
        zoomBy(Math.exp(event.deltaY * 0.001));
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("wheel", zoom, { passive: false });
    let last = performance.now(),
        elapsed = 0,
        model: ReturnType<typeof buildScene>,
        shown: Plan,
        priorView: View,
        reset = -1;
    const axis = (a: string, b: string) =>
        Number(pressed.has(a)) - Number(pressed.has(b));
    let previousZoom = current.current.zoom,
        previousFocus = current.current.focus;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    function draw(now: number) {
        const { plan, view, selected, avatar } = current.current;
        const orbit = view === "orbit";
        const grid = plan.theme === "empty";
        const overview = orbit && grid;
        const changeProjection = grid !== (shown?.theme === "empty");
        camera = overview ? isometric : perspective;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        if (document.hidden) return;
        if (!reduced.matches || typeof view === "object") elapsed += dt;
        if (shown !== plan) {
            model?.dispose();
            model = buildScene(scene, plan);
            shown = plan;
            if (!canWalk(plan, visitor.x, visitor.z))
                Object.assign(visitor, spawn);
        }
        if (player !== avatar) {
            player?.root.removeFromParent();
            player = avatar;
            if (player) scene.add(player.root);
        }
        if (player) {
            player.root.visible = overview;
            if (overview && !reduced.matches) player.update(dt, "IDLE");
        }
        if (
            priorView !== view ||
            reset !== current.current.reset ||
            changeProjection
        ) {
            priorView = view;
            reset = current.current.reset;
            yaw = overview ? Math.PI / 4 : 0;
            pitch = overview
                ? Math.atan(1 / Math.SQRT2)
                : orbit
                ? 0.32
                : typeof view === "object"
                ? -0.17
                : 0;
            distance = overview ? 9 : 38;
            previousZoom = current.current.zoom;
            pan.x = 0;
            pan.z = 0;
            if (grid && canWalk(plan, 0, 0)) visitor.x = visitor.z = 0;
            else Object.assign(visitor, spawn);
            clear();
            stick = null;
            if (!orbit) canvas.focus({ preventScroll: true });
        }
        const item = plan.items.find((i) => i.id === selected);
        if (orbit && item && current.current.focus !== previousFocus) {
            previousFocus = current.current.focus;
            pan.x = item.x;
            pan.z = item.z;
            distance = Math.max(14, radius[item.kind] * 4.2);
            pitch = 0.48;
        }
        if (current.current.zoom !== previousZoom) {
            zoomBy(Math.pow(0.78, current.current.zoom - previousZoom));
            previousZoom = current.current.zoom;
        }
        ring.visible = orbit && !!item;
        if (item && ring.visible) {
            ring.position.set(item.x, 0.09, item.z);
            ring.scale.setScalar(radius[item.kind] + 0.35);
        }
        model.update(elapsed);
        const seat =
            typeof view === "object"
                ? model.rideView(view.ride, elapsed)
                : null;
        const side =
            (stick?.dx || 0) +
            axis("KeyD", "KeyA") +
            (orbit ? axis("ArrowRight", "ArrowLeft") : 0);
        const ahead =
            -(stick?.dy || 0) +
            axis("KeyW", "KeyS") +
            axis("ArrowUp", "ArrowDown");
        if (!orbit) yaw += axis("ArrowLeft", "ArrowRight") * dt * 1.9;
        const speed =
            (dt * (orbit ? 15 : pressed.has("ShiftLeft") ? 9 : 5)) /
            Math.max(1, Math.hypot(side, ahead));
        const c = Math.cos(yaw),
            s = Math.sin(yaw);
        const dx = (c * side - s * ahead) * speed,
            dz = (-s * side - c * ahead) * speed;
        if (orbit) {
            pan.x = clamp(pan.x + dx, -30, 30);
            pan.z = clamp(pan.z + dz, -30, 30);
            // Dolly on the existing perspective worlds. For an orthographic
            // view only the frustum changes size, keeping the whole floor
            // ahead of the near plane when the visitor zooms out.
            const span = overview
                ? 80
                : distance * clamp(1.22 / perspective.aspect, 1, 1.56);
            if (overview && isometric.zoom !== 9 / distance) {
                isometric.zoom = 9 / distance;
                isometric.updateProjectionMatrix();
            }
            const target = overview ? 0.85 : 2;
            const flat = span * Math.cos(pitch);
            camera.position.set(
                pan.x + s * flat,
                target + Math.sin(pitch) * span,
                pan.z + c * flat
            );
            camera.lookAt(pan.x, target, pan.z);
        } else {
            if (seat) camera.position.set(seat.x, seat.y, seat.z);
            else {
                if (canWalk(plan, visitor.x + dx, visitor.z)) visitor.x += dx;
                if (canWalk(plan, visitor.x, visitor.z + dz)) visitor.z += dz;
                camera.position.set(visitor.x, 1.65, visitor.z);
            }
            camera.rotation.set(pitch, yaw + (seat?.yaw || 0), 0, "YXZ");
        }
        renderer.render(scene, camera);
    }
    // Render a clean overview of this exact revision for its My Games card.
    // Copy the frame immediately so the editor can keep its low-memory
    // drawing buffer and the visitor's camera never changes.
    const capture = current.current.capture;
    capture.current = async (plan) => {
        if (shown !== plan || renderer.getContext().isContextLost())
            return null;
        const photo = document.createElement("canvas");
        photo.width = 800;
        photo.height = 450;
        const ctx = photo.getContext("2d");
        if (!ctx) return null;
        const overview =
            plan.theme === "empty"
                ? new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 320)
                : new THREE.PerspectiveCamera(48, 16 / 9, 0.05, 320);
        if (overview instanceof THREE.OrthographicCamera)
            fitIsometric(overview, 16 / 9);
        else {
            overview.position.set(0, 14, 37);
            overview.lookAt(0, 2, 0);
        }
        const selected = ring.visible;
        try {
            ring.visible = false;
            renderer.render(scene, overview);
            ctx.drawImage(canvas, 0, 0, photo.width, photo.height);
        } finally {
            ring.visible = selected;
            renderer.render(scene, camera);
        }
        return new Promise<Blob | null>((resolve) =>
            photo.toBlob(resolve, "image/jpeg", 0.88)
        );
    };
    renderer.setAnimationLoop(draw);
    return () => {
        capture.current = null;
        renderer.setAnimationLoop(null);
        observer.disconnect();
        player?.root.removeFromParent();
        model?.dispose();
        ring.geometry.dispose();
        ring.material.dispose();
        renderer.dispose();
        canvas.removeEventListener("keydown", key);
        canvas.removeEventListener("keyup", key);
        canvas.removeEventListener("blur", clear);
        canvas.removeEventListener("pointerdown", down);
        canvas.removeEventListener("pointermove", move);
        canvas.removeEventListener("pointerup", up);
        canvas.removeEventListener("pointercancel", up);
        canvas.removeEventListener("wheel", zoom);
    };
}

export default function Viewport(props: Props) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const current = useRef(props);
    current.current = props;
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        try {
            return mount(canvas.current, current);
        } catch {
            setFailed(true);
        }
    }, []);
    if (failed)
        return (
            <p role="alert">
                Enable WebGL 2 to see this world in 3D. You can still edit and
                export it.
            </p>
        );
    return (
        <canvas
            ref={canvas}
            tabIndex={0}
            aria-label="3D world. Drag to look around, scroll to zoom, use WASD or arrow keys to move."
        />
    );
}
