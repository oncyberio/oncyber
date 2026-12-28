/**
 * The looks on screen, as one small texture.
 *
 * Every distinct look in a crowd gets one row: its sixteen dyes and its
 * choices (see `packRegularLook`). An instance carries only the number of
 * its row, so a thousand Summers cost one row, and a visitor who changes
 * clothes costs a new row, not a new avatar.
 */
import * as THREE from "three/webgpu";
import { texture } from "three/tsl";
import { packRegularLook, REGULAR_LOOK_TEXELS, type RegularsKit } from "./kit";
import { regularLookKey, type RegularLook } from "./recipes";

interface Row {
    index: number;
    uses: number;
}

export class RegularLooks {
    private rows = new Map<string, Row>();
    private free: number[] = [];
    private next = 0;
    private data: Uint8Array;
    private map: THREE.DataTexture;
    /** Bind this in shaders: it follows the texture when the table grows. */
    readonly node: ReturnType<typeof texture>;

    constructor(private kit: Pick<RegularsKit, "figures">, capacity = 32) {
        this.data = new Uint8Array(capacity * REGULAR_LOOK_TEXELS * 4);
        this.map = this.createTexture(capacity);
        this.node = texture(this.map);
    }

    private createTexture(capacity: number) {
        const map = new THREE.DataTexture(
            this.data,
            REGULAR_LOOK_TEXELS,
            capacity,
            THREE.RGBAFormat,
            THREE.UnsignedByteType
        );
        // Numbers, not colours: read whole, never filtered or converted.
        map.colorSpace = THREE.NoColorSpace;
        map.minFilter = map.magFilter = THREE.NearestFilter;
        map.generateMipmaps = false;
        map.needsUpdate = true;
        return map;
    }

    get capacity() {
        return this.data.length / (REGULAR_LOOK_TEXELS * 4);
    }

    /** How many distinct looks are in use. */
    get size() {
        return this.rows.size;
    }

    /**
     * The row of a look, for as long as the caller keeps it. Returns -1
     * for a look the kit cannot draw.
     */
    acquire(look: RegularLook): number {
        const key = regularLookKey(look);
        const existing = this.rows.get(key);
        if (existing) {
            existing.uses++;
            return existing.index;
        }
        const packed = packRegularLook(look, this.kit);
        if (!packed) return -1;
        const index = this.free.length ? this.free.pop() : this.next++;
        if (index >= this.capacity) this.grow(index + 1);
        this.data.set(packed, index * REGULAR_LOOK_TEXELS * 4);
        this.map.needsUpdate = true;
        this.rows.set(key, { index, uses: 1 });
        return index;
    }

    release(look: RegularLook) {
        const key = regularLookKey(look);
        const row = this.rows.get(key);
        if (!row || --row.uses) return;
        this.rows.delete(key);
        this.free.push(row.index);
    }

    private grow(rows: number) {
        const capacity = THREE.MathUtils.ceilPowerOfTwo(rows);
        const data = new Uint8Array(capacity * REGULAR_LOOK_TEXELS * 4);
        data.set(this.data);
        this.data = data;
        // A texture's size is fixed once uploaded: replace it, keep the node.
        const old = this.map;
        this.map = this.createTexture(capacity);
        this.node.value = this.map;
        old.dispose();
    }

    dispose() {
        this.map.dispose();
        this.rows.clear();
    }
}
