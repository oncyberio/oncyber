// v1 frames use small integer and array tags for sports input and snapshot
// arrays. Preserve the JSON semantics and size limit of the fallback path.
// Never allocate from an untrusted length or expand compressed input unboundedly.
/** `sure`: a state that nothing follows, so it must not be lost. */
export type Packet = { data: unknown[]; to?: string; sure?: boolean };
const LIMIT = 1200;
const ARRAY = 240,
    TEXT = 241,
    INT = 242,
    FLOAT = 243,
    OBJECT = 244;
const MAX_FRAME = 4096;
const MAX_NODES = 601;
const MAX_DEPTH = 16;

/** `[seq, kind, value]`, and for a state what it follows (the runtime's). */
export function validPacket(
    data: unknown
): data is [number, 0 | 1, unknown, unknown?] {
    return (
        Array.isArray(data) &&
        (data.length === 3 ||
            (data.length === 4 &&
                data[1] === 0 &&
                (data[3] === 0 || Array.isArray(data[3])))) &&
        Number.isSafeInteger(data[0]) &&
        data[0] > 0 &&
        (data[1] === 0 || data[1] === 1)
    );
}

// JSON counts decimal digits, signs, quotes and escapes in UTF-16 units.
// Most fields are signed, quantized coordinates or small button masks.
function numberLength(value: number) {
    if ((value | 0) !== value) return String(value).length;
    const n = Math.abs(value);
    return (
        (value < 0 ? 1 : 0) +
        (n < 10
            ? 1
            : n < 100
            ? 2
            : n < 1000
            ? 3
            : n < 10000
            ? 4
            : n < 100000
            ? 5
            : String(n).length)
    );
}
const surrogate = /[\uD800-\uDFFF]/;
const escapes = /["\\\u0000-\u001f]/;
function textLength(value: string) {
    return escapes.test(value)
        ? JSON.stringify(value).length
        : value.length + 2;
}
let utf8: TextEncoder;
let decoder: TextDecoder;

class Writer {
    bytes = new Uint8Array(MAX_FRAME);
    view = new DataView(this.bytes.buffer);
    pos = 0;
    units = 0;
    busy = false;

    text(tag: number, value: string) {
        const start = this.pos + 3;
        const end = start + value.length;
        if (this.units > LIMIT || end > MAX_FRAME) throw RangeError();
        this.bytes[this.pos] = tag;
        for (let i = start; i < end; i++) {
            const c = value.charCodeAt(i - start);
            if (c > 127) {
                const encoded = (utf8 ??= new TextEncoder()).encode(value);
                this.view.setUint16(this.pos + 1, encoded.length);
                this.bytes.set(encoded, start);
                this.pos = start + encoded.length;
                return;
            }
            this.bytes[i] = c;
        }
        this.view.setUint16(this.pos + 1, value.length);
        this.pos = end;
    }

    write(value: unknown, depth: number, index: number) {
        if (depth > MAX_DEPTH || this.pos >= MAX_FRAME || this.units > LIMIT)
            throw RangeError();
        if (typeof value === "number" && Number.isFinite(value)) {
            this.units += numberLength(value);
            if ((value | 0) === value) {
                if (value >= -100 && value <= 139) {
                    this.bytes[this.pos++] = value + 100;
                } else {
                    this.bytes[this.pos++] = INT;
                    this.view.setInt32(this.pos, value);
                    this.pos += 4;
                }
            } else {
                this.bytes[this.pos++] = FLOAT;
                this.view.setFloat64(this.pos, value);
                this.pos += 8;
            }
        } else if (Array.isArray(value) && !("toJSON" in value)) {
            const count = value.length;
            this.units += count ? count + 1 : 2;
            this.bytes[this.pos++] = ARRAY;
            this.view.setUint16(this.pos, count);
            this.pos += 2;
            for (let i = 0; i < count; i++) this.write(value[i], depth + 1, i);
        } else if (typeof value === "string") {
            if (value.length > LIMIT) throw RangeError();
            if (surrogate.test(value)) {
                const text = JSON.stringify(value);
                this.units += text.length;
                this.text(OBJECT, text);
            } else {
                this.units += textLength(value);
                this.text(TEXT, value);
            }
        } else if (value === null || typeof value === "boolean") {
            const text = String(value);
            this.units += text.length;
            this.text(OBJECT, text);
        } else {
            // Match the index that JSON.stringify passes to toJSON(). Missing
            // properties, non-finite numbers and holes are null in arrays.
            const key = depth ? String(index) : "";
            const json = JSON.stringify({ [key]: value });
            if (json.length > LIMIT + key.length + 5) throw RangeError();
            const normalized = JSON.parse(json)[key] ?? null;
            if (
                Array.isArray(normalized) ||
                typeof normalized === "number" ||
                typeof normalized === "string"
            ) {
                this.write(normalized, depth, index);
            } else {
                const text = JSON.stringify(normalized);
                this.units += text.length;
                this.text(OBJECT, text);
            }
        }
    }
}

// Keep one 4 KiB workspace per realm. A getter or toJSON hook can
// re-enter encodePacket, so a nested call needs its own workspace.
// Only an exact, independently owned copy leaves this module.
const scratch = new Writer();

export function encodePacket(data: unknown[]): ArrayBuffer | null {
    const writer = scratch.busy ? new Writer() : scratch;
    writer.busy = true;
    try {
        if (!validPacket(data)) return null;
        writer.units = writer.pos = 0;
        writer.write(data, 0, 0);
        return writer.units <= LIMIT
            ? writer.bytes.buffer.slice(0, writer.pos)
            : null;
    } catch {
        return null;
    } finally {
        writer.busy = false;
    }
}

export function decodePacket(buffer: unknown) {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength > MAX_FRAME)
        return null;
    let pos = 0,
        nodes = 1,
        units = 0;
    let view: DataView;
    function read(depth: number): any {
        if (depth > MAX_DEPTH || units > LIMIT) throw RangeError();
        const tag = view.getUint8(pos++);
        if (tag < ARRAY) {
            const value = tag - 100;
            units += numberLength(value);
            return value;
        }
        if (tag === INT) {
            const value = view.getInt32(pos);
            units += numberLength(value);
            pos += 4;
            return value;
        }
        if (tag === FLOAT) {
            const value = view.getFloat64(pos);
            if (!Number.isFinite(value)) throw RangeError();
            units += numberLength(value);
            pos += 8;
            return value;
        }
        const size = view.getUint16(pos);
        pos += 2;
        if (size > view.byteLength - pos) throw RangeError();
        if (tag === ARRAY) {
            units += size ? size + 1 : 2;
            // Reserve every child before allocating. Ancestors have already
            // charged their pending siblings against the same node budget.
            nodes += size;
            if (nodes > MAX_NODES || units + size > LIMIT) throw RangeError();
            const items = new Array(size);
            for (let i = 0; i < size; i++) items[i] = read(depth + 1);
            return items;
        }
        if (tag !== TEXT && tag !== OBJECT) throw RangeError();
        if (tag === TEXT && size === 1 && view.getUint8(pos) < 128) {
            const text = String.fromCharCode(view.getUint8(pos++));
            units += textLength(text);
            return text;
        }
        decoder ??= new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
        const text = decoder.decode(
            new Uint8Array(buffer as ArrayBuffer, pos, size)
        );
        pos += size;
        if (tag === TEXT) {
            units += textLength(text);
            return text;
        }
        const value = JSON.parse(text);
        if (JSON.stringify(value) !== text) throw RangeError();
        units += text.length;
        return value;
    }
    try {
        view = new DataView(buffer);
        const packet = read(0);
        return pos === view.byteLength && validPacket(packet) && units <= LIMIT
            ? packet
            : null;
    } catch {
        return null;
    }
}
