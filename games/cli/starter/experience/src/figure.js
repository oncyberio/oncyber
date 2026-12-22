import * as THREE from "three";
import { createJumpTurn } from "@oncyber/avatar-kit";

/** A visitor with no avatar: a simple pale figure with a wide hat. */
export function createFigure(height) {
    const root = new THREE.Group();
    const cloth = new THREE.MeshLambertMaterial({ color: 0xf2d6b8 });
    const hat = new THREE.MeshLambertMaterial({ color: 0xc0583e });
    const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.3, height * 0.75, 10),
        cloth
    );
    body.position.y = height * 0.375;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), cloth);
    head.position.y = height * 0.86;
    const brim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.04, 14),
        hat
    );
    brim.position.y = height * 0.95;
    root.add(body, head, brim);
    const turn = createJumpTurn(height);
    return {
        root,
        update(amount, motion, seconds) {
            turn(root, motion, seconds);
            root.scale.y = 1 - 0.35 * amount;
        },
        dispose() {
            root.traverse((o) => o.isMesh && o.geometry.dispose());
            cloth.dispose();
            hat.dispose();
        },
    };
}
