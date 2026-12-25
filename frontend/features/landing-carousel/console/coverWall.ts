import { displayGeometry, endShade } from "./display";

/**
 * The picture on Home's curved screen.
 *
 * A game brings a cover made for it, and it is drawn as sharp as it is. A
 * gallery's is often a thousand pixels wide, so a large window would show how
 * far it had been blown up. A stadium screen has the same picture and nobody
 * minds, because each of its pixels is sharp. Such a cover is read once per
 * pixel of the screen. They touch, with no grid between them, and the cover
 * arrives pixel by pixel.
 *
 * Only the picture is drawn here. display.ts paints the frame, the light on
 * the ceiling and the floor, and leaves a hole over this canvas.
 */

/**
 * How large a pixel is in a window of 1440 by 900, in CSS pixels. At half
 * this size a cover only looks blurred.
 */
const PITCH = 2.8;
/** Any smaller, in device pixels, and it only blurs. */
const MIN_PITCH = 2;

type Geometry = ReturnType<typeof displayGeometry>;

export interface WallView {
    /** The whole stage in device pixels, as painted by display.ts. */
    w: number;
    h: number;
    /** Device pixels per CSS pixel. */
    ratio: number;
    geometry: Geometry;
    /** Whether to show a cover as the pixels of a large screen. */
    pixelated: boolean;
}

/** The wall rolled out flat, in device pixels at its middle. */
function flat({ w, geometry: { lens, span, height } }: WallView) {
    return [(w * span) / lens, height];
}

/**
 * How many pixels the screen has. They are square on the wall itself. A
 * larger screen gets larger pixels and more of them, and a phone keeps
 * enough of them to read the picture.
 */
export function pixelGrid(view: WallView) {
    const { w, h, ratio } = view;
    const zoom = Math.sqrt(Math.min(w / 1440, h / 900) / ratio);
    const pitch = Math.max(
        PITCH * ratio * Math.min(1.5, Math.max(0.5, zoom)),
        MIN_PITCH
    );
    const [cols, rows] = flat(view).map((side) =>
        Math.max(1, Math.round(side / pitch))
    );
    return { cols, rows };
}

const quad = `#version 300 es
void main() {
    gl_Position = vec4(
        vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0., 1.);
}`;

// The part of a cover the wall shows, rolled out flat. Beside a cover too
// tall for the screen, a soft and dim one.
const readCover = `#version 300 es
precision highp float;
uniform sampler2D cover;
uniform vec2 size;
uniform vec2 grid;
uniform vec4 crop;
out vec4 color;
vec4 weights(float t) {
    return vec4(((2. - t) * t - 1.) * t, (3. * t - 5.) * t * t + 2.,
        ((4. - 3. * t) * t + 1.) * t, (t - 1.) * t * t) * .5;
}
// Enlarge a cover along smooth curves (Catmull-Rom). It keeps edges crisp.
vec3 enlarged(vec2 at) {
    vec2 texels = vec2(textureSize(cover, 0));
    vec2 spot = at * texels - .5;
    vec2 corner = floor(spot);
    vec4 across = weights(spot.x - corner.x);
    vec4 down = weights(spot.y - corner.y);
    vec3 sum = vec3(0.);
    for (int i = 0; i < 16; i++)
        sum += textureLod(cover,
            (corner + vec2(i & 3, i >> 2) - .5) / texels, 0.).rgb
            * across[i & 3] * down[i >> 2];
    return clamp(sum, 0., 1.);
}
vec3 shown(vec2 at, float level) {
    float beside = step(.5, abs(at.x - .5));
    return textureLod(cover, at, level + beside * 5.).rgb
        * (1. - beside * .6);
}
void main() {
    vec2 at = gl_FragCoord.xy / size;
    bool pixels = grid.x > 0.;
    vec2 cells = pixels ? grid : size;
    if (pixels) at = (floor(at * grid) + .5) / grid;
    // Texels of the cover to one of these.
    float share = float(textureSize(cover, 0).x) * crop.z / cells.x;
    vec2 middle = crop.xy + at * crop.zw;
    if (!pixels && share < 1. && abs(middle.x - .5) < .5) {
        color = vec4(enlarged(middle), 1.);
        return;
    }
    // Four reads of a level where a texel is half as wide.
    float level = max(log2(share) - 1., 0.);
    vec3 own = vec3(0.);
    vec3 around = vec3(0.);
    for (int i = 0; i < 4; i++) {
        vec2 aside = vec2(i & 1, i >> 1) - .5;
        own += shown(middle + aside * .5 / cells * crop.zw, level);
        if (pixels)
            around += shown(middle + aside * 2. / cells * crop.zw, level + 1.);
    }
    // Set a pixel off from the ones around it, or they run into each other.
    if (pixels) own += (own - around) * .35;
    color = vec4(clamp(own * .25, 0., 1.), 1.);
}`;

// On the way from one cover to the next, the middle of the screen changes
// first: pixel by pixel, never two neighbours together, or in one soft wave.
// Ends at 1 everywhere when progress does.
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
vec3 changing(vec2 at) {
    vec3 next = texture(after, at).rgb;
    if (progress >= 1.) return next;
    vec3 last = texture(before, at).rgb;
    if (grid.x < 1.) {
        float order = abs(at.x - .5) * .7;
        return mix(last, next, smoothstep(order, order + .65, progress));
    }
    vec2 cell = floor(at * grid);
    float order = abs((cell.x + .5) / grid.x - .5) * .9 + noise(cell) * .3;
    float turned = smoothstep(order, order + .25, progress);
    return mix(last, next, turned) * (1. + turned * (1. - turned));
}`;

/** What the wall shows halfway, to leave from for another cover. */
const keepChange = `#version 300 es
precision highp float;
uniform vec2 size;
out vec4 color;
${change}
void main() {
    color = vec4(changing(gl_FragCoord.xy / size), 1.);
}`;

// The wall is drawn where the viewing rays meet it, as in display.ts.
// Colours mix as light, so textures are sRGB and the shader is linear until
// its last lines.
const drawWall = `#version 300 es
precision highp float;
uniform vec2 stage;
uniform vec4 wall;
uniform vec2 shade[6];
out vec4 color;
${change}
void main() {
    float middle = wall.x, tall = wall.y, lens = wall.z, span = wall.w;
    vec2 pixel = vec2(gl_FragCoord.x, stage.y - gl_FragCoord.y);
    float x = pixel.x / stage.x;
    float ray = (x * 2. - 1.) * lens;
    float height = tall * sqrt(1. + ray * ray);
    vec2 at = vec2(asinh(ray) / (span * 2.) + .5,
        (pixel.y - middle) / height + .5);
    float edge = min(at.y, 1. - at.y) * height + .5;
    if (edge <= 0.) discard;

    vec3 light = changing(at);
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
        throw new Error(gl.getProgramInfoLog(linked) || "Cover wall shader");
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
export function createCoverWall(canvas: HTMLCanvasElement, duration: number) {
    const opened = open(canvas);
    if (!opened) return null;
    const { gl, still } = opened;
    let read: Program, keep: Program, draw: Program;
    let board: WebGLFramebuffer;
    let cover: WebGLTexture;
    // The wall rolled out flat: the picture being left, the one on its way,
    // and room to keep what lies between them.
    let from: WebGLTexture, to: WebGLTexture, spare: WebGLTexture;
    let view: WallView & {
        size: number[];
        grid: number[];
        top: number;
    };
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
        keep = program(gl, keepChange);
        draw = program(gl, drawWall);
        board = gl.createFramebuffer();
        cover = blank(gl.MIRRORED_REPEAT, gl.LINEAR_MIPMAP_LINEAR);
        [from, to, spare] = [0, 1, 2].map(() =>
            blank(gl.CLAMP_TO_EDGE, gl.LINEAR)
        );
    }
    /** Fine enough for the ends of the wall, which come closer. */
    function resolution(next: WallView) {
        const most = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        const near = Math.hypot(1, next.geometry.lens);
        return flat(next).map((side) =>
            Math.min(most, Math.round(side * near))
        );
    }
    function allot([width, height]: number[]) {
        for (const texture of [from, to, spare]) {
            bind(0, texture);
            gl.texImage2D(
                gl.TEXTURE_2D,
                0,
                gl.SRGB8_ALPHA8,
                width,
                height,
                0,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                null
            );
        }
    }
    function use({ linked, at }: Program) {
        gl.useProgram(linked);
        gl.uniform2fv(at.size, view.size);
        gl.uniform2fv(at.grid, view.grid);
        return at;
    }
    function useChange(program: Program) {
        const at = use(program);
        bind(0, from);
        bind(1, to);
        gl.uniform1i(at.before, 0);
        gl.uniform1i(at.after, 1);
        gl.uniform1f(at.progress, progress);
        return at;
    }
    /** Run the program in use over a whole picture. */
    function fill(texture: WebGLTexture) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, board);
        gl.framebufferTexture2D(
            gl.FRAMEBUFFER,
            gl.COLOR_ATTACHMENT0,
            gl.TEXTURE_2D,
            texture,
            0
        );
        gl.viewport(0, 0, view.size[0], view.size[1]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    function render() {
        const { w, h, geometry, top } = view;
        const at = useChange(draw);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(at.stage, w, canvas.height);
        gl.uniform4f(
            at.wall,
            geometry.mid * h - top,
            geometry.height,
            geometry.lens,
            geometry.span
        );
        gl.uniform2fv(at.shade, endShade.flat());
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
    function show(photo: HTMLImageElement, next: WallView, animate: boolean) {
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

        const { geometry, w, h, pixelated } = next;
        const size = resolution(next);
        const same = view?.size.join() === size.join();
        const moving = animate && !still && same;
        // Leave from what the screen shows, also halfway through a change.
        if (moving && progress < 1) {
            useChange(keep);
            fill(spare);
            [from, spare] = [spare, from];
        } else if (moving) [from, to] = [to, from];

        // The wall is much wider than it is tall. Cover only its own rows.
        const reach = (geometry.height / 2) * Math.hypot(1, geometry.lens);
        const top = Math.max(0, Math.floor(geometry.mid * h - reach) - 1);
        const bottom = Math.min(h, Math.ceil(geometry.mid * h + reach) + 1);
        const { cols, rows } = pixelGrid(next);
        view = { ...next, size, grid: pixelated ? [cols, rows] : [0, 0], top };
        if (!same) allot(size);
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

export type CoverWall = NonNullable<ReturnType<typeof createCoverWall>>;
