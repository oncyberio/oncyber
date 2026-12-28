// One dependency-free rule for both the CLI's listing check and publishing.
// A cast is public, bounded data, never executable code or a model endpoint.
const slug = /^[a-z][a-z0-9-]{0,23}$/;
const keys = new Set([
    "id",
    "name",
    "avatar",
    "role",
    "personality",
    "knowledge",
    "voice",
    "lines",
]);
function plain(value, max) {
    return (
        typeof value === "string" &&
        value.length <= max &&
        value.trim().length > 0 &&
        // eslint-disable-next-line no-control-regex
        !/[<>\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]|https?:\/\//i.test(
            value
        )
    );
}

function npcProblem(value) {
    if (value === undefined) return null;
    if (!Array.isArray(value) || value.length > 8)
        return "npcs must be an array of at most eight characters.";
    const ids = new Set();
    for (const [index, npc] of value.entries()) {
        const at = "npcs[" + index + "]";
        if (
            !npc ||
            typeof npc !== "object" ||
            Array.isArray(npc) ||
            Object.keys(npc).some((key) => !keys.has(key))
        )
            return at + " must contain only supported character fields.";
        if (typeof npc.id !== "string" || !slug.test(npc.id) || ids.has(npc.id))
            return (
                at +
                ".id must be a unique lowercase slug of 1–24 characters starting with a letter."
            );
        ids.add(npc.id);
        for (const [key, size] of Object.entries({
            name: 32,
            role: 60,
            personality: 320,
            knowledge: 1000,
        })) {
            if (key === "role" && npc.role === undefined) continue;
            if (!plain(npc[key], size))
                return (
                    at +
                    "." +
                    key +
                    " must be plain text of 1–" +
                    size +
                    " characters without links."
                );
        }
        if (
            npc.avatar !== undefined &&
            (typeof npc.avatar !== "string" || !slug.test(npc.avatar))
        )
            return at + ".avatar must be a short avatar key.";
        if (npc.voice !== undefined && typeof npc.voice !== "boolean")
            return at + ".voice must be true or false.";
        if (
            npc.lines !== undefined &&
            (!Array.isArray(npc.lines) ||
                npc.lines.length > 5 ||
                npc.lines.some((line) => !plain(line, 180)))
        )
            return (
                at +
                ".lines must contain at most five short lines of plain text (180 characters each)."
            );
    }
    if (JSON.stringify(value).length > 6000)
        return "Keep the whole npcs declaration within 6000 JSON characters.";
    return null;
}

module.exports = { npcProblem };
