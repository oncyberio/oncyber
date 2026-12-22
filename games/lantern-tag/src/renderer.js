// The web renderer belongs here so another host can replace it without
// changing the game rules. The host supplies the surface and its size.
import * as THREE from "three";

export function createRenderer(graphics) {
    return new THREE.WebGLRenderer({
        canvas: graphics.canvas,
        antialias: graphics.pixelRatio >= 1,
        powerPreference: "high-performance",
    });
}
