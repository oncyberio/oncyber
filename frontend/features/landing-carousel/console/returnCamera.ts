import type { LobbyTravelView } from "@features/lobby/lobbyJourneyProtocol";
import { PerspectiveCamera, Vector3 } from "three";
import type { GameFigure } from "./gameFigure";

type Portrait = { x: number; y: number; height: number };
const up = new Vector3(0, 1, 0);
const mix = (a: number, b: number, w: number) => a + (b - a) * w;

/** Reconstruct the game's last lens in the preview rig's coordinate system.
 * The game may send a look point anywhere along its ray. Get the point
 * nearest the player first, so the orbit never swings around a distant aim. */
export function returnCamera(
    source: Pick<GameFigure, "height" | "model" | "camera">,
    view: LobbyTravelView
) {
    const h = source.height;
    const scale = h / (view.avatarHeight ?? 1.8);
    const yaw = source.model.rotation.y;
    const rotate = ({ x, y, z }: LobbyTravelView["cameraOffset"]) =>
        new Vector3(x, y, z)
            .multiplyScalar(scale)
            .applyAxisAngle(up, yaw - view.avatarRotation);
    const eye = rotate(view.cameraOffset);
    const ray = rotate(view.cameraTargetOffset).sub(eye);
    const radius = Math.hypot(eye.x, eye.z);
    const along =
        -(eye.x * ray.x + eye.z * ray.z) / (ray.x * ray.x + ray.z * ray.z);
    if (!(h > 0 && radius > 0.05 && along > 0 && Number.isFinite(along)))
        return;
    const aim = eye.clone().addScaledVector(ray, along);
    const front = yaw - Math.PI;
    const delta = Math.atan2(eye.x, eye.z) - front;
    const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
    const fromSpan = radius * Math.tan((view.fov * Math.PI) / 360);
    const home = source.camera;
    const end = home.position.z;
    const endFocus = home.position.y + end * Math.tan(home.rotation.x);
    const lens = new PerspectiveCamera(
        view.fov,
        1,
        0.03,
        Math.max(80, radius + 10)
    );
    return (
        aspect: number,
        portrait: Portrait,
        orbit: number,
        shelf: number
    ) => {
        const blend = (start: number, near: number, finish: number) =>
            mix(mix(start, near, orbit), finish, shelf);
        const angle = (front + turn * (1 - orbit)) * (1 - shelf);
        const distance = blend(radius, 1.73 * h, end);
        const span = blend(
            fromSpan,
            Math.max(0.68, 0.32 / aspect) * h,
            (end * Math.tan((home.fov * Math.PI) / 360)) / portrait.height
        );
        lens.fov = (Math.atan(span / distance) * 360) / Math.PI;
        lens.position.set(
            Math.sin(angle) * distance,
            blend(eye.y, h * 0.76, home.position.y),
            Math.cos(angle) * distance
        );
        const side = (1 - orbit) * (1 - shelf);
        lens.lookAt(
            aim.x * side,
            blend(aim.y, h * 0.51, endFocus),
            aim.z * side
        );
        lens.setViewOffset(
            aspect,
            1,
            (0.5 - portrait.x) * aspect * shelf,
            (0.5 - portrait.y) * shelf,
            aspect,
            1
        );
        return lens;
    };
}
