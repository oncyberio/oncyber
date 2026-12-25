import { displayGeometry, endShade } from "./display";

/**
 * The pixels of Home's curved screen.
 *
 * Covers are about a thousand pixels wide, so a large window used to show how
 * far one had been blown up. A stadium screen has the same picture and nobody
 * minds, because each of its pixels is sharp. Read the cover once per pixel
 * of the screen, then draw those at the window's own resolution. They touch,
 * with no grid between them, and a new cover arrives pixel by pixel.
 *
 * Only the picture is drawn here. display.ts paints the frame, the light on
 * the ceiling and the floor, and leaves a hole over this canvas.
 */

/** How large a pixel of a 1440px wide screen is, in CSS pixels. */
const PITCH = 1.5;
/** Any smaller, in device pixels, and it only blurs. */
const MIN_PITCH = 2;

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
 * How many pixels the screen has. They are square on the wall itself. A
 * larger screen gets larger pixels and more of them, and a phone keeps
 * enough of them to read the picture.
 */
export function pixelGrid({ w, ratio, geometry }: LedView) {
    const { lens, reach, span, height } = geometry;
    const zoom = Math.sqrt((w * reach) / ratio / 1440);
    const pitch = Math.max(
        PITCH * ratio * Math.min(1.5, Math.max(0.63, zoom)),
        MIN_PITCH
    );
    return {
        cols: Math.max(1, Math.round((w * span) / lens / pitch)),
        rows: Math.max(1, Math.round(height / pitch)),
    };
}

const quad = `#version 300 es
void main() {
    gl_Position = vec4(
        vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0., 1.);
}`;

// One texel per pixel of the screen: the average of the part of the cover it
// stands for. Beside a cover too tall for the screen, a soft and dim one.
const readCover = `#version 300 es
precision highp float;
uniform sampler2D cover;
uniform vec2 grid;
uniform vec4 crop;
out vec4 color;
void main() {
    // Four reads of a level where a texel is half a pixel wide.
    float level = log2(float(textureSize(cover, 0).x) * crop.z / grid.x) - 1.;
    vec3 sum = vec3(0.);
    for (int i = 0; i < 4; i++) {
        vec2 corner = vec2(i & 1, i >> 1) * .5 - .25;
        vec2 at = crop.xy + (gl_FragCoord.xy + corner) / grid * crop.zw;
        float beside = step(.5, abs(at.x - .5));
        sum += textureLod(cover, at, max(level, 0.) + beside * 5.).rgb
            * (1. - beside * .6);
    }
    color = vec4(sum * .25, 1.);
}`;

// On the way from one cover to the next, the middle of the screen changes
// first and neighbours never turn together. Ends at 1 for every pixel when
// progress does.
const mixCovers = `#version 300 es
precision highp float;
uniform sampler2D before;
uniform sampler2D after;
uniform float progress;
uniform vec2 grid;
out vec4 color;
float noise(vec2 p) {
    vec3 q = fract(p.xyx * .1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
void main() {
    ivec2 cell = ivec2(gl_FragCoord.xy);
    float order = abs(gl_FragCoord.x - grid.x * .5) / grid.x * .9
        + noise(vec2(cell)) * .3;
    float turned = smoothstep(order, order + .25, progress);
    color = vec4(mix(texelFetch(before, cell, 0).rgb,
        texelFetch(after, cell, 0).rgb, turned)
        * (1. + turned * (1. - turned)), 1.);
}`;

// Every pixel is drawn where the viewing ray meets the wall, as in
// display.ts. Colours mix as light, so textures are sRGB and the shader is
// linear until its last lines.
const drawPixels = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform vec2 grid;
uniform vec2 stage;
uniform vec4 wall;
uniform vec2 shade[6];
out vec4 color;
void main() {
    float middle = wall.x, tall = wall.y, lens = wall.z, span = wall.w;
    vec2 pixel = vec2(gl_FragCoord.x, stage.y - gl_FragCoord.y);
    float ray = (pixel.x * 2. / stage.x - 1.) * lens;
    float height = tall * sqrt(1. + ray * ray);
    float width = stage.x * sinh(span) / lens;
    float x = ray / (sinh(span) * 2.) + .5;
    vec2 at = vec2(asinh(ray) / (span * 2.) + .5,
        (pixel.y - middle) / height + .5);
    float edge = min(min(at.y, 1. - at.y) * height,
        min(x, 1. - x) * width) + .5;
    if (edge <= 0.) discard;

    // Even inside, and mixed with its neighbour only across a border.
    vec2 cell = at * grid;
    vec2 border = floor(cell + .5);
    vec2 inside = clamp((cell - border) / max(fwidth(cell), 1e-4), -.5, .5);
    vec3 light = textureLod(picture, (border + inside) / grid, 0.).rgb;
    vec3 shown = mix(light * 12.92, 1.055 * pow(light, vec3(1. / 2.4)) - .055,
        step(.0031308, light));

    float dim = shade[5].y;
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
        // A processor can draw the screen once, not sixty times a second.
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
    let read: Program, blend: Program, draw: Program;
    let board: WebGLFramebuffer;
    let cover: WebGLTexture;
    // One texel per pixel: the picture being left, the picture on its way,
    // and what the screen shows between them.
    let from: WebGLTexture, to: WebGLTexture, now: WebGLTexture;
    let view: LedView & ReturnType<typeof pixelGrid> & { top: number };
    let lost = false,
        frame = 0,
        started = 0,
        progress = 1;

    function bind(unit: number, texture: WebGLTexture) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
    }
    function blank(wrap: number, filter: number) {
        const made = gl.createTexture();
        bind(0, made);
        for (const [name, value] of [
            [gl.TEXTURE_WRAP_S, wrap],
            [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
            [gl.TEXTURE_MIN_FILTER, filter],
        ])
            gl.texParameteri(gl.TEXTURE_2D, name, value);
        return made;
    }
    function setup() {
        view = undefined;
        progress = 1;
        read = program(gl, readCover);
        blend = program(gl, mixCovers);
        draw = program(gl, drawPixels);
        board = gl.createFramebuffer();
        cover = blank(gl.MIRRORED_REPEAT, gl.LINEAR_MIPMAP_LINEAR);
        [from, to, now] = [0, 1, 2].map(() =>
            blank(gl.CLAMP_TO_EDGE, gl.LINEAR)
        );
    }
    /** Give the three pictures one texel per pixel of the screen. */
    function allot(cols: number, rows: number) {
        for (const texture of [from, to, now]) {
            bind(0, texture);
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
        }
    }
    function use({ linked, at }: Program) {
        gl.useProgram(linked);
        gl.uniform2f(at.grid, view.cols, view.rows);
        return at;
    }
    /** Run the program in use over every texel of a picture. */
    function fill(texture: WebGLTexture) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, board);
        gl.framebufferTexture2D(
            gl.FRAMEBUFFER,
            gl.COLOR_ATTACHMENT0,
            gl.TEXTURE_2D,
            texture,
            0
        );
        gl.viewport(0, 0, view.cols, view.rows);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    function render() {
        const { w, h, geometry, top } = view;
        if (progress < 1) {
            const at = use(blend);
            bind(0, from);
            bind(1, to);
            gl.uniform1i(at.before, 0);
            gl.uniform1i(at.after, 1);
            gl.uniform1f(at.progress, progress);
            fill(now);
        }
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clear(gl.COLOR_BUFFER_BIT);
        const at = use(draw);
        bind(0, progress < 1 ? now : to);
        gl.uniform1i(at.picture, 0);
        gl.uniform2f(at.stage, w, canvas.height);
        gl.uniform4f(
            at.wall,
            geometry.mid * h - top,
            geometry.height,
            geometry.lens,
            geometry.span
        );
        gl.uniform2fv(at.shade, endShade(geometry.reach).flat());
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function step(time: number) {
        if (lost) return;
        started ||= time;
        progress = Math.min(1, (time - started) / duration);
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
        const grid = pixelGrid(next);
        const same = view?.cols === grid.cols && view.rows === grid.rows;
        const moving = animate && !still && same;
        // Leave from what the screen shows, also halfway through a change.
        if (moving && progress < 1) [from, now] = [now, from];
        else if (moving) [from, to] = [to, from];

        // The wall is much wider than it is tall. Cover only its own rows.
        const reach =
            (geometry.height / 2) *
            Math.hypot(1, geometry.lens * geometry.reach);
        const top = Math.max(0, Math.floor(geometry.mid * h - reach) - 1);
        const bottom = Math.min(h, Math.ceil(geometry.mid * h + reach) + 1);
        view = { ...next, ...grid, top };
        if (!same) allot(grid.cols, grid.rows);
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== bottom - top) canvas.height = bottom - top;
        canvas.style.top = (top / h) * 100 + "%";
        canvas.style.height = ((bottom - top) / h) * 100 + "%";

        const { x0, y0, texWidth, vSpan } = geometry;
        const at = use(read);
        bind(0, cover);
        gl.uniform1i(at.cover, 0);
        gl.uniform4f(at.crop, x0, y0, texWidth, vSpan);
        fill(to);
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
