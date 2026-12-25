// v1 frames use small integer and array tags for sports input and snapshot
// arrays. Preserve the JSON semantics and size limit of the fallback path.
// Never allocate from an untrusted length or expand compressed input unboundedly.
export type Packet = { data: unknown[]; to?: string };
const LIMIT = 1200;
const ARRAY = 240,
    TEXT = 241,
    INT = 242,
    FLOAT = 243,
    OBJECT = 244;
const MAX_FRAME = 4096;

export function validPacket(data: unknown): data is [number, 0 | 1, unknown] {
    return (
        Array.isArray(data) &&
        data.length === 3 &&
        Number.isSafeInteger(data[0]) &&
        data[0] > 0 &&
        (data[1] === 0 || data[1] === 1)
    );
}

export function encodePacket(data: unknown[]): ArrayBuffer | null {
    if (!validPacket(data)) return null;
    try {
        const json = JSON.stringify(data);
        if (json.length > LIMIT) return null;
        const bytes = new Uint8Array(MAX_FRAME);
        const view = new DataView(bytes.buffer);
        let pos = 0;
        const write = (value: any, depth: number) => {
            if (depth > 16 || pos >= MAX_FRAME) throw RangeError();
            if (Array.isArray(value)) {
                bytes[pos++] = ARRAY;
                view.setUint16(pos, value.length);
                pos += 2;
                for (const item of value) write(item, depth + 1);
            } else if (
                Number.isInteger(value) &&
                value >= -100 &&
                value <= 139
            ) {
                bytes[pos++] = value + 100;
            } else if (typeof value === "number") {
                if ((value | 0) === value) {
                    bytes[pos++] = INT;
                    view.setInt32(pos, value);
                    pos += 4;
                } else {
                    bytes[pos++] = FLOAT;
                    view.setFloat64(pos, value);
                    pos += 8;
                }
            } else {
                const plain =
                    typeof value === "string" && !/[\uD800-\uDFFF]/.test(value);
                const encoded = new TextEncoder().encode(
                    plain ? value : JSON.stringify(value)
                );
                bytes[pos++] = plain ? TEXT : OBJECT;
                view.setUint16(pos, encoded.length);
                pos += 2;
                bytes.set(encoded, pos);
                pos += encoded.length;
            }
        };
        write(JSON.parse(json), 0);
        return bytes.buffer.slice(0, pos);
    } catch {
        return null;
    }
}

export function decodePacket(buffer: unknown) {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength > MAX_FRAME)
        return null;
    const view = new DataView(buffer);
    let pos = 0,
        nodes = 0;
    function read(depth: number): any {
        if (depth > 16 || ++nodes > 601) throw RangeError();
        const tag = view.getUint8(pos++);
        if (tag < ARRAY) return tag - 100;
        if (tag === INT) {
            pos += 4;
            return view.getInt32(pos - 4);
        }
        if (tag === FLOAT) {
            pos += 8;
            const value = view.getFloat64(pos - 8);
            if (!Number.isFinite(value)) throw RangeError();
            return value;
        }
        const size = view.getUint16(pos);
        pos += 2;
        if (tag === ARRAY) {
            const items = [];
            for (let i = 0; i < size; i++) items.push(read(depth + 1));
            return items;
        }
        if (tag !== TEXT && tag !== OBJECT) throw RangeError();
        const text = new TextDecoder("utf-8", {
            fatal: true,
            ignoreBOM: true,
        }).decode(new Uint8Array(buffer as ArrayBuffer, pos, size));
        pos += size;
        if (tag === TEXT) return text;
        const value = JSON.parse(text);
        if (JSON.stringify(value) !== text) throw RangeError();
        return value;
    }
    try {
        const packet = read(0);
        return pos === view.byteLength &&
            validPacket(packet) &&
            JSON.stringify(packet).length <= LIMIT
            ? packet
            : null;
    } catch {
        return null;
    }
}
