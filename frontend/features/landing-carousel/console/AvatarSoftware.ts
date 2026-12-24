import {
    Matrix3,
    Matrix4,
    Vector3,
    Vector4,
    type Color,
    type PerspectiveCamera,
} from "three";
import type { Body } from "./AvatarRenderer";

// Small lookup tables keep sRGB conversion out of the per-pixel hot path.
const linear = Float32Array.from({ length: 256 }, (_, i) =>
    i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4
);
const srgb = Uint8ClampedArray.from({ length: 4096 }, (_, i) => {
    const x = i / 4095;
    return 255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);
});
const encode = (x: number) => srgb[Math.min(4095, Math.round(x * 4095))];

function readTexture(image: ImageBitmap | HTMLImageElement) {
    const source = document.createElement("canvas");
    source.width = image.width;
    source.height = image.height;
    const context = source.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, source.width, source.height);
}

// This fallback only needs the bundled Regulars' single opaque indexed mesh.
// Reuse the skinned pose, camera and shirt mask from the WebGL preview.
export function createSoftwareAvatar(
    context: CanvasRenderingContext2D,
    camera: PerspectiveCamera,
    mesh: Body,
    [start, end, gain]: [number, number, number] = [0, 0, 1]
) {
    const texture = readTexture(mesh.material.map.image);
    const { data, width: tw, height: th } = texture;
    const {
        index,
        attributes: { position, normal, uv },
    } = mesh.geometry;
    const vertices = Array.from({ length: position.count }, (_, i) => ({
        x: 0,
        y: 0,
        z: 0,
        light: 0,
        warm: 0,
        cool: 0,
        u: uv.getX(i) * tw - 0.5,
        v: uv.getY(i) * th - 0.5,
    }));
    const view = new Matrix4(),
        normals = new Matrix3();
    const p = new Vector3(),
        n = new Vector3(),
        direction = new Vector4();
    // The pinned Three r187 supports w=0 for directions. Its r180 type
    // declarations list only the position overload.
    const skin = mesh as Body & {
        applyBoneTransform(i: number, v: Vector4): Vector4;
    };
    camera.updateMatrixWorld();
    let frame: ImageData, depth: Float32Array;

    return (dye: Color | null) => {
        const { width, height } = context.canvas;
        if (frame?.width !== width || frame?.height !== height) {
            frame = context.createImageData(width, height);
            depth = new Float32Array(width * height);
        }
        const pixels = frame.data;
        pixels.fill(0);
        depth.fill(0);
        view.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
        normals.getNormalMatrix(view);
        for (let i = 0; i < vertices.length; i++) {
            const vertex = vertices[i];
            mesh.getVertexPosition(i, p).applyMatrix4(view);
            vertex.z = -1 / p.z;
            p.applyMatrix4(camera.projectionMatrix);
            vertex.x = ((p.x + 1) * width) / 2;
            vertex.y = ((1 - p.y) * height) / 2;

            direction.set(normal.getX(i), normal.getY(i), normal.getZ(i), 0);
            skin.applyBoneTransform(i, direction);
            n.set(direction.x, direction.y, direction.z).applyNormalMatrix(
                normals
            );
            const rim =
                (1 - Math.min(1, Math.max(0, n.z))) ** 2.5 *
                (n.y * 0.32 + 0.58);
            vertex.light = 0.98 + 0.21 * n.y - 0.09 * n.x;
            vertex.warm = rim * Math.max(0, -n.x);
            vertex.cool = rim * Math.max(0, n.x);
        }

        for (let i = 0; i < index.count; i += 3) {
            const first = index.getX(i);
            const a = vertices[first],
                b = vertices[index.getX(i + 1)],
                c = vertices[index.getX(i + 2)];
            const det = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
            if (det >= 0) continue; // Back face, or projected to a line.
            const shirt = dye && first >= start && first < end;
            const left = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x) - 0.5));
            const right = Math.min(width - 1, Math.max(a.x, b.x, c.x) - 0.5);
            const top = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y) - 0.5));
            const bottom = Math.min(height - 1, Math.max(a.y, b.y, c.y) - 0.5);
            for (let y = top; y <= bottom; y++) {
                for (let x = left; x <= right; x++) {
                    // Perspective-correct barycentric weights and inverse depth.
                    const dx = x + 0.5 - c.x,
                        dy = y + 0.5 - c.y;
                    let r = ((b.y - c.y) * dx + (c.x - b.x) * dy) / det;
                    let s = ((c.y - a.y) * dx + (a.x - c.x) * dy) / det;
                    let t = 1 - r - s;
                    if (r < 0 || s < 0 || t < 0) continue;
                    r *= a.z;
                    s *= b.z;
                    t *= c.z;
                    const z = r + s + t,
                        pixel = y * width + x;
                    if (z <= depth[pixel]) continue;
                    depth[pixel] = z;
                    r /= z;
                    s /= z;
                    t /= z;

                    // Bilinear texture sampling keeps the face stable while turning.
                    const u = Math.min(
                        tw - 1,
                        Math.max(0, r * a.u + s * b.u + t * c.u)
                    );
                    const v = Math.min(
                        th - 1,
                        Math.max(0, r * a.v + s * b.v + t * c.v)
                    );
                    const ix = Math.min(tw - 2, Math.floor(u)),
                        iy = Math.min(th - 2, Math.floor(v));
                    const fx = u - ix,
                        fy = v - iy;
                    const offset = (iy * tw + ix) * 4;
                    const red = sample(data, offset, tw, fx, fy);
                    const green = sample(data, offset + 1, tw, fx, fy);
                    const blue = sample(data, offset + 2, tw, fx, fy);

                    const light = r * a.light + s * b.light + t * c.light;
                    const warm = r * a.warm + s * b.warm + t * c.warm;
                    const cool = r * a.cool + s * b.cool + t * c.cool;
                    const cloth = shirt
                        ? gain *
                          Math.max(
                              0.001,
                              0.28 * red + 0.56 * green + 0.16 * blue
                          ) **
                              0.65
                        : 0;
                    const j = pixel * 4;
                    pixels[j] = encode(
                        light * (shirt ? dye.r * cloth : red) +
                            warm +
                            0.62 * cool
                    );
                    pixels[j + 1] = encode(
                        light * (shirt ? dye.g * cloth : green) +
                            0.71 * (warm + cool)
                    );
                    pixels[j + 2] = encode(
                        light * (shirt ? dye.b * cloth : blue) +
                            0.41 * warm +
                            cool
                    );
                    pixels[j + 3] = 255;
                }
            }
        }
        context.putImageData(frame, 0, 0);
    };
}

function sample(
    data: Uint8ClampedArray,
    i: number,
    width: number,
    x: number,
    y: number
) {
    const j = i + width * 4;
    return (
        (1 - y) * ((1 - x) * linear[data[i]] + x * linear[data[i + 4]]) +
        y * ((1 - x) * linear[data[j]] + x * linear[data[j + 4]])
    );
}
