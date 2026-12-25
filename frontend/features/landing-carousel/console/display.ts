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

/** Up to this many CSS pixels across, the screen is as wide as the window. */
const FULL_WIDTH = 1440;
/** The longest screen for its height. It fits half the height of a 16:9 cover. */
const LONGEST = 3.6;
/** The least of a tall cover to show. Beyond that, its sides stay soft. */
const SHORTEST_CROP = 0.45;

/**
 * Where the screen is, and which part of a cover it shows. The part is the
 * same at any render resolution, and never stretched one way.
 *
 * Covers are about a thousand pixels wide. Rather than blow one up, the
 * screen stops following a large window and more of the room comes into view.
 */
export function displayGeometry(
    w: number,
    h: number,
    width: number,
    ph: number,
    mobile: boolean,
    luna: boolean,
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
    const cssWidth = (w / h) * cssHeight;
    const fit = Math.min(
        (FULL_WIDTH + (cssWidth - FULL_WIDTH) * 0.3) / cssWidth,
        Math.sinh((LONGEST * height * lens) / w) / lens
    );
    // No slivers of wall beside it.
    const reach = fit > 0.955 ? 1 : fit;
    // Towards its ends the screen comes closer, and gets taller. Spread the
    // cover the same way across, or its sides would look wider than they are.
    const span = Math.asinh(lens * reach);
    const wallAspect = (w * span) / lens / height;
    const imageAspect = width / ph;
    const vSpan = Math.min(
        1,
        Math.max(SHORTEST_CROP, imageAspect / wallAspect)
    );
    const texWidth = (vSpan * wallAspect) / imageAspect;
    // Luna's published cover centers the entrance. Keep the sign above
    // the gate in wide crops, and clear of the avatar in portrait.
    const x0 =
        luna && mobile && texWidth < 1
            ? Math.min(1 - texWidth, 0.5 - texWidth * 0.42)
            : 0.5 - texWidth * 0.5;
    const y0 = luna ? Math.min(0.117, 0.49 * (1 - vSpan)) : 0.5 * (1 - vSpan);

    return { mid, height, lens, reach, span, x0, y0, texWidth, vSpan };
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

/**
 * How much the screen darkens towards its ends: [across, amount] stops. The
 * ends of a screen that stops short of the window stay brighter.
 */
export function endShade(reach: number) {
    const ends = 1 - 0.6 * Math.min(1, (1 - reach) / 0.12);
    return [
        [0, 0.61 * ends],
        [0.19, 0.23 * ends],
        [0.52, 0],
        [0.65, 0.02],
        [0.83, 0.18 * ends],
        [1, 0.67 * ends],
    ];
}

// Intersect the viewing rays with a cylindrical wall. Height scales with
// perspective, and longitude determines the horizontal UV. Paint it just
// when the selection or viewport changes, independent of the avatar loop.
// With `pixels`, another canvas shows the picture (ledWall.ts) and this one
// leaves an opening over it.

export function drawScreen(
    canvas: HTMLCanvasElement,
    photo: HTMLImageElement,
    luna: boolean,
    cssHeight: number,
    pixels = false
) {
    const w = canvas.width,
        h = canvas.height;
    const width = photo.naturalWidth,
        ph = photo.naturalHeight;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx || !w || !h || !width || !ph) return false;
    const { mid, height, lens, reach, span, x0, y0, texWidth, vSpan } =
        wallGeometry(w, h, photo, luna, cssHeight);
    const left = (w * (1 - reach)) / 2,
        right = w - left;
    const ray = (x: number) => ((x * 2) / w - 1) * lens;
    const Y = (x: number) => height * 0.5 * Math.hypot(1, ray(x));
    const U = (x: number) => Math.asinh(ray(x)) / (span * 2) + 0.5;
    /** Between two columns, the wall from its top edge round to its base. */
    function band(from: number, to: number) {
        const path = new Path2D();
        for (let x = from; x < to; x += 2) path.lineTo(x, mid * h - Y(x));
        path.lineTo(to, mid * h - Y(to));
        for (let x = to; x > from; x -= 2) path.lineTo(x, mid * h + Y(x));
        path.lineTo(from, mid * h + Y(from));
        path.closePath();
        return path;
    }
    const topEdge = new Path2D(),
        base = new Path2D();
    for (let i = 0; i <= w + 1; i += 2) {
        const x = Math.min(w, i);
        topEdge.lineTo(x, mid * h - Y(x));
        base.lineTo(x, mid * h + Y(x));
    }
    ctx.fillStyle = "#06080f";
    ctx.fillRect(0, 0, w, h);
    // Dark panels carry on where the screen stops short of the window.
    if (reach < 1) {
        ctx.fillStyle = "#0a0d15";
        ctx.fill(band(0, w));
    }
    // Indirect light above the screen and a soft mirror on the dark floor.
    const bleed = document.createElement("canvas");
    bleed.width = Math.round(w / 8);
    bleed.height = Math.round(h / 8);
    const glow = bleed.getContext("2d");
    if (!glow) return false;
    glow.scale(bleed.width / w, bleed.height / h);
    /** Where on the cover a column of the screen starts. */
    const shown = (x: number) =>
        Math.min(1, Math.max(0, x0 + U(x) * texWidth)) * width;
    /** The colours at one end of the screen, as a soft stripe. */
    function end(from: number) {
        const stripe = document.createElement("canvas");
        stripe.width = 1;
        stripe.height = 4;
        const small = stripe.getContext("2d");
        small.imageSmoothingQuality = "high";
        small.drawImage(
            photo,
            from,
            y0 * ph,
            width * 0.08,
            vSpan * ph,
            0,
            0,
            1,
            4
        );
        return stripe;
    }
    const ends = reach < 1 && [
        end(shown(left)),
        end(shown(right) - width * 0.08),
    ];
    for (let x = 0; x < w; x += 8) {
        // Beside the screen, its ends light the panels less and less.
        const away = Math.max(left - x - 8, x - right) / w;
        const power = away > 0 ? 0.8 * Math.max(0, 1 - away / 0.2) ** 2 : 1;
        if (!power) continue;
        const from = shown(x);
        const [source, sx, sy, sw, sh] =
            away > 0
                ? ([ends[x < left ? 0 : 1], 0, 0, 1, 4] as const)
                : ([
                      photo,
                      from,
                      y0 * ph,
                      Math.max(1, shown(x + 8) - from),
                      vSpan * ph,
                  ] as const);
        const dy = Y(x + 4);
        glow.globalAlpha = power;
        glow.save();
        glow.translate(x, mid * h + dy + 2);
        glow.scale(1, -1);
        glow.drawImage(source, sx, sy, sw, sh, 0, -dy * 1.65, 9, dy * 1.65);
        glow.restore();
        const top = -h * 0.08;
        const tall = away > 0 ? mid * h + dy : h * 0.37;
        glow.drawImage(source, sx, sy, sw, sh, x, top, 9, tall - top);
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
    ctx.clip(band(left, right));
    if (pixels) ctx.clearRect(0, 0, w, h);
    else drawCover();
    ctx.restore();
    function drawCover() {
        ctx.fillRect(0, 0, w, h);
        const sy = y0 * ph,
            sh = vSpan * ph;
        const top = Math.floor(sy);
        const detail =
            luna || photo.src.endsWith("/thumbnail.jpg")
                ? gameDetail(photo, top, Math.ceil(sy + sh) - top)
                : undefined;
        for (let x = Math.floor(left); x < right; x++) {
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
        const fade = ctx.createLinearGradient(left, 0, right, 0);
        for (const [k, a] of endShade(reach))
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
    if (reach < 1) {
        const start = left / w;
        // A frame around the screen. The edge of the wall beside it is unlit.
        const posts = new Path2D();
        for (const x of [left, right]) {
            posts.moveTo(x, mid * h - Y(x));
            posts.lineTo(x, mid * h + Y(x));
        }
        stroke(posts, "#03050b", 0.009);
        // Light catches their upper half. A title may stand over the rest.
        const lit = ctx.createLinearGradient(0, mid * h, 0, mid * h - Y(left));
        lit.addColorStop(0.1, "#ecf4ff00");
        lit.addColorStop(1, "#ecf4ff80");
        stroke(posts, lit, 0.0013);
        stroke(
            topEdge,
            across("236,244,255", [
                [0, 0.16],
                [start * 0.97, 0.16],
                [start, 0.72],
                [1 - start, 0.72],
                [1 - start * 0.97, 0.16],
                [1, 0.16],
            ]),
            0.0013
        );
    } else stroke(topEdge, "#ecf4ffb8", 0.0013, 0.007);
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
