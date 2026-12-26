// tokens-ok-file: Painted light, reflections and shadows on the cylindrical stage.
import type { Focus } from "./catalog";

export const portraitStage =
    "(max-aspect-ratio: 9/10), (max-width: 790px) and (min-height: 511px)";
export const phoneHome =
    "(max-width: 790px), (max-height: 510px) and (pointer: coarse)";

// Match physical pixels, including odd sizes and fractional zoom. A second
// wall can coexist during a fade, so cap each backing store at roughly 4K.
export function screenSize(w: number, h: number, dpr: number) {
    const ratio = Math.min(
        dpr || 1,
        3,
        4096 / Math.max(w, h),
        Math.sqrt((3840 * 2160) / (w * h))
    );
    return { width: Math.round(w * ratio), height: Math.round(h * ratio) };
}

/**
 * Where the screen is, and which part of a cover fills it. The part is the
 * same at any render resolution, and never stretched one way: a wider window
 * shows a shallower part. It is the middle of the cover, or, with a `focus`,
 * the part around that point.
 */
export function displayGeometry(
    w: number,
    h: number,
    width: number,
    ph: number,
    mobile: boolean,
    focus: Focus | undefined,
    cssHeight: number
) {
    const top = mobile
            ? Math.min(
                  0.3,
                  Math.max(0.194, (cssHeight < 740 ? 105 : 131) / cssHeight)
              )
            : 0.164,
        bottom = mobile ? 0.46 : 0.572;
    const mid = (top + bottom) * 0.5,
        height = (bottom - top) * h;
    // How far a ray to the window's side leans, for one unit forwards.
    const lens = 0.81;
    // Towards its ends the screen comes closer, and gets taller. Spread the
    // cover the same way across, or its sides would look wider than they are.
    const span = Math.asinh(lens);
    const wallAspect = (w * span) / lens / height;
    const imageAspect = width / ph;
    const [x, y, closer = 1] = focus ?? [0.5, 0.5];
    const wide = Math.min(1, wallAspect / imageAspect);
    const tall = Math.min(1, imageAspect / wallAspect);
    // The less a window cuts off, the more room there is to come closer.
    const zoom = Math.max(1, closer * Math.min(wide, tall));
    const texWidth = wide / zoom;
    const vSpan = tall / zoom;
    const within = (from: number, span: number) =>
        Math.max(0, Math.min(1 - span, from));
    // On a phone held upright the avatar covers the right of the screen. Keep
    // the point a little left of the middle there.
    const x0 = within(x - texWidth * (focus && mobile ? 0.42 : 0.5), texWidth);
    const y0 = within(y - vSpan * 0.5, vSpan);

    return { mid, height, lens, span, x0, y0, texWidth, vSpan };
}

/** The wall as this window shows it, for a cover painted at w by h pixels. */
export function wallGeometry(
    w: number,
    h: number,
    photo: HTMLImageElement,
    focus: Focus | undefined,
    cssHeight: number
) {
    return displayGeometry(
        w,
        h,
        photo.naturalWidth,
        photo.naturalHeight,
        window.matchMedia(portraitStage).matches,
        focus,
        cssHeight
    );
}

/**
 * The part of a cover the wall shows, rolled out flat at this size. Draw the
 * cover whole and let the canvas cut it. A picture with a `srcset` gives its
 * natural size in CSS pixels, but `drawImage` counts a part of it in the
 * pixels of the file it chose, so asking for a part would show another one.
 */
function shownPart(
    photo: HTMLImageElement,
    { x0, y0, texWidth, vSpan }: ReturnType<typeof displayGeometry>,
    width: number,
    height: number
) {
    const part = document.createElement("canvas");
    part.width = Math.max(1, Math.round(width));
    part.height = Math.max(1, Math.round(height));
    const ctx = part.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    const w = part.width / texWidth,
        h = part.height / vSpan;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(photo, -x0 * w, -y0 * h, w, h);
    return part;
}

/** How much the screen darkens towards its ends: [across, amount] stops. */
export const endShade = [
    [0, 0.61],
    [0.19, 0.23],
    [0.52, 0],
    [0.65, 0.02],
    [0.83, 0.18],
    [1, 0.67],
];

// Intersect the viewing rays with a cylindrical wall. Height scales with
// perspective, and longitude determines the horizontal UV. Paint it just
// when the selection or viewport changes, independent of the avatar loop.
// With `open`, another canvas shows the picture (coverWall.ts) and this one
// leaves an opening over it.

export function drawScreen(
    canvas: HTMLCanvasElement,
    photo: HTMLImageElement,
    focus: Focus | undefined,
    cssHeight: number,
    open = false
) {
    const w = canvas.width,
        h = canvas.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx || !w || !h || !photo.naturalWidth || !photo.naturalHeight)
        return false;
    const geometry = wallGeometry(w, h, photo, focus, cssHeight);
    const { mid, height, lens, span } = geometry;
    const ray = (x: number) => ((x * 2) / w - 1) * lens;
    const Y = (x: number) => height * 0.5 * Math.hypot(1, ray(x));
    /** How far along the wall a column of the window is, from 0 to 1. */
    const U = (x: number) => Math.asinh(ray(x)) / (span * 2) + 0.5;
    // The wall rolled out flat, fine enough for its ends, which come closer.
    const near = Math.hypot(1, lens);
    const flat = [((w * span) / lens) * near, height * near];
    const cover = open ? null : shownPart(photo, geometry, flat[0], flat[1]);
    if (!open && !cover) return false;
    const topEdge = new Path2D(),
        base = new Path2D();
    const screen = new Path2D();
    for (let i = 0; i <= w + 1; i += 2) {
        const x = Math.min(w, i);
        topEdge.lineTo(x, mid * h - Y(x));
        base.lineTo(x, mid * h + Y(x));
        screen.lineTo(x, mid * h - Y(x));
    }
    for (let i = w; i > -2; i -= 2) {
        const x = Math.max(0, i);
        screen.lineTo(x, mid * h + Y(x));
    }
    screen.closePath();
    ctx.fillStyle = "#06080f";
    ctx.fillRect(0, 0, w, h);
    // Indirect light above the screen and a soft mirror on the dark floor.
    const bleed = document.createElement("canvas");
    bleed.width = Math.round(w / 8);
    bleed.height = Math.round(h / 8);
    const glow = bleed.getContext("2d");
    if (!glow) return false;
    glow.scale(bleed.width / w, bleed.height / h);
    // Its columns come from a copy no larger than itself. On a wide window
    // Chrome gives up on the last of them when each reads the whole cover.
    const small = shownPart(photo, geometry, flat[0] / 8, flat[1] / 8);
    if (!small) return false;
    const { width: sw, height: sh } = small;
    for (let x = 0; x < w; x += 8) {
        const from = U(x) * sw;
        const part = Math.max(1, U(x + 8) * sw - from);
        const dy = Y(x + 4);
        glow.save();
        glow.translate(x, mid * h + dy + 2);
        glow.scale(1, -1);
        glow.drawImage(small, from, 0, part, sh, 0, -dy * 1.65, 9, dy * 1.65);
        glow.restore();
        glow.drawImage(small, from, 0, part, sh, x, -h * 0.08, 9, h * 0.45);
    }
    // Blur the small light map before scaling it up. Filtering the destination
    // would run both kernels over the entire high-DPI screen on every switch.
    const light = document.createElement("canvas");
    light.width = bleed.width;
    light.height = bleed.height;
    const spread = light.getContext("2d");
    if (!spread) return false;
    spread.filter = `blur(${light.height * 0.036}px) saturate(130%)`;
    spread.globalAlpha = 0.44;
    spread.drawImage(bleed, 0, 0);
    spread.filter = `blur(${light.height * 0.006}px)`;
    spread.globalAlpha = 0.27;
    spread.drawImage(bleed, 0, 0);
    ctx.drawImage(light, 0, 0, w, h);
    ctx.save();
    ctx.clip(screen);
    if (open) ctx.clearRect(0, 0, w, h);
    else drawCover();
    ctx.restore();
    function drawCover() {
        ctx.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x++) {
            const tall = 2 * Y(x + 0.5) + 2;
            ctx.drawImage(
                cover,
                U(x) * cover.width,
                0,
                (U(x + 1) - U(x)) * cover.width,
                cover.height,
                x,
                mid * h - tall / 2,
                1,
                tall
            );
        }
        const fade = ctx.createLinearGradient(0, 0, w, 0);
        for (const [k, a] of endShade)
            fade.addColorStop(k, "rgba(2,6,15," + a + ")");
        ctx.fillStyle = fade;
        ctx.fillRect(0, 0, w, h);
    }
    const stroke = (
        p: Path2D,
        color: string | CanvasGradient,
        thick: number,
        glow = 0,
        y = 0
    ) => {
        ctx.save();
        ctx.translate(0, h * y);
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(0.7, h * thick);
        if (typeof color === "string") ctx.shadowColor = color;
        ctx.shadowBlur = h * glow;
        ctx.stroke(p);
        ctx.restore();
    };
    /** A light that changes across the window: [across, amount] stops. */
    const across = (color: string, stops: number[][]) => {
        const fill = ctx.createLinearGradient(0, 0, w, 0);
        for (const [k, v] of stops) fill.addColorStop(k, `rgba(${color},${v})`);
        return fill;
    };
    // Recessed ceiling trim follows the wall and two short light strips on the wings.
    const trim = across("222,232,255", [
        [0, 0.34],
        [0.21, 0.07],
        [0.5, 0.01],
        [0.79, 0.07],
        [1, 0.34],
    ]);
    stroke(topEdge, "#02050c55", 0.018, 0, -0.012);
    stroke(topEdge, "#02030caa", 0.005, 0, -0.021);
    stroke(topEdge, trim, 0.0015, 0, -0.023);
    stroke(topEdge, "#010514bb", 0.004, 0, -0.002);
    stroke(topEdge, "#ecf4ffb8", 0.0013, 0.007);
    stroke(base, "#07080d", 0.012, 0, 0.006);
    stroke(base, "#0404118c", 0.007, 0.004, 0.014);
    stroke(base, "#e9f6ffb0", 0.0015, 0.005, 0.001);
    stroke(base, "#eaf2ff70", 0.001, 0.008, 0.009);
    const rail = across("229,239,255", [
        [0, 0.22],
        [0.024, 0.95],
        [0.09, 0.84],
        [0.18, 0],
        [0.82, 0],
        [0.91, 0.84],
        [0.976, 0.95],
        [1, 0.22],
    ]);
    stroke(base, rail, 0.003, 0.006, 0.005);
    // Build the rail's soft reflection with nested strokes. A canvas blur
    // here filters a full-resolution surface on every selection change.
    ctx.save();
    ctx.globalAlpha = 0.04;
    for (const width of [0.004, 0.008, 0.012, 0.017, 0.022])
        stroke(base, rail, width, 0, 0.017);
    ctx.restore();
    return true;
}
