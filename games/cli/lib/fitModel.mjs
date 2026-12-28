// `oncyber fit`: one model file made to fit a game. A sculpture, a scan or
// a generated model arrives with ten or a hundred times the triangles a
// phone can draw, at any size, standing anywhere. The build compresses the
// download (models.mjs) but never removes a triangle, so this does, once,
// into a file the creator looks at and keeps. docs/games/models.md says when.
//
// Triangles go where they show least: everything is simplified to the same
// error in metres, so a small detail and a large wall lose the same amount
// of shape, where sharing out a budget by mesh would melt the small ones.
// Parts that stand together are simplified together, so the line where two
// materials meet (a lip, a collar) moves as one and never opens. Normals,
// colours, texture coordinates, what a bone pulls and what an expression
// moves all count towards the error.
//
// Vertices are only ever dropped, never moved or made up, and only the mesh
// data is written anew. Everything else in the file (materials, images,
// skeletons, animations, a VRM's own data, an extension nobody here has
// heard of) stays as it was, byte for byte.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";

/** Said as it is, with exit 1: the file or the request is the problem. */
export class FitProblem extends Error {}

/** What each attribute weighs against the shape itself, per component. */
const WEIGHTS = { NORMAL: 0.5, COLOR_0: 1, TEXCOORD_0: 1 };
/**
 * Bones and expressions have too many numbers to hand over one by one
 * (57 expressions of 3 each). Mixed into a few by fixed random signs, two
 * vertices that move differently still differ (Johnson-Lindenstrauss).
 */
const SKIN_MIX = 4;
const MORPH_MIX = 6;
/** The first of the two columns `shown` gives texture coordinates. */
const UV_COLUMN = 7;
/** meshoptimizer's mark for a vertex whose seam must stay a seam. */
const PROTECT = 2;
/** Halvings of the error's range: past this the count hardly changes. */
const STEPS = 16;

/**
 * A phone held up, the hardest case: 900 lines over a 50 degree view, so a
 * change of half a line at a distance of 1 m is this many metres.
 */
const UNSEEN_AT_A_METRE = Math.tan((50 / 2) * (Math.PI / 180)) / 900;

const GLB = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;

async function tools() {
    const [core, extensions, meshopt] = await Promise.all([
        import("@gltf-transform/core"),
        import("@gltf-transform/extensions"),
        import("meshoptimizer"),
    ]);
    await meshopt.MeshoptDecoder.ready;
    await meshopt.MeshoptSimplifier.ready;
    return { core, extensions, meshopt };
}

const view = (bytes) =>
    Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** The two chunks of a .glb. */
function readGlb(bytes) {
    const file = view(bytes);
    if (file.length < 20 || file.readUInt32LE(0) !== GLB)
        throw new FitProblem("it is not a .glb");
    let json = null;
    let bin = Buffer.alloc(0);
    for (let at = 12; at + 8 <= file.length; ) {
        const length = file.readUInt32LE(at);
        const kind = file.readUInt32LE(at + 4);
        const data = file.subarray(at + 8, at + 8 + length);
        if (kind === JSON_CHUNK) json = JSON.parse(data.toString("utf8"));
        else if (kind === BIN_CHUNK) bin = data;
        at += 8 + length;
    }
    if (!json) throw new FitProblem("it is not a .glb");
    return { json, bin };
}

function writeGlb(json, bin) {
    const text = Buffer.from(JSON.stringify(json));
    const pad = Buffer.alloc((4 - (text.length % 4)) % 4, 0x20);
    const head = Buffer.alloc(20);
    head.writeUInt32LE(GLB, 0);
    head.writeUInt32LE(2, 4);
    head.writeUInt32LE(28 + text.length + pad.length + bin.length, 8);
    head.writeUInt32LE(text.length + pad.length, 12);
    head.writeUInt32LE(JSON_CHUNK, 16);
    const binHead = Buffer.alloc(8);
    binHead.writeUInt32LE(bin.length, 0);
    binHead.writeUInt32LE(BIN_CHUNK, 4);
    return Buffer.concat([head, text, pad, binHead, bin]);
}

/** The longest side of a matrix's axes: metres per unit. */
const scaleOf = (m) =>
    Math.max(
        Math.hypot(m[0], m[1], m[2]),
        Math.hypot(m[4], m[5], m[6]),
        Math.hypot(m[8], m[9], m[10])
    );

/** Metres per unit of a skinned mesh: its bones place it, not its node. */
function skinScale(skin) {
    const [joint] = skin.listJoints();
    const inverse = skin.getInverseBindMatrices();
    const size = joint ? scaleOf(joint.getWorldMatrix()) : 1;
    return inverse ? size * scaleOf(inverse.getElement(0, [])) : size;
}

/** One 4 by 4 matrix after another, columns first. */
const times = (a, b) =>
    Array.from({ length: 16 }, (_, i) => {
        const column = i - (i % 4);
        let sum = 0;
        for (let c = 0; c < 4; c++) sum += a[(i % 4) + c * 4] * b[column + c];
        return sum;
    });

/** An accessor's values as floats, whatever they are stored as. */
function floats(accessor) {
    const size = accessor.getElementSize();
    const out = new Float32Array(accessor.getCount() * size);
    const element = [];
    for (let i = 0; i < accessor.getCount(); i++) {
        accessor.getElement(i, element);
        out.set(element, i * size);
    }
    return out;
}

/**
 * The box round what a scene draws. A skinned mesh stands where its bones
 * put it, which can be a hundred times its own coordinates.
 */
function boundsOf(scene) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    const point = [0, 0, 0];
    const reach = (at) => {
        for (let c = 0; c < 3; c++) {
            min[c] = Math.min(min[c], at[c]);
            max[c] = Math.max(max[c], at[c]);
        }
    };
    /** Add `share` of what `m` makes of the vertex at `i`. */
    const move = (m, positions, i, share) => {
        const [x, y, z] = positions.subarray(i * 3, i * 3 + 3);
        for (let c = 0; c < 3; c++)
            point[c] +=
                share * (m[c] * x + m[c + 4] * y + m[c + 8] * z + m[c + 12]);
    };
    scene.traverse((node) => {
        const skin = node.getSkin();
        const world = node.getWorldMatrix();
        const inverse = skin?.getInverseBindMatrices();
        const bones = skin
            ?.listJoints()
            .map((joint, i) =>
                inverse
                    ? times(joint.getWorldMatrix(), inverse.getElement(i, []))
                    : joint.getWorldMatrix()
            );
        for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
            const accessor = primitive.getAttribute("POSITION");
            if (!accessor) continue;
            const positions = floats(accessor);
            const joints = primitive.getAttribute("JOINTS_0");
            const weights = primitive.getAttribute("WEIGHTS_0");
            const skinned = bones && joints && weights;
            const which = skinned && floats(joints);
            const much = skinned && floats(weights);
            for (let i = 0; i < accessor.getCount(); i++) {
                point.fill(0);
                if (!skinned) move(world, positions, i, 1);
                else
                    for (let j = i * 4; j < i * 4 + 4; j++)
                        if (much[j])
                            move(bones[which[j]], positions, i, much[j]);
                reach(point);
            }
        }
    });
    return { min, max };
}

/** Fixed signs, -1 or 1: the same file always fits the same way. */
function signs(seed) {
    let state = seed + 1;
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state & 0x10000 ? 1 : -1;
    };
}

/** What a primitive's attributes add up to, side by side per vertex. */
function shown(primitive, extent) {
    const count = primitive.getAttribute("POSITION").getCount();
    const columns = [];
    const add = (values, size, from, weight) => {
        for (let c = 0; c < size; c++)
            columns.push({ values, size: from, at: c, weight });
    };
    // Always the same columns, so primitives can stand side by side.
    for (const [semantic, wide] of [
        ["NORMAL", 3],
        ["COLOR_0", 4],
        ["TEXCOORD_0", 2],
    ]) {
        const accessor = primitive.getAttribute(semantic);
        const own = accessor?.getElementSize() ?? 0;
        if (accessor)
            add(floats(accessor), Math.min(own, wide), own, WEIGHTS[semantic]);
        for (let c = own; c < wide; c++) columns.push(null);
    }
    const joints = primitive.getAttribute("JOINTS_0");
    const weights = primitive.getAttribute("WEIGHTS_0");
    const pulled = new Float32Array(count * SKIN_MIX);
    if (joints && weights) {
        const which = floats(joints);
        const much = floats(weights);
        const sign = signs(1);
        const mix = Array.from({ length: 4096 }, sign);
        for (let i = 0; i < count; i++)
            for (let j = 0; j < 4; j++)
                for (let c = 0; c < SKIN_MIX; c++)
                    pulled[i * SKIN_MIX + c] +=
                        much[i * 4 + j] *
                        mix[(which[i * 4 + j] * SKIN_MIX + c) % mix.length];
    }
    add(pulled, SKIN_MIX, SKIN_MIX, 0.1);
    const moved = new Float32Array(count * MORPH_MIX);
    const sign = signs(2);
    for (const target of primitive.listTargets()) {
        const accessor = target.getAttribute("POSITION");
        if (!accessor) continue;
        const values = floats(accessor);
        const mix = Array.from({ length: 3 * MORPH_MIX }, sign);
        for (let i = 0; i < count; i++)
            for (let axis = 0; axis < 3; axis++) {
                const value = values[i * 3 + axis] / extent;
                if (value)
                    for (let c = 0; c < MORPH_MIX; c++)
                        moved[i * MORPH_MIX + c] +=
                            value * mix[axis * MORPH_MIX + c];
            }
    }
    add(moved, MORPH_MIX, MORPH_MIX, 0.5);
    return columns;
}

/** For each vertex, the first one that is the same in every way. */
function welded(attributes, count) {
    const rows = attributes.map((accessor) => {
        const array = accessor.getArray();
        return {
            bytes: view(array),
            size: accessor.getElementSize() * array.BYTES_PER_ELEMENT,
        };
    });
    const first = new Map();
    const same = new Uint32Array(count);
    for (let i = 0; i < count; i++) {
        let key = "";
        for (const { bytes, size } of rows)
            key += bytes.latin1Slice(i * size, i * size + size);
        const known = first.get(key);
        same[i] = known ?? i;
        if (known === undefined) first.set(key, i);
    }
    return same;
}

/** Every array of one value per vertex a primitive has. */
const perVertex = (primitive) => [
    ...primitive.listAttributes(),
    ...primitive.listTargets().flatMap((target) => target.listAttributes()),
];

/**
 * The triangles of a file in groups that are simplified as one mesh:
 * everything that is placed once, by the same bones or the same matrix. A
 * mesh placed several times is a group of its own.
 */
function groupsOf(root, core) {
    const places = new Map();
    for (const node of root.listNodes()) {
        const mesh = node.getMesh();
        if (!mesh) continue;
        const skin = node.getSkin();
        const matrix = node.getWorldMatrix();
        const copies =
            node
                .getExtension("EXT_mesh_gpu_instancing")
                ?.listAttributes()[0]
                ?.getCount() ?? 1;
        const known = places.get(mesh) ?? { nodes: 0, copies: 0, scale: 0 };
        known.nodes++;
        known.copies += copies;
        known.scale = Math.max(
            known.scale,
            skin ? skinScale(skin) : scaleOf(matrix)
        );
        known.key = skin
            ? `bones ${known.scale.toFixed(6)}`
            : matrix.map((one) => one.toFixed(6)).join();
        places.set(mesh, known);
    }
    const groups = new Map();
    for (const [mesh, { nodes, copies, scale, key }] of places) {
        const name = nodes > 1 || copies > 1 ? mesh : key;
        const group = groups.get(name) ?? { copies, scale, primitives: [] };
        for (const primitive of mesh.listPrimitives())
            if (
                primitive.getMode() === core.Primitive.Mode.TRIANGLES &&
                primitive.getAttribute("POSITION")?.getCount()
            )
                group.primitives.push(primitive);
        if (group.primitives.length) groups.set(name, group);
    }
    return [...groups.values()];
}

/** A group as one mesh, ready to be simplified to any error. */
function simplifiable({ primitives, copies, scale }, simplifier) {
    const starts = [];
    let vertices = 0;
    let corners = 0;
    for (const primitive of primitives) {
        starts.push(vertices);
        const count = primitive.getAttribute("POSITION").getCount();
        vertices += count;
        corners += primitive.getIndices()?.getCount() ?? count;
    }
    const positions = new Float32Array(vertices * 3);
    primitives.forEach((primitive, i) =>
        positions.set(floats(primitive.getAttribute("POSITION")), starts[i] * 3)
    );
    const extent = simplifier.getScale(positions, 3) || 1;
    const all = primitives.map((primitive) => shown(primitive, extent));
    // A column nobody uses is left out.
    const used = all[0]
        .map((_, c) => c)
        .filter((c) => all.some((columns) => columns[c]));
    const values = new Float32Array(vertices * used.length);
    const weights = used.map(
        (c) => all.find((columns) => columns[c])[c].weight
    );
    const indices = new Uint32Array(corners);
    let corner = 0;
    primitives.forEach((primitive, p) => {
        const start = starts[p];
        const count = primitive.getAttribute("POSITION").getCount();
        used.forEach((c, to) => {
            const column = all[p][c];
            if (!column) return;
            for (let i = 0; i < count; i++)
                values[(start + i) * used.length + to] =
                    column.values[i * column.size + column.at];
        });
        const same = welded(perVertex(primitive), count);
        const own = primitive.getIndices()?.getArray();
        for (let i = 0; i < (own?.length ?? count); i++)
            indices[corner++] = start + same[own ? own[i] : i];
    });
    // Where the picture on it or its material changes, two vertices share a
    // place. Those lines may be simplified along, never across. Only the
    // vertices a primitive draws count: many files give every primitive the
    // vertices of all of them.
    const drawn = new Uint8Array(vertices);
    for (const index of indices) drawn[index] = 1;
    const place = simplifier.generatePositionRemap(positions, 3);
    const uv = used.filter((c) => c === UV_COLUMN || c === UV_COLUMN + 1);
    const primitiveOf = new Uint32Array(vertices);
    starts.forEach((start, p) => primitiveOf.fill(p, start));
    const lines = new Uint8Array(vertices);
    const twins = new Map();
    for (let i = 0; i < vertices; i++) {
        if (!drawn[i]) continue;
        if (!twins.has(place[i])) twins.set(place[i], i);
        const twin = twins.get(place[i]);
        const differs =
            primitiveOf[i] !== primitiveOf[twin] ||
            uv.some((c) => {
                const to = used.indexOf(c);
                const gap =
                    values[i * used.length + to] -
                    values[twin * used.length + to];
                return Math.abs(gap) > 1e-4;
            });
        if (differs) lines[i] = lines[twin] = PROTECT;
    }
    const metres = extent * scale;
    const at = (error) => {
        const [kept, made] = simplifier.simplifyWithAttributes(
            indices,
            positions,
            3,
            values,
            used.length,
            weights,
            lines,
            0,
            Math.min(1, error / metres),
            ["Permissive"]
        );
        return { indices: kept, error: made * metres };
    };
    return { primitives, starts, copies, metres, at };
}

/** All groups at one error. */
function simplify(parts, error) {
    const results = parts.map((part) => part.at(error));
    const triangles = results.reduce(
        (sum, one, i) => sum + (one.indices.length / 3) * parts[i].copies,
        0
    );
    return { results, triangles };
}

/** The gentlest that draws at most `budget` triangles, or the nearest. */
function toBudget(parts, budget) {
    const largest = Math.max(...parts.map((part) => part.metres));
    let best = simplify(parts, largest);
    if (best.triangles > budget) return best;
    // Halved as powers: useful errors span micrometres to metres.
    let low = largest * 1e-6;
    let high = largest;
    for (let step = 0; step < STEPS; step++) {
        const middle = Math.sqrt(low * high);
        const tried = simplify(parts, middle);
        if (tried.triangles <= budget) {
            best = tried;
            high = middle;
        } else low = middle;
    }
    return best;
}

const COMPONENT = new Map([
    [Int8Array, 5120],
    [Uint8Array, 5121],
    [Int16Array, 5122],
    [Uint16Array, 5123],
    [Uint32Array, 5125],
    [Float32Array, 5126],
]);

/** The file's JSON and bytes, with mesh data replaced and nothing else. */
function patch({ json, bin }, root) {
    const accessors = root.listAccessors();
    const slotOf = new Map(accessors.map((one, i) => [one, i]));
    // Slots something other than a mesh reads stay what they are.
    const busy = new Set();
    for (const animation of json.animations ?? [])
        for (const { input, output } of animation.samplers)
            busy.add(input).add(output);
    for (const skin of json.skins ?? []) busy.add(skin.inverseBindMatrices);
    for (const node of json.nodes ?? [])
        for (const slot of Object.values(
            node.extensions?.EXT_mesh_gpu_instancing?.attributes ?? {}
        ))
            busy.add(slot);
    const fresh = [];
    /** Put `array` where `old` was, or in a slot of its own. */
    const place = (old, array, type, size, more = {}) => {
        const component = array.BYTES_PER_ELEMENT;
        const count = array.length / size;
        // Vertex data starts every element on 4 bytes.
        const row = more.vertex
            ? Math.ceil((size * component) / 4) * 4
            : size * component;
        const bytes = Buffer.alloc(row * count);
        const from = view(array);
        for (let i = 0; i < count; i++)
            from.copy(
                bytes,
                i * row,
                i * size * component,
                (i + 1) * size * component
            );
        const accessor = {
            bufferView: -1,
            componentType: COMPONENT.get(array.constructor),
            count,
            type,
        };
        if (more.normalized) accessor.normalized = true;
        if (more.bounds) {
            const min = Array(size).fill(Infinity);
            const max = Array(size).fill(-Infinity);
            for (let i = 0; i < array.length; i++) {
                min[i % size] = Math.min(min[i % size], array[i]);
                max[i % size] = Math.max(max[i % size], array[i]);
            }
            Object.assign(accessor, { min, max });
        }
        const slot =
            old === undefined || busy.has(old) ? json.accessors.length : old;
        busy.add(slot);
        json.accessors[slot] = accessor;
        fresh.push({
            accessor,
            bytes,
            view: {
                target: more.vertex ? 34962 : 34963,
                ...(more.vertex ? { byteStride: row } : {}),
            },
        });
        return slot;
    };
    return {
        slotOf,
        place,
        /** Lay the bytes out again: what is still read, then what is new. */
        finish() {
            const views = json.bufferViews ?? [];
            const read = new Set();
            const walk = (value, visit) => {
                if (!value || typeof value !== "object") return;
                if (Number.isInteger(value.bufferView)) visit(value);
                for (const one of Object.values(value)) walk(one, visit);
            };
            walk(
                json,
                (one) => one.bufferView >= 0 && read.add(one.bufferView)
            );
            const chunks = [];
            let length = 0;
            const append = (bytes) => {
                const at = length;
                const pad = Buffer.alloc((4 - (bytes.length % 4)) % 4);
                chunks.push(bytes, pad);
                length += bytes.length + pad.length;
                return at;
            };
            const moved = new Map();
            const kept = [];
            views.forEach((one, i) => {
                if (!read.has(i)) return;
                moved.set(i, kept.length);
                kept.push(one);
                // Compressed data lies in its own place, and the view
                // itself in a buffer that is never filled.
                const packed = one.extensions?.EXT_meshopt_compression;
                for (const place of packed ? [packed] : [one]) {
                    const at = place.byteOffset ?? 0;
                    place.byteOffset = append(
                        bin.subarray(at, at + place.byteLength)
                    );
                }
            });
            walk(json, (one) => {
                if (one.bufferView >= 0)
                    one.bufferView = moved.get(one.bufferView);
            });
            for (const { accessor, bytes, view: extra } of fresh) {
                accessor.bufferView = kept.length;
                kept.push({
                    buffer: 0,
                    byteOffset: append(bytes),
                    byteLength: bytes.length,
                    ...extra,
                });
            }
            json.bufferViews = kept;
            json.buffers[0].byteLength = length;
            return Buffer.concat(chunks);
        },
    };
}

/** Write one group's kept triangles back into its primitives. */
function putBack(part, result, jsonOf, file) {
    const ends = [...part.starts.slice(1), Infinity];
    part.primitives.forEach((primitive, p) => {
        const start = part.starts[p];
        const own = result.indices.filter(
            (index) => index >= start && index < ends[p]
        );
        const target = jsonOf.get(primitive);
        const order = [];
        const now = new Map();
        const indices = new Uint32Array(own.length);
        own.forEach((index, i) => {
            const from = index - start;
            if (!now.has(from)) {
                now.set(from, order.length);
                order.push(from);
            }
            indices[i] = now.get(from);
        });
        // Its triangles were all too small to see. A primitive can't be
        // empty, and taking it out would move what counts primitives.
        if (!order.length) {
            order.push(0);
        }
        const gather = (slots, listed) => {
            for (const semantic of Object.keys(slots)) {
                const accessor = listed(semantic);
                const array = accessor.getArray();
                const size = accessor.getElementSize();
                const out = new array.constructor(order.length * size);
                order.forEach((from, to) => {
                    for (let c = 0; c < size; c++)
                        out[to * size + c] = array[from * size + c];
                });
                slots[semantic] = file.place(
                    slots[semantic],
                    out,
                    accessor.getType(),
                    size,
                    {
                        vertex: true,
                        normalized: accessor.getNormalized(),
                        bounds: semantic === "POSITION",
                    }
                );
            }
        };
        gather(target.attributes, (name) => primitive.getAttribute(name));
        primitive
            .listTargets()
            .forEach((one, i) =>
                gather(target.targets[i], (name) => one.getAttribute(name))
            );
        const Small = order.length < 65535 ? Uint16Array : Uint32Array;
        target.indices = file.place(
            target.indices,
            Small.from(own.length ? indices : [0, 0, 0]),
            "SCALAR",
            1
        );
    });
}

/** The scene under one node that sets its size and where it stands. */
function placeScene(json, scene, was, { height, stand }) {
    let factor = 1;
    if (height !== undefined) {
        const tall = was.max[1] - was.min[1];
        if (!(tall > 0) || !Number.isFinite(tall))
            throw new FitProblem("it has no height to change");
        factor = height / tall;
    }
    const middle = (axis) => -((was.min[axis] + was.max[axis]) / 2) * factor;
    json.nodes.push({
        name: "fit",
        scale: [factor, factor, factor],
        translation: stand
            ? [middle(0), -was.min[1] * factor, middle(2)]
            : [0, 0, 0],
        children: scene.nodes ?? [],
    });
    scene.nodes = [json.nodes.length - 1];
    return factor;
}

/**
 * Fit one model.
 *
 * @param {Uint8Array} bytes a .glb or .vrm
 * @param {{ triangles?: number, seenFrom?: number, height?: number,
 *   stand?: boolean }} wanted `triangles`: the most the whole file may
 *   draw. `seenFrom`: as few as look the same from this many metres.
 *   `height`: how tall it is, in metres. `stand`: its origin under its
 *   middle, on the ground.
 */
export async function fitModel(
    bytes,
    { triangles, seenFrom, height, stand } = {}
) {
    const { json, bin } = readGlb(bytes);
    const uses = (name) => json.extensionsUsed?.includes(name);
    if (uses("KHR_draco_mesh_compression"))
        throw new FitProblem(
            "it is Draco-compressed: export it again without Draco"
        );
    if (json.buffers?.some((one) => one.uri))
        throw new FitProblem("it keeps its data in other files");
    const placed = height !== undefined || stand;
    if (placed && (uses("VRM") || uses("VRMC_vrm")))
        throw new FitProblem(
            "it is an avatar: its size is in its bones, so --height and --stand would bend how it moves. Leave them out"
        );
    const { core, extensions, meshopt } = await tools();
    const document = await new core.NodeIO()
        .setLogger(new core.Logger(core.Logger.Verbosity.SILENT))
        .registerExtensions(extensions.ALL_EXTENSIONS)
        .registerDependencies({ "meshopt.decoder": meshopt.MeshoptDecoder })
        .readBinary(bytes)
        .catch((error) => {
            throw new FitProblem(`it can't be read: ${error.message}`);
        });
    const root = document.getRoot();
    const scene = json.scenes?.[json.scene ?? 0];
    if (!scene) throw new FitProblem("it has no scene");
    const was = boundsOf(root.getDefaultScene() ?? root.listScenes()[0]);
    const factor = placed ? placeScene(json, scene, was, { height, stand }) : 1;

    const groups = groupsOf(root, core);
    const drawn = (primitive) =>
        (primitive.getIndices()?.getCount() ??
            primitive.getAttribute("POSITION").getCount()) / 3;
    const before = groups.reduce(
        (sum, { primitives, copies }) =>
            sum + copies * primitives.reduce((all, one) => all + drawn(one), 0),
        0
    );
    let after = before;
    let error = 0;
    const file = patch({ json, bin }, root);
    if (seenFrom !== undefined || (triangles ?? Infinity) < before) {
        const parts = groups.map((group) =>
            simplifiable(
                { ...group, scale: group.scale * factor },
                meshopt.MeshoptSimplifier
            )
        );
        let fitted =
            seenFrom === undefined
                ? null
                : simplify(parts, seenFrom * UNSEEN_AT_A_METRE);
        if (!fitted || fitted.triangles > (triangles ?? Infinity))
            fitted = toBudget(parts, triangles);
        const jsonOf = new Map();
        root.listMeshes().forEach((mesh, m) =>
            mesh
                .listPrimitives()
                .forEach((one, p) =>
                    jsonOf.set(one, json.meshes[m].primitives[p])
                )
        );
        parts.forEach((part, i) =>
            putBack(part, fitted.results[i], jsonOf, file)
        );
        after = fitted.triangles;
        error = Math.max(...fitted.results.map((one) => one.error));
    }
    return {
        bytes: writeGlb(json, file.finish()),
        before,
        after,
        error,
        size: was.max.map((value, axis) => (value - was.min[axis]) * factor),
    };
}

const whole = (value) => Math.round(value).toLocaleString("en-US");
const metres = (value) =>
    value >= 1 ? `${value.toFixed(2)} m` : `${(value * 100).toFixed(1)} cm`;

/** What was done, a line for each thing. */
export function fitLines(result, { from, to, wanted }) {
    const lines = [
        `fit: ${from} -> ${to}`,
        `  triangles  ${whole(result.before)} -> ${whole(result.after)}${
            result.error
                ? `; the look changed by about ${metres(result.error)} at most`
                : ""
        }`,
        `  size       ${result.size
            .map(metres)
            .join(" x ")} (wide, tall, deep)`,
    ];
    if (wanted.triangles !== undefined && result.after > wanted.triangles)
        lines.push(
            `  warning    ${whole(
                wanted.triangles
            )} could not be reached: it is many separate pieces. Join them where it was made`
        );
    lines.push(`Look at it: npx oncyber look ${to}`);
    return lines;
}

const MODEL = /\.(glb|vrm)$/i;

/** Read, fit and write a file. The original is never written over. */
export async function fitFile(input, output, wanted) {
    if (!MODEL.test(input) || !MODEL.test(output))
        throw new FitProblem(
            `${basename(input)}: export it as .glb, and write to a .glb`
        );
    if (input === output)
        throw new FitProblem(
            "the result would replace the original. Keep that outside public/, and write the one the game carries with --out"
        );
    let bytes;
    try {
        bytes = readFileSync(input);
    } catch (error) {
        throw new FitProblem(`${input} could not be read (${error.code})`);
    }
    const result = await fitModel(bytes, wanted);
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, result.bytes);
    return result;
}
