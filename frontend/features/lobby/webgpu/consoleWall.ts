import * as THREE from "three/webgpu";
import {
    cameraPosition,
    float,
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
    const art = texture(active, point.mul(crop).add(0.5));
    const edge = vec2(0.5).sub(point.abs()).mul(vec2(WIDTH, HEIGHT));
    const inset = edge.x.min(edge.y);
    // Dark bezel with a narrow highlight along its outer edge.
    const trim = mix(vec3(0.15), vec3(0.006), smoothstep(0.005, 0.03, inset));
    panel.colorNode = mix(
        trim,
        art.rgb.mul(float(1).sub(point.dot(point).mul(0.34))),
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
    const spill = new THREE.Mesh(
        new THREE.PlaneGeometry(26, 13)
            .rotateX(-Math.PI / 2)
            .translate(0, 0.009, BACK + 6.5),
        floor
    );
    screen.visible = spill.visible = false;
    // Paint before ground shadows and other transparent lobby elements.
    screen.renderOrder = -2;
    spill.renderOrder = -1;
    spill.raycast = () => {};
    group.add(screen, spill);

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
                        art.value = reflection.value = map;
                        panel.needsUpdate = floor.needsUpdate = true;
                        screen.visible = spill.visible = true;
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
            spill.geometry.dispose();
            panel.dispose();
            floor.dispose();
            active.dispose();
        },
    };
}
