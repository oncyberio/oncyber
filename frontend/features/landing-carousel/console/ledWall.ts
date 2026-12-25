import { displayGeometry, lensShade } from "./display";

/**
 * The lamps of Home's curved screen.
 *
 * Covers are at most 1280px wide, so a large window used to show how far
 * one had been stretched. A stadium screen has the same picture and nobody
 * minds, because it is made of lamps. Read the cover once per lamp, then
 * draw every lamp at the window's own resolution. The dots stay sharp at
 * any size, and a new cover arrives lamp by lamp.
 *
 * Only the picture is drawn here. display.ts paints the frame, the light on
 * the ceiling and the floor, and leaves a hole over this canvas.
 */

/** Distance between two lamps in a 1440px window, in CSS pixels. */
const PITCH = 3;
/** Fewer device pixels than this per lamp no longer read as dots. */
const MIN_PIXELS = 4;
/** Lamps along one side of a cabinet, the tiles a real wall is built from. */
const CABINET = 24;

type Geometry = ReturnType<typeof displayGeometry>;

export interface LedView {
    /** The whole stage in device pixels, as painted by display.ts. */
    w: number;
    h: number;
    /** Device pixels per CSS pixel. */
    ratio: number;
    geometry: Geometry;
}

/**
 * How many lamps the screen has. They are square on the wall itself. A
 * larger window gets larger lamps and more of them, and a phone keeps
 * enough of them to read the picture.
 */
export function lampGrid({ w, ratio, geometry }: LedView) {
    const zoom = Math.sqrt(w / ratio / 1440);
    const pitch = Math.max(
        PITCH * ratio * Math.min(1.5, Math.max(0.63, zoom)),
        MIN_PIXELS
    );
    const { lens, span, height } = geometry;
    return {
        cols: Math.max(1, Math.round((w * span) / lens / pitch)),
        rows: Math.max(1, Math.round(height / pitch)),
    };
}

// The middle of the screen changes first, and neighbours never turn together.
// Ends at 1 for every lamp when progress does.
const change = `
uniform sampler2D before;
uniform sampler2D after;
uniform float progress;
uniform vec2 grid;
float noise(vec2 p) {
    vec3 q = fract(p.xyx * .1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
float turned(vec2 cell) {
    float order = abs(cell.x + .5 - grid.x * .5) / grid.x * .9
        + noise(cell) * .3;
    return smoothstep(order, order + .25, progress);
}`;

const quad = `#version 300 es
void main() {
    gl_Position = vec4(
        vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0., 1.);
}`;

// One texel per lamp: the average of the part of the cover it stands for.
const readCover = `#version 300 es
precision highp float;
uniform sampler2D cover;
uniform vec2 grid;
uniform vec4 crop;
out vec4 color;
void main() {
    // Four reads of a level where a texel is half a lamp wide.
    float level = log2(float(textureSize(cover, 0).x) * crop.z / grid.x) - 1.;
    vec3 sum = vec3(0.);
    for (int i = 0; i < 4; i++) {
        vec2 corner = vec2(i & 1, i >> 1) * .5 - .25;
        vec2 at = crop.xy + (gl_FragCoord.xy + corner) / grid * crop.zw;
        sum += textureLod(cover, at, level).rgb;
    }
    color = vec4(sum * .25, 1.);
}`;

// What the lamps show right now, so a visitor who keeps moving through the
// shelf leaves from the picture they see, not from one that never arrived.
const holdState = `#version 300 es
precision highp float;
${change}
out vec4 color;
void main() {
    ivec2 cell = ivec2(gl_FragCoord.xy);
    color = vec4(mix(texelFetch(before, cell, 0).rgb,
        texelFetch(after, cell, 0).rgb, turned(vec2(cell))), 1.);
}`;

// Every lamp is drawn where the viewing ray meets the cylinder, as in
// display.ts. Colours mix as light, so textures are sRGB and the shader is
// linear until its last lines.
const drawLamps = `#version 300 es
precision highp float;
${change}
uniform vec2 screen;
uniform vec4 wall;
uniform vec2 shade[6];
out vec4 color;
// The length of lamp along a row, up to this point.
vec2 litTo(vec2 p) {
    return floor(p) * .85 + clamp(fract(p) - .075, 0., .85);
}
void main() {
    float middle = wall.x, tall = wall.y, lens = wall.z, span = wall.w;
    vec2 pixel = vec2(gl_FragCoord.x, screen.y - gl_FragCoord.y);
    float ray = (pixel.x * 2. / screen.x - 1.) * lens;
    float reach = tall * sqrt(1. + ray * ray);
    vec2 at = vec2(atan(ray) / (span * 2.) + .5,
        (pixel.y - middle) / reach + .5);
    float edge = min(at.y, 1. - at.y) * reach + .5;
    if (edge <= 0.) discard;

    vec2 lamps = at * grid;
    vec2 cell = clamp(floor(lamps), vec2(0.), grid - 1.);
    vec2 blur = fwidth(lamps);

    float turn = turned(cell);
    vec3 lit = mix(texelFetch(before, ivec2(cell), 0).rgb,
        texelFetch(after, ivec2(cell), 0).rgb, turn);
    lit *= 1. + turn * (1. - turn) * 1.6;
    // Lamps have no black ink to rely on. Give them deeper colour instead.
    float grey = dot(lit, vec3(.2126, .7152, .0722));
    lit = max(mix(vec3(grey), lit, 1.14), 0.) * mix(.86, 1., min(grey * 5., 1.));
    vec3 spill = mix(textureLod(before, at, 1.6).rgb,
        textureLod(after, at, 1.6).rgb, turn);

    // A round-cornered lamp in a dark board, softened by the size of a pixel.
    float size = max(blur.x, blur.y), soft = size * .62;
    vec2 corner = abs(lamps - cell - .5) - .17;
    float lamp = 1. - smoothstep(-soft, soft, length(max(corner, 0.)) - .27);
    // With a few pixels per lamp that would turn into moiré. Measure instead
    // how much of the pixel is lamp.
    vec2 reachable = blur * 1.6;
    vec2 filled = (litTo(lamps + reachable * .5) - litTo(lamps - reachable * .5))
        / reachable;
    lamp = mix(lamp, filled.x * filled.y, smoothstep(.12, .26, size));

    vec2 cabinet = lamps / ${CABINET}.;
    vec2 seam = abs(fract(cabinet + .5) - .5) * ${CABINET}.;
    float joint = smoothstep(.06, .06 + max(soft, .16), min(seam.x, seam.y));
    float tint = 1. + (noise(floor(cabinet) + 7.) - .5) * .06
        + (noise(cell + 3.) - .5) * .06;

    vec3 light = (lit * lamp * 1.18 * tint + spill * .25) * mix(.62, 1., joint);
    light = min(light, 1.);
    vec3 shown = mix(light * 12.92, 1.055 * pow(light, vec3(1. / 2.4)) - .055,
        step(.0031308, light));

    float x = pixel.x / screen.x, dim = shade[5].y;
    for (int i = 5; i > 0; i--)
        if (x < shade[i].x)
            dim = mix(shade[i - 1].y, shade[i].y,
                (x - shade[i - 1].x) / (shade[i].x - shade[i - 1].x));
    shown = mix(shown, vec3(2., 6., 15.) / 255., dim);
    float alpha = min(edge, 1.);
    color = vec4(shown * alpha, alpha);
}`;

type Program = ReturnType<typeof program>;

function program(gl: WebGL2RenderingContext, fragment: string) {
    const linked = gl.createProgram();
    for (const [type, source] of [
        [gl.VERTEX_SHADER, quad],
        [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(linked, shader);
        gl.deleteShader(shader);
    }
    gl.linkProgram(linked);
    if (!gl.getProgramParameter(linked, gl.LINK_STATUS))
        throw new Error(gl.getProgramInfoLog(linked) || "LED wall shader");
    const at: Record<string, WebGLUniformLocation> = {};
    const count = gl.getProgramParameter(linked, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
        const name = gl.getActiveUniform(linked, i).name.replace("[0]", "");
        at[name] = gl.getUniformLocation(linked, name);
    }
    return { linked, at };
}

function open(canvas: HTMLCanvasElement) {
    const options: WebGLContextAttributes = {
        alpha: true,
        antialias: false,
        depth: false,
        powerPreference: "low-power",
    };
    try {
        const gl = canvas.getContext("webgl2", {
            ...options,
            failIfMajorPerformanceCaveat: true,
        });
        if (gl) return { gl, still: false };
        // A processor can draw the lamps once, not sixty times a second.
        const slow = canvas.getContext("webgl2", options);
        return slow && { gl: slow, still: true };
    } catch {
        return null;
    }
}

/** Null when the browser has no WebGL2. The stage then paints a flat cover. */
export function createLedWall(canvas: HTMLCanvasElement, duration: number) {
    const opened = open(canvas);
    if (!opened) return null;
    const { gl, still } = opened;
    let read: Program, hold: Program, draw: Program;
    let board: WebGLFramebuffer;
    let cover: WebGLTexture;
    // One texel per lamp: the picture being left, the picture on its way, and
    // a spare for the state between them when the visitor moves on early.
    let from: WebGLTexture, to: WebGLTexture, spare: WebGLTexture;
    let view: LedView & ReturnType<typeof lampGrid> & { top: number };
    let lost = false,
        frame = 0,
        started = 0,
        progress = 1;

    function blank() {
        const made = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, made);
        for (const [name, value] of [
            [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
            [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
            [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
        ])
            gl.texParameteri(gl.TEXTURE_2D, name, value);
        size(1, 1);
        return made;
    }
    /** Give the bound texture its size, without a picture. */
    function size(cols: number, rows: number) {
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.SRGB8_ALPHA8,
            cols,
            rows,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            null
        );
        gl.generateMipmap(gl.TEXTURE_2D);
    }
    function setup() {
        view = undefined;
        progress = 1;
        gl.activeTexture(gl.TEXTURE0);
        read = program(gl, readCover);
        hold = program(gl, holdState);
        draw = program(gl, drawLamps);
        board = gl.createFramebuffer();
        cover = blank();
        [from, to, spare] = [blank(), blank(), blank()];
    }
    function bind(unit: number, texture: WebGLTexture) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
    }
    function use({ linked, at }: Program) {
        gl.useProgram(linked);
        gl.uniform2f(at.grid, view.cols, view.rows);
        if (!at.before) return;
        bind(0, from);
        bind(1, to);
        gl.uniform1i(at.before, 0);
        gl.uniform1i(at.after, 1);
        gl.uniform1f(at.progress, progress);
    }
    /** Fill one texel per lamp of a texture nothing is reading. */
    function fill(texture: WebGLTexture, prepare: () => void) {
        const { cols, rows } = view;
        bind(2, texture);
        size(cols, rows);
        gl.bindFramebuffer(gl.FRAMEBUFFER, board);
        gl.framebufferTexture2D(
            gl.FRAMEBUFFER,
            gl.COLOR_ATTACHMENT0,
            gl.TEXTURE_2D,
            texture,
            0
        );
        gl.viewport(0, 0, cols, rows);
        prepare();
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        bind(2, texture);
        gl.generateMipmap(gl.TEXTURE_2D);
    }
    function render() {
        const { w, h, geometry, top } = view;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clear(gl.COLOR_BUFFER_BIT);
        use(draw);
        gl.uniform2f(draw.at.screen, w, canvas.height);
        gl.uniform4f(
            draw.at.wall,
            geometry.mid * h - top,
            geometry.height,
            geometry.lens,
            geometry.span
        );
        gl.uniform2fv(draw.at.shade, lensShade.flat());
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function step(now: number) {
        if (lost) return;
        started ||= now;
        progress = Math.min(1, (now - started) / duration);
        render();
        if (progress < 1) frame = requestAnimationFrame(step);
    }

    /**
     * Put a cover on the wall. Returns false when its pixels can't be read
     * (another site's picture without permission) or the context is gone.
     */
    function show(photo: HTMLImageElement, next: LedView, animate: boolean) {
        if (lost || gl.isContextLost()) return false;
        try {
            bind(0, cover);
            gl.texImage2D(
                gl.TEXTURE_2D,
                0,
                gl.SRGB8_ALPHA8,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                photo
            );
        } catch {
            return false;
        }
        gl.generateMipmap(gl.TEXTURE_2D);
        cancelAnimationFrame(frame);

        const { geometry, w, h } = next;
        const grid = lampGrid(next);
        const moving =
            animate &&
            !still &&
            view?.cols === grid.cols &&
            view.rows === grid.rows;
        if (moving && progress < 1) {
            fill(spare, () => use(hold));
            [from, spare] = [spare, from];
        } else if (moving) [from, to] = [to, from];

        // The wall is much wider than it is tall. Cover only its own rows.
        const reach = (geometry.height / 2) * Math.hypot(1, geometry.lens);
        const top = Math.max(0, Math.floor(geometry.mid * h - reach) - 1);
        const bottom = Math.min(h, Math.ceil(geometry.mid * h + reach) + 1);
        view = { ...next, ...grid, top };
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== bottom - top) canvas.height = bottom - top;
        canvas.style.top = (top / h) * 100 + "%";
        canvas.style.height = ((bottom - top) / h) * 100 + "%";

        const { x0, y0, texWidth, vSpan } = geometry;
        fill(to, () => {
            use(read);
            bind(0, cover);
            gl.uniform1i(read.at.cover, 0);
            gl.uniform4f(read.at.crop, x0, y0, texWidth, vSpan);
        });
        started = 0;
        progress = moving ? 0 : 1;
        render();
        if (moving) frame = requestAnimationFrame(step);
        return !gl.isContextLost();
    }

    function onLost(event: Event) {
        event.preventDefault();
        lost = true;
        cancelAnimationFrame(frame);
    }
    function onRestored() {
        try {
            setup();
            lost = false;
        } catch {
            // Keep reporting failure, so covers are painted flat.
        }
    }
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    function dispose() {
        cancelAnimationFrame(frame);
        canvas.removeEventListener("webglcontextlost", onLost);
        canvas.removeEventListener("webglcontextrestored", onRestored);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
    try {
        setup();
    } catch {
        dispose();
        return null;
    }
    return { show, dispose };
}

export type LedWall = NonNullable<ReturnType<typeof createLedWall>>;
