/** tokens-ok-file: paint for the procedural 3D models. This module is also
 * shipped in the standalone SDK project. No app imports or browser globals. */
export const kinds = [
    "wheel",
    "carousel",
    "booth",
    "tree",
    "lamp",
    "fountain",
    "arch",
    "cottage",
    "garden",
    "pond",
] as const;
export type Kind = (typeof kinds)[number];
export type Item = {
    id: string;
    kind: Kind;
    x: number;
    z: number;
    turn: number;
    color: string;
};
export const themes = ["empty", "carnival", "village", "garden"] as const;
export type Plan = {
    title: string;
    theme: (typeof themes)[number];
    time: "day" | "sunset" | "night";
    seed: number;
    items: Item[];
};
export const times = ["day", "sunset", "night"] as const;
export const radius: Record<Kind, number> = {
    wheel: 6,
    carousel: 4.5,
    booth: 2.4,
    tree: 1.4,
    lamp: 0.5,
    fountain: 3,
    arch: 4,
    cottage: 3.5,
    garden: 2,
    pond: 4,
};
const weights: Record<Kind, number> = {
    wheel: 14,
    carousel: 14,
    booth: 4,
    tree: 1,
    lamp: 1,
    fountain: 6,
    arch: 4,
    cottage: 5,
    garden: 2,
    pond: 4,
};
export const budget = 156;
export function cost(plan: Plan) {
    return plan.items.reduce((sum, item) => sum + weights[item.kind], 0);
}
export const paint = [
    "#d64b44",
    "#23a994",
    "#ef9c32",
    "#5771c8",
    "#df7192",
    "#9962b8",
];
export const spawn = { x: 0, z: 23 };
const distance = (a: { x: number; z: number }, b: { x: number; z: number }) =>
    Math.hypot(a.x - b.x, a.z - b.z);
const isColor = (s: unknown): s is string =>
    typeof s === "string" && /^#[a-fA-F0-9]{6}$/.test(s);
const finite = (x: unknown): x is number =>
    typeof x === "number" && Number.isFinite(x);
const within = (n: unknown, limit: number) => finite(n) && Math.abs(n) <= limit;
function check(condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function record(value: unknown): asserts value is Record<string, any> {
    check(
        value != null && typeof value === "object" && !Array.isArray(value),
        "Expected an object."
    );
}
function fields(value: Record<string, unknown>, keys: string[]) {
    check(
        Object.keys(value).every((key) => keys.includes(key)),
        "Unknown field. Use only the documented edit fields."
    );
}
function fits(item: Item, others: Item[], theme: Plan["theme"]): boolean {
    const r = radius[item.kind];
    if (
        Math.max(Math.abs(item.x), Math.abs(item.z)) + r > 31 ||
        distance(item, spawn) < r + 3 ||
        (theme === "empty" && Math.hypot(item.x, item.z) < r + 0.45)
    )
        return false;
    // Keep a straight two-metre approach from spawn. For a gate it is
    // the rotated posts, not the arch's centre, that can block the way.
    const nearEntrance = (x: number, z: number, padding: number) =>
        Math.hypot(
            Math.max(0, Math.abs(x) - 1),
            Math.max(0, 5 - z, z - spawn.z)
        ) < padding;
    if (item.kind === "arch") {
        const a = (item.turn * Math.PI) / 180;
        for (const sign of [-1, 1])
            if (
                nearEntrance(
                    item.x + sign * 3.1 * Math.cos(a),
                    item.z - sign * 3.1 * Math.sin(a),
                    1.32
                )
            )
                return false;
    } else if (nearEntrance(item.x, item.z, r + 0.45)) return false;
    return others.every(
        (other) => distance(item, other) >= r + radius[other.kind] + 0.6
    );
}

/** Avatar footprint is intentionally a little wider than the visible body. */
export function canWalk(plan: Plan, x: number, z: number): boolean {
    if (!within(x, 31.5) || !within(z, 31.5)) return false;
    for (const item of plan.items) {
        const dx = x - item.x,
            dz = z - item.z;
        const r = radius[item.kind] + 0.4;
        if (Math.abs(dx) > r || Math.abs(dz) > r) continue;
        if (item.kind === "arch") {
            const t = (item.turn * Math.PI) / 180;
            const side = Math.abs(dx * Math.cos(t) - dz * Math.sin(t));
            if (
                Math.abs(side - 3.1) < 0.85 &&
                Math.abs(dx * Math.sin(t) + dz * Math.cos(t)) < 1
            )
                return false;
        } else if (dx * dx + dz * dz < r * r) return false;
    }
    return true;
}

/** Reachability from spawn on a conservative one-metre walking grid. Keep
 * all destinations approachable, including after a batch of valid edits. */
function checkRoutes(plan: Plan) {
    const goals = new Set(
        plan.items.filter(
            (item) => !["lamp", "tree", "garden"].includes(item.kind)
        )
    );
    const seen = new Uint8Array(63 * 63);
    const queue = [(spawn.z + 31) * 63 + spawn.x + 31];
    seen[queue[0]] = 1;
    for (let head = 0; head < queue.length && goals.size; head++) {
        const n = queue[head],
            x = (n % 63) - 31,
            z = Math.floor(n / 63) - 31;
        for (const goal of goals) {
            const dx = x - goal.x,
                dz = z - goal.z;
            const edge = goal.kind === "arch" ? 0 : radius[goal.kind] + 0.45;
            if (dx * dx + dz * dz > (edge + 1.7) ** 2) continue;
            // Proximity alone would count an attraction behind a fence.
            // Walk the last stretch to its edge (or through the gate).
            const length = Math.hypot(dx, dz);
            let open = true;
            for (let d = edge; d < length; d += 0.12) {
                if (
                    !canWalk(
                        plan,
                        goal.x + (dx * d) / length,
                        goal.z + (dz * d) / length
                    )
                ) {
                    open = false;
                    break;
                }
            }
            if (open) goals.delete(goal);
        }
        for (const next of [n - 63, n + 63, n - 1, n + 1]) {
            if (next < 0 || next >= seen.length || seen[next]) continue;
            const nx = (next % 63) - 31,
                nz = Math.floor(next / 63) - 31;
            if (Math.abs(x - nx) > 1) continue;
            if (
                canWalk(plan, nx, nz) &&
                canWalk(plan, (x + nx) / 2, (z + nz) / 2)
            ) {
                seen[next] = 1;
                queue.push(next);
            }
        }
    }
    check(
        !goals.size,
        `Leave a walkable route to ${[...goals][0]?.id} from the entrance.`
    );
}
export function validatePlan(raw: unknown): Plan {
    record(raw);
    fields(raw, ["title", "theme", "time", "seed", "items"]);
    check(
        typeof raw.title === "string" &&
            raw.title.trim().length > 0 &&
            raw.title.length <= 48 &&
            !/[<>\u0000-\u001f\u007f]/.test(raw.title),
        "Give the world a plain title of 1 to 48 characters."
    );
    check(
        themes.includes(raw.theme) && times.includes(raw.time),
        "Choose a known theme and time of day."
    );
    check(
        Number.isInteger(raw.seed) && raw.seed >= 0 && raw.seed <= 2147483647,
        "Bad world seed."
    );
    check(
        Array.isArray(raw.items) && raw.items.length <= 80,
        "Keep the world under 81 objects."
    );
    const items: Item[] = [];
    for (const item of raw.items) {
        record(item);
        fields(item, ["id", "kind", "x", "z", "turn", "color"]);
        check(
            typeof item.id === "string" &&
                /^[a-z][a-z0-9-]{0,35}$/.test(item.id) &&
                !items.some((i) => i.id === item.id),
            "Each object needs a unique short id."
        );
        check(
            kinds.includes(item.kind) &&
                isColor(item.color) &&
                within(item.turn, 360) &&
                within(item.x, 31) &&
                within(item.z, 31),
            `Invalid values on ${item.id}.`
        );
        const copy = { ...item } as Item;
        check(
            fits(copy, items, raw.theme),
            `Move ${item.id} clear of other objects, the entrance and the edge.`
        );
        items.push(copy);
    }
    const plan = {
        title: raw.title.trim(),
        theme: raw.theme,
        time: raw.time,
        seed: raw.seed,
        items,
    };
    check(
        cost(plan) <= budget,
        "Scene budget reached. Remove a large object or add fewer details."
    );
    checkRoutes(plan);
    return plan;
}

function add(
    plan: Plan,
    kind: Kind,
    x: number,
    z: number,
    turn = 0,
    color?: string,
    auto = false
) {
    let n = 1;
    while (plan.items.some((i) => i.id === kind + "-" + n)) n++;
    const item: Item = {
        id: kind + "-" + n,
        kind,
        x,
        z,
        turn,
        color: color ?? paint[(n - 1) % paint.length],
    };
    if (auto && !fits(item, plan.items, plan.theme)) {
        // Deterministically choose the closest free site around the requested point.
        let found = false;
        for (let d = 2; d <= 84 && !found; d += 2) {
            for (let i = 0; i < d * 3; i++) {
                const angle = (i * 2 * Math.PI) / (d * 3);
                item.x = Math.round(x + d * Math.cos(angle));
                item.z = Math.round(z + d * Math.sin(angle));
                if (fits(item, plan.items, plan.theme)) {
                    found = true;
                    break;
                }
            }
        }
        check(found, "No open site for this object. Remove something first.");
    }
    plan.items.push(item);
}
export function starter(theme: Plan["theme"] = "empty"): Plan {
    const plan: Plan = {
        title: {
            empty: "Empty Space",
            carnival: "Wonder Pier",
            village: "Honeybell Village",
            garden: "Willow Gardens",
        }[theme],
        theme,
        time: theme === "carnival" ? "sunset" : "day",
        seed: 42,
        items: [],
    };
    if (theme === "empty") return validatePlan(plan);
    if (theme === "carnival") {
        add(plan, "wheel", -9, -17);
        add(plan, "carousel", 9, -14, 0, paint[1]);
    } else if (theme === "garden") {
        add(plan, "pond", -9, -17);
        add(plan, "arch", 8, -15);
        add(plan, "cottage", 17, -16);
        for (const x of [-16, -8, 8, 16]) add(plan, "garden", x, -8);
    } else {
        for (const x of [-17, -8, 1, 10, 19]) add(plan, "cottage", x, -16);
    }
    add(plan, "fountain", 0, 0);
    add(plan, "arch", 0, 14, 0, paint[0]);
    for (const sign of [-1, 1]) {
        add(
            plan,
            theme === "garden" ? "garden" : "booth",
            7 * sign,
            0,
            -sign * 28
        );
        add(
            plan,
            theme === "carnival" ? "booth" : "cottage",
            12 * sign,
            15,
            -sign * 42
        );
        for (const z of [-9, 6, 19]) add(plan, "lamp", 4.1 * sign, z);
        for (const [x, z] of [
            [18, 16],
            [8, 21],
            [16, 6],
            [25, -4],
            [23, 12],
            [12, -26],
            [24, -26],
            [22, 21],
            [26, 3],
            [29, -21],
            [5, -26],
        ])
            add(plan, "tree", sign * x, z);
        add(plan, "garden", 11 * sign, 6);
        add(plan, "garden", 6.8 * sign, 10.5);
    }
    add(plan, theme === "village" ? "cottage" : "pond", 18, -1);
    add(plan, theme === "carnival" ? "booth" : "garden", -17, -1);
    return validatePlan(plan);
}
export const editGuide = `An edit list is a JSON array of 1-24 actions. Preserve unmentioned objects. Each action is one of:
{"op":"start","theme":"empty"|"carnival"|"village"|"garden","empty":false} resets the world. The empty theme starts on the Oncyber grid. The optional empty flag clears objects while keeping the chosen landscape. Only on explicit request to replace it, first action only.
{"op":"paint","kind":"booth","colors":["#34a9ad","#ef9c32"]} recolors every object of that kind with 1-6 alternating colors.
{"op":"arrange","kind":"lamp","pattern":"avenue"|"ring"|"row","count":8,"x":0,"z":0} places a group with automatic spacing and collision avoidance. An avenue lines the entrance with pairs. Other patterns center on optional x,z. Optional color. Count 2-12.
{"op":"set","time":"day"|"sunset"|"night","title":"optional, 1-48 plain characters"} either or both fields.
{"op":"add","kind":"${kinds.join(
    "|"
)}","x":8,"z":-5,"count":1,"turn":0,"color":"#ee8866"} Only kind required. Count 1-12. Nearby open sites selected automatically. Coordinates -30..30 metres. On the empty grid leave the visitor at (0,0) clear and add nearby, omitting coordinates unless specified. Other themes face -Z from (0,23) with primary walk x=0 and cross walks z=8 and -8. Keep entrance clear. turn in degrees +/-360, front faces +Z by default. Hex RGB colors.
{"op":"change","id":"existing-id","x":4,"z":-6,"turn":0,"color":"#ee8866"} any subset of x,z,turn,color. Exact placement must fit. {"op":"remove","id":"existing-id"}.
Budget ${budget} points, 80 objects; weights ${JSON.stringify(
    weights
)}. Radii in metres ${JSON.stringify(
    radius
)}. Separate by sum of radii + 0.6m. Never return code, URLs, commands or unsupported objects.`;
export function applyEdits(plan: Plan, raw: unknown): Plan {
    check(
        Array.isArray(raw) && raw.length >= 1 && raw.length <= 24,
        "Send 1 to 24 edits together."
    );
    let next: Plan = { ...plan, items: plan.items.map((i) => ({ ...i })) };
    for (const [index, edit] of raw.entries()) {
        record(edit);
        switch (edit.op) {
            case "start":
                fields(edit, ["op", "theme", "empty"]);
                check(
                    !index &&
                        themes.includes(edit.theme) &&
                        (!("empty" in edit) || typeof edit.empty === "boolean"),
                    "Start with a known theme before making edits."
                );
                next = starter(edit.theme);
                if (edit.empty) next.items = [];
                break;
            case "paint": {
                fields(edit, ["op", "kind", "colors"]);
                const { kind, colors } = edit;
                check(
                    kinds.includes(kind) &&
                        Array.isArray(colors) &&
                        colors.length > 0 &&
                        colors.length <= 6 &&
                        colors.every(isColor),
                    "Choose a known object and one to six paint colors."
                );
                const targets = next.items.filter((item) => item.kind === kind);
                check(
                    targets.length,
                    "There are no matching objects to paint."
                );
                targets.forEach((item, i) => {
                    item.color = colors[i % colors.length];
                });
                break;
            }
            case "arrange": {
                fields(edit, [
                    "op",
                    "kind",
                    "pattern",
                    "count",
                    "x",
                    "z",
                    "color",
                ]);
                const { kind, pattern, count, x = 0, z = 0, color } = edit;
                check(
                    kinds.includes(kind) &&
                        ["avenue", "ring", "row"].includes(pattern) &&
                        Number.isInteger(count) &&
                        count >= 2 &&
                        count <= 12 &&
                        next.items.length + count <= 80 &&
                        within(x, 30) &&
                        within(z, 30) &&
                        (color === undefined || isColor(color)),
                    "Choose an avenue, ring or row of 2 to 12 objects."
                );
                const spacing = 2 * radius[kind] + 1.6;
                const circle = Math.max(
                    5.5,
                    spacing / (2 * Math.sin(Math.PI / count))
                );
                for (let i = 0; i < count; i++) {
                    const angle = (i * 2 * Math.PI) / count;
                    const side = i % 2 ? 1 : -1;
                    const px =
                        pattern === "avenue"
                            ? side * (radius[kind] + 2.6)
                            : x +
                              (pattern === "ring"
                                  ? Math.sin(angle) * circle
                                  : (i - (count - 1) / 2) * spacing);
                    const pz =
                        pattern === "avenue"
                            ? 21 - Math.floor(i / 2) * Math.max(4, spacing)
                            : z +
                              (pattern === "ring"
                                  ? Math.cos(angle) * circle
                                  : 0);
                    check(
                        within(px, 30) && within(pz, 30),
                        "This group is too wide. Use fewer objects or move it towards the center."
                    );
                    add(
                        next,
                        kind,
                        Math.round(px),
                        Math.round(pz),
                        pattern === "avenue"
                            ? -90 * side
                            : pattern === "ring"
                            ? Math.round((360 * i) / count - 180)
                            : 0,
                        color,
                        true
                    );
                }
                break;
            }
            case "set":
                fields(edit, ["op", "title", "time"]);
                if ("time" in edit) next.time = edit.time;
                if ("title" in edit) next.title = edit.title;
                break;
            case "remove":
            case "change": {
                fields(
                    edit,
                    edit.op === "remove"
                        ? ["op", "id"]
                        : ["op", "id", "x", "z", "turn", "color"]
                );
                const item = next.items.find((i) => i.id === edit.id);
                check(item, "That object does not exist. Use a current id.");
                if (edit.op === "remove")
                    next.items = next.items.filter((i) => i !== item);
                else
                    for (const key of ["x", "z", "color", "turn"] as const)
                        if (key in edit)
                            Object.assign(item, { [key]: edit[key] });
                break;
            }
            case "add": {
                fields(edit, [
                    "op",
                    "kind",
                    "x",
                    "z",
                    "turn",
                    "count",
                    "color",
                ]);
                const count = "count" in edit ? edit.count : 1;
                check(
                    Number.isInteger(count) &&
                        count >= 1 &&
                        count <= 12 &&
                        next.items.length + count <= 80,
                    "Add 1 to 12 at a time, up to 80 total."
                );
                check(
                    kinds.includes(edit.kind) &&
                        (!("x" in edit) || within(edit.x, 30)) &&
                        (!("z" in edit) || within(edit.z, 30)) &&
                        (!("turn" in edit) || within(edit.turn, 360)) &&
                        (!("color" in edit) || isColor(edit.color)),
                    "Check object kind, coordinates, rotation and color."
                );
                for (let i = 0; i < count; i++) {
                    const n = next.items.length;
                    // On the blank grid the first edits belong beside the
                    // visitor at the origin. Fill the two sides in pairs.
                    const grid = next.theme === "empty";
                    const side = n % 2 ? 1 : -1;
                    const x = grid
                        ? Math.ceil(radius[edit.kind as Kind]) + 1
                        : 5 + (n % 12);
                    const z = grid
                        ? [0, -4, 4][Math.floor(n / 2) % 3]
                        : ((n * 13) % 34) - 16;
                    add(
                        next,
                        edit.kind,
                        edit.x ?? side * x,
                        edit.z ?? z,
                        edit.turn,
                        edit.color,
                        true
                    );
                }
                break;
            }
            default:
                throw new Error(
                    "Unknown edit. Use start, set, add, arrange, paint, remove or change."
                );
        }
    }
    const checked = validatePlan(next);
    check(
        JSON.stringify(checked) !== JSON.stringify(plan),
        "That would leave the world unchanged."
    );
    return checked;
}
