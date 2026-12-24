import { projectPoint, type CylinderMetrics } from "./layout";

export interface CardBox {
    /** Centre and size on the wall, as cellDimensions gives them. */
    x: number;
    y: number;
    width: number;
    height: number;
}

/** Moves the frame towards the chosen card: quick, with no overshoot. */
export function stepFrame(
    from: CardBox | null,
    to: CardBox,
    seconds: number,
    still = false
): { box: CardBox; moving: boolean } {
    if (!from || still) return { box: { ...to }, moving: false };
    const mix = 1 - Math.exp(-20 * Math.max(0, Math.min(seconds, 0.1)));
    const box = { ...to };
    let moving = false;
    for (const key of ["x", "y", "width", "height"] as const) {
        const left = to[key] - from[key];
        if (Math.abs(left) < 0.25) continue;
        moving = true;
        box[key] = from[key] + left * mix;
    }
    return { box, moving };
}

/**
 * A rounded frame `gap` outside a card, as an SVG path that follows the
 * wall's curve the way the card's own edges do.
 */
export function framePath(
    box: CardBox,
    metrics: CylinderMetrics,
    gap: number,
    radius: number
) {
    const w = box.width / 2 + gap,
        h = box.height / 2 + gap,
        r = Math.min(radius + gap, w, h);
    const points: [number, number][] = [];
    const corner = (cx: number, cy: number, from: number) => {
        for (let i = 0; i <= 8; i++) {
            const angle = from - (i / 8) * (Math.PI / 2);
            points.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]);
        }
    };
    const edge = (y: number, from: number, to: number) => {
        for (let i = 1; i < 12; i++)
            points.push([from + ((to - from) * i) / 12, y]);
    };
    corner(r - w, h - r, Math.PI);
    edge(h, r - w, w - r);
    corner(w - r, h - r, Math.PI / 2);
    corner(w - r, r - h, 0);
    edge(-h, w - r, r - w);
    corner(r - w, r - h, -Math.PI / 2);
    return `M${points
        .map(([x, y]) => {
            const p = projectPoint(box.x + x, box.y + y, metrics);
            return `${p.x.toFixed(2)} ${p.y.toFixed(2)}`;
        })
        .join("L")}Z`;
}
