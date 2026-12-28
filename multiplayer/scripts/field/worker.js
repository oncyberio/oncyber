import { fieldRollback } from "lab-rules";

// Don't mix a throttled/background run with real measurements. Rendering,
// network I/O and the oracle all remain outside the correction timer.
self.onmessage = () => {
    let resolution = Infinity,
        last = performance.now();
    for (let i = 0; i < 200000; i++) {
        const t = performance.now();
        if (t > last) resolution = Math.min(resolution, t - last);
        last = t;
        if (resolution < 0.02) break;
    }
    for (const seats of [2, 6]) {
        const rows = fieldRollback(seats, 256, 128);
        self.postMessage({ seats, rows, resolution: Number.isFinite(resolution) ? resolution : null });
    }
};
