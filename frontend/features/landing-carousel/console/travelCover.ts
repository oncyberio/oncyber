import type { Focus } from "./catalog";

// Keep the image and crop with the projection that actually painted them.
// A selection may still be decoding, or the board may be between covers.
export const paintedCovers = new WeakMap<
    HTMLCanvasElement,
    { photo: HTMLImageElement; src: string; focus?: Focus; cssHeight: number }
>();
