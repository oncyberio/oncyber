import * as THREE from "three/webgpu";
import {
    cameraPosition,
    float as tslFloat,
    fwidth,
    mix,
    modelWorldMatrixInverse,
    positionLocal,
    smoothstep,
    texture,
    uniform,
    uv,
    vec2,
    vec3,
    vec4,
} from "three/tsl";

// Metres in the lobby. The ends curve towards the player.
const RADIUS = 22;
const HALF_ANGLE = Math.asin(10 / RADIUS);
const WIDTH = 2 * RADIUS * HALF_ANGLE;
const HEIGHT = 6.5;
const BOTTOM = 0.08;
const BACK = -5;
// The screen on Home is made of lamps (landing-carousel/console/ledWall.ts),
// and so is this one. They are 5 cm apart: about as fine as on Home from
// where a visitor arrives, and a wall of lights up close.
const LAMPS = [Math.round(WIDTH / 0.05), Math.round(HEIGHT / 0.05)] as const;
/** Lamps along one side of a cabinet, the tiles a real wall is built from. */
const CABINET = 24;

/**
 * The lamp under this point: where on the cover its colour comes from, how
 * much of the pixel it lights, and the levels of detail to skip from afar.
 */
function lampPattern() {
    const grid = vec2(...LAMPS);
    const at = uv().mul(grid);
    const centre = at.floor().add(0.5);
    const pixel = fwidth(at);
    // The part of a lamp that one pixel covers.
    const blur = pixel.x.max(pixel.y);
    const soft = blur.mul(0.62);
    // Up close, a round-cornered lamp in a dark board.
    const gap = at.sub(centre).abs().sub(0.17).max(0).length().sub(0.27);
    const near = smoothstep(soft.negate(), soft, gap).oneMinus();
    // A few pixels per lamp would shimmer. Measure instead how much of the
    // pixel is lamp: the length lit up to its far side, less its near side.
    const reach = pixel.mul(1.6).max(0.001);
    const litTo = (p: typeof at) =>
        p.floor().mul(0.85).add(p.fract().sub(0.075).clamp(0, 0.85));
    const lit = litTo(at.add(reach.mul(0.5)))
        .sub(litTo(at.sub(reach.mul(0.5))))
        .div(reach);
    const far = smoothstep(0.32, 0.7, blur);
    const joint = at.div(CABINET).add(0.5).fract().sub(0.5).abs().mul(CABINET);
    return {
        coords: mix(centre, at, far).div(grid),
        skip: blur.max(0.5).log2().add(1),
        lamp: mix(
            mix(near, lit.x.mul(lit.y), smoothstep(0.12, 0.26, blur)),
            0.72,
            far
        ).mul(
            mix(
                0.62,
                1,
                smoothstep(0.06, blur.max(0.16).add(0.06), joint.x.min(joint.y))
            )
        ),
    };
}

function curvedPanel() {
    const plane = new THREE.PlaneGeometry(WIDTH, HEIGHT, 64);
    const { position } = plane.attributes;
    for (let i = 0; i < position.count; i++) {
        const a = position.getX(i) / RADIUS;
        position.setXYZ(
            i,
            RADIUS * Math.sin(a),
            position.getY(i) + HEIGHT / 2 + BOTTOM,
            BACK + RADIUS * (1 - Math.cos(a))
        );
    }
    plane.computeVertexNormals();
    return plane;
}

// Intersect the reflected eye ray with the same cylinder as the panel.
// This tracks the viewer even when walking sideways. A single increasingly
// coarse mip sample softens the reflection without a second scene render.
function mirrorCoordinates() {
    const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
    const delta = positionLocal.xz.sub(eye.xz);
    const distance = delta.length().max(0.001);
    const direction = delta.div(distance);
    const center = vec2(0, BACK + RADIUS).sub(positionLocal.xz);
    const along = center.dot(direction);
    const t = along.add(
        along
            .mul(along)
            .add(RADIUS * RADIUS)
            .sub(center.dot(center))
            .max(0)
            .sqrt()
    );
    const hit = positionLocal.xz.add(direction.mul(t));
    const x = hit.x
        .div(RADIUS)
        .clamp(-1, 1)
        .asin()
        .div(2 * HALF_ANGLE)
        .add(0.5);
    const y = t.mul(eye.y).div(distance).sub(BOTTOM).div(HEIGHT);
    // Reject the far side of the cylinder and points outside the arc.
    const fade = smoothstep(0, 1, y)
        .oneMinus()
        .mul(smoothstep(-0.025, 0.01, y))
        .mul(smoothstep(0, 0.045, x.min(x.oneMinus())))
        .mul(smoothstep(BACK + 3, BACK + 4, hit.y).oneMinus());
    return { coords: vec2(x, y), fade, level: y.clamp().mul(4).add(1.4) };
}

function safeCover(src: string) {
    if (!src?.trim()) return;
    try {
        const url = new URL(src, window.location.href);
        if (url.username || url.password) return;
        if (
            url.protocol === "https:" ||
            (url.protocol === "http:" && url.origin === window.location.origin)
        )
            return url.href;
    } catch {
        // A malformed cover should still allow the local fallback.
    }
}

export function createConsoleWall() {
    const group = new THREE.Group();
    group.name = "lobby-console-wall";
    // Do not submit either draw before the first image. The texture binding
    // stays an ordinary sRGB image on both renderer backends.
    let active = new THREE.Texture();
    active.colorSpace = THREE.SRGBColorSpace;
    const visibility = uniform(1);
    const crop = uniform(new THREE.Vector2(1, 1));
    const panel = new THREE.MeshBasicNodeMaterial({
        toneMapped: false,
        fog: false,
        transparent: true,
        depthWrite: false,
    });
    panel.opacityNode = visibility;
    const point = uv().sub(0.5);
    // One lamp stands for this many levels of the cover's detail.
    const level = uniform(0);
    const { coords, skip, lamp } = lampPattern();
    const art = texture(
        active,
        coords.sub(0.5).mul(crop).add(0.5),
        level.add(skip)
    );
    const spill = texture(active, point.mul(crop).add(0.5), level.add(1.6));
    const lit = art.rgb.mul(lamp).mul(1.18).add(spill.rgb.mul(0.25)).min(1);
    const edge = vec2(0.5).sub(point.abs()).mul(vec2(WIDTH, HEIGHT));
    const inset = edge.x.min(edge.y);
    // Dark bezel with a narrow highlight along its outer edge.
    const trim = mix(vec3(0.15), vec3(0.006), smoothstep(0.005, 0.03, inset));
    panel.colorNode = mix(
        trim,
        lit.mul(tslFloat(1).sub(point.dot(point).mul(0.34))),
        smoothstep(0.082, 0.1, inset)
    );
    const screen = new THREE.Mesh(curvedPanel(), panel);
    const mirror = mirrorCoordinates();
    const reflection = texture(
        active,
        mirror.coords.sub(0.5).mul(crop).add(0.5),
        mirror.level
    );
    const floor = new THREE.MeshBasicNodeMaterial({
        // Keep the reflection above the coplanar grid at grazing angles,
        // while allowing foreground avatars to occlude it.
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
        toneMapped: false,
        fog: false,
        transparent: true,
        depthWrite: false,
    });
    floor.colorNode = reflection.rgb;
    floor.opacityNode = mirror.fade.mul(0.33).mul(visibility);
    const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(26, 13)
            .rotateX(-Math.PI / 2)
            .translate(0, 0.009, BACK + 6.5),
        floor
    );
    screen.visible = glow.visible = false;
    // Paint before ground shadows and other transparent lobby elements.
    screen.renderOrder = -2;
    glow.renderOrder = -1;
    glow.raycast = () => {};
    group.add(screen, glow);

    const loader = new THREE.ImageLoader().setCrossOrigin("anonymous");
    let current = "";
    let request = 0;
    let disposed = false;
    return {
        group,
        screen,
        // The server places visitors anywhere on an eight-metre radius.
        // Centre the personal display eight metres in front of their spawn.
        anchorAt(x: number, z: number) {
            group.position.set(x, 0, z - 8 - BACK);
        },
        setVisibility(amount: number) {
            visibility.value = THREE.MathUtils.clamp(amount, 0, 1);
        },
        setCover(src: string, fallback: string) {
            if (disposed) return;
            const key = JSON.stringify([src, fallback]);
            if (current === key) return;
            current = key;
            const version = ++request;
            const urls = [
                ...new Set([safeCover(src), safeCover(fallback)]),
            ].filter(Boolean);
            function loadNext() {
                if (disposed || request !== version) return;
                const url = urls.shift();
                if (!url) return;
                loader.load(
                    url,
                    (image) => {
                        if (disposed || request !== version) return;
                        const map = new THREE.Texture(image);
                        map.colorSpace = THREE.SRGBColorSpace;
                        map.needsUpdate = true;
                        const ratio =
                            image.width / image.height / (WIDTH / HEIGHT);
                        crop.value.set(
                            Math.min(1, 1 / ratio),
                            Math.min(1, ratio)
                        );
                        level.value = Math.max(
                            0,
                            Math.log2((image.width * crop.value.x) / LAMPS[0])
                        );
                        art.value = spill.value = reflection.value = map;
                        panel.needsUpdate = floor.needsUpdate = true;
                        screen.visible = glow.visible = true;
                        active.dispose();
                        active = map;
                    },
                    undefined,
                    loadNext
                );
            }
            loadNext();
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            group.removeFromParent();
            group.clear();
            screen.geometry.dispose();
            glow.geometry.dispose();
            panel.dispose();
            floor.dispose();
            active.dispose();
        },
    };
}
