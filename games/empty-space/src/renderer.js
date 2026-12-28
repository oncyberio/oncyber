// The web renderer belongs here so another host can replace it without
// changing the game rules. The host supplies the surface and its size.
import { WebGPURenderer } from "three/webgpu";

export function createRenderer(graphics) {
    // Three tries WebGPU first and falls back to WebGL 2 if init fails.
    const renderer = new WebGPURenderer({
        canvas: graphics.canvas,
        forceWebGL: graphics.webgl === true,
        antialias: graphics.pixelRatio >= 1,
        powerPreference: "high-performance",
    });
    // The session can replace a lost device without reloading this frame.
    if (graphics.deviceLost) renderer.onDeviceLost = graphics.deviceLost;
    // For a light that casts one (world.js); nothing is drawn without.
    renderer.shadowMap.enabled = true;
    return renderer;
}
