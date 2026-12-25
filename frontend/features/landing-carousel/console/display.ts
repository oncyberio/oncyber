// tokens-ok-file: Painted light, reflections and shadows on the cylindrical stage.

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

// Preserve the same section of a cover at any render resolution.
export function displayGeometry(
    w: number,
    h: number,
    width: number,
    ph: number,
    mobile: boolean,
    luna: boolean,
    cssHeight: number
) {
    const wide = w / h > 2.05;
    const top = mobile
            ? Math.min(
                  0.3,
                  Math.max(0.194, (cssHeight < 740 ? 105 : 131) / cssHeight)
              )
            : wide
            ? 0.207
            : 0.164,
        bottom = mobile ? 0.46 : wide ? 0.54 : 0.572;
    const mid = (top + bottom) * 0.5,
        height = (bottom - top) * h;
    const lens = 0.81;
    const span = Math.atan(lens);
    const unroll = (w * span) / lens;
    const imageAspect = width / ph;
    const wallAspect = unroll / height;
    const texWidth = Math.min(1, wallAspect / imageAspect);
    const vSpan = Math.min(
        1,
        Math.max(
            luna ? 0.553 : 0.485,
            (imageAspect / wallAspect) * (luna ? 1.105 : 1.055)
        )
    );
    // Luna's published cover centers the entrance. Keep the sign above
    // the gate in wide crops, and clear of the avatar in portrait.
    const x0 = Math.min(
        1 - texWidth,
        0.5 - texWidth * (luna && mobile ? 0.42 : 0.5)
    );
    const y0 = luna ? Math.min(0.117, 0.49 * (1 - vSpan)) : 0.5 * (1 - vSpan);

    return { mid, height, lens, span, x0, y0, texWidth, vSpan };
}

/** The wall as this window shows it, for a cover painted at w by h pixels. */
export function wallGeometry(
    w: number,
    h: number,
    photo: HTMLImageElement,
    luna: boolean,
    cssHeight: number
) {
    return displayGeometry(
        w,
        h,
        photo.naturalWidth,
        photo.naturalHeight,
        window.matchMedia(portraitStage).matches,
        luna,
        cssHeight
    );
}

// A small unsharp mask for opaque game covers. Blend the original with its
// inverted, half-size copy to isolate detail around neutral gray. Hard light
// adds it back with less gain near black and white. Work only on the visible
// source rows, never the whole device-resolution canvas or the avatar loop.
function gameDetail(photo: HTMLImageElement, top: number, height: number) {
    const w = photo.naturalWidth;
    // Responsive images report a density-adjusted width. On phones, draw
    // directly to avoid shrinking the image to CSS pixels before projection.
    if (photo.srcset && w < 828) return;
    if (w > 4096 || w * height > 1_000_000) return;
    const small = document.createElement("canvas");
    small.width = Math.ceil(w / 2);
    small.height = Math.ceil(height / 2);
    const low = small.getContext("2d", { willReadFrequently: true });
    if (!low) return;
    low.drawImage(photo, 0, top, w, height, 0, 0, small.width, small.height);
    low.globalCompositeOperation = "difference";
    low.fillStyle = "white";
    low.fillRect(0, 0, small.width, small.height);

    const source = document.createElement("canvas");
    source.width = w;
    source.height = height;
    const ctx = source.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(small, 0, 0, w, height);
    ctx.globalAlpha = 0.5;
    ctx.drawImage(photo, 0, -top);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "hard-light";
    ctx.drawImage(photo, 0, -top);
    return source;
}

/** How much the wall darkens towards its wings: [across, amount] stops. */
export const lensShade = [
    [0, 0.61],
    [0.19, 0.23],
    [0.52, 0],
    [0.65, 0.02],
    [0.83, 0.18],
    [1, 0.67],
] as const;

// Intersect the viewing rays with a cylindrical screen. Height scales with
// perspective, and longitude determines the horizontal UV. Paint it just
// when the selection or viewport changes, independent of the avatar loop.
// With `lamps`, another canvas shows the picture (ledWall.ts) and this one
// leaves an opening over it.

export function drawScreen(
    canvas: HTMLCanvasElement,
    photo: HTMLImageElement,
    luna: boolean,
    cssHeight: number,
    lamps = false
) {
    const w = canvas.width,
        h = canvas.height;
    const width = photo.naturalWidth,
        ph = photo.naturalHeight;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx || !w || !h || !width || !ph) return false;
    const { mid, height, lens, span, x0, y0, texWidth, vSpan } = wallGeometry(
        w,
        h,
        photo,
        luna,
        cssHeight
    );
    const topEdge = new Path2D(),
        base = new Path2D();
    const Y = (x) => height * 0.5 * Math.hypot(1, ((x * 2) / w - 1) * lens);
    const U = (x) => Math.atan(((x * 2) / w - 1) * lens) / (span * 2) + 0.5;
    const path = new Path2D();
    for (let i = 0; i <= w + 1; i += 2) {
        const x = Math.min(w, i);
        const dy = Y(x);
        topEdge.lineTo(x, mid * h - dy);
        base.lineTo(x, mid * h + dy);
        path.lineTo(x, mid * h - dy);
    }
    for (let x = w; x > 0; x -= 2) path.lineTo(x, mid * h + Y(x));
    path.lineTo(0, mid * h + Y(0));
    path.closePath();
    ctx.fillStyle = "#06080f";
    ctx.fillRect(0, 0, w, h);
    // Indirect light above the screen and a soft mirror on the dark floor.
    const bleed = document.createElement("canvas");
    bleed.width = Math.round(w / 8);
    bleed.height = Math.round(h / 8);
    const glow = bleed.getContext("2d");
    if (!glow) return false;
    glow.scale(bleed.width / w, bleed.height / h);
    for (let x = 0; x < w; x += 8) {
        const u = U(x),
            dy = Y(x + 4);
        glow.save();
        glow.translate(x, mid * h + dy + 2);
        glow.scale(1, -1);
        glow.drawImage(
            photo,
            (x0 + u * texWidth) * width,
            y0 * ph,
            (U(x + 8) - u) * texWidth * width,
            vSpan * ph,
            0,
            -dy * 1.65,
            9,
            dy * 1.65
        );
        glow.restore();
        glow.drawImage(
            photo,
            (x0 + u * texWidth) * width,
            y0 * ph,
            (U(x + 8) - u) * texWidth * width,
            vSpan * ph,
            x,
            -h * 0.08,
            9,
            h * 0.45
        );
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
    ctx.clip(path);
    if (lamps) ctx.clearRect(0, 0, w, h);
    else drawCover();
    ctx.restore();
    function drawCover() {
        const sy = y0 * ph,
            sh = vSpan * ph;
        const top = Math.floor(sy);
        const detail =
            luna || photo.src.endsWith("/thumbnail.jpg")
                ? gameDetail(photo, top, Math.ceil(sy + sh) - top)
                : undefined;
        for (let x = 0; x < w; x++) {
            const u = U(x),
                dy = Y(x + 0.5);
            ctx.drawImage(
                detail || photo,
                (x0 + u * texWidth) * width,
                detail ? sy - top : sy,
                (U(x + 1) - u) * texWidth * width,
                sh,
                x,
                mid * h - dy - 1,
                1,
                2 * dy + 2
            );
        }
        const fade = ctx.createLinearGradient(0, 0, w, 0);
        for (const [k, a] of lensShade)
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
    // Recessed ceiling trim follows the wall and two short light strips on the wings.
    const trim = ctx.createLinearGradient(0, 0, w, 0);
    for (const [k, v] of [
        [0, 0.34],
        [0.21, 0.07],
        [0.5, 0.01],
        [0.79, 0.07],
        [1, 0.34],
    ])
        trim.addColorStop(k, "rgba(222,232,255," + v + ")");
    stroke(topEdge, "#02050c55", 0.018, 0, -0.012);
    stroke(topEdge, "#02030caa", 0.005, 0, -0.021);
    stroke(topEdge, trim, 0.0015, 0, -0.023);
    stroke(topEdge, "#010514bb", 0.004, 0, -0.002);
    stroke(topEdge, "#ecf4ffb8", 0.0013, 0.007);
    stroke(base, "#07080d", 0.012, 0, 0.006);
    stroke(base, "#0404118c", 0.007, 0.004, 0.014);
    stroke(base, "#e9f6ffb0", 0.0015, 0.005, 0.001);
    stroke(base, "#eaf2ff70", 0.001, 0.008, 0.009);
    const rail = ctx.createLinearGradient(0, 0, w, 0);
    for (const [k, v] of [
        [0, 0.22],
        [0.024, 0.95],
        [0.09, 0.84],
        [0.18, 0],
        [0.82, 0],
        [0.91, 0.84],
        [0.976, 0.95],
        [1, 0.22],
    ])
        rail.addColorStop(k, "rgba(229,239,255," + v + ")");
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
