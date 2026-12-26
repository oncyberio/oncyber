import {
    applyEdits,
    budget,
    canWalk,
    cost,
    kinds,
    spawn,
    starter,
    themes,
    validatePlan,
} from "./plan";
import { quickEdits } from "./commands";
const base = starter("carnival");

test("the default grid stays bare until edited and keeps additions beside the visitor", () => {
    const grid = starter();
    expect(grid).toEqual(starter("empty"));
    expect(grid.items).toEqual([]);
    expect(cost(grid)).toBe(0);
    const first = applyEdits(grid, quickEdits(grid, "Add a tree"));
    expect(first.items).toMatchObject([
        { id: "tree-1", kind: "tree", x: -3, z: 0 },
    ]);
    const next = applyEdits(
        first,
        quickEdits(first, "Add a lamp on the right")
    );
    expect(next.theme).toBe("empty");
    expect(next.items[0]).toEqual(first.items[0]);
    expect(next.items[1].x).toBe(4);
    expect(canWalk(next, 0, 0)).toBe(true);
    const crowded = applyEdits(next, [
        { op: "add", kind: "tree", x: 0, z: 0, count: 5 },
    ]);
    expect(canWalk(crowded, 0, 0)).toBe(true);
    expect(validatePlan(JSON.parse(JSON.stringify(next)))).toEqual(next);
    expect(applyEdits(next, quickEdits(next, "Start an empty space"))).toEqual(
        grid
    );
    expect(applyEdits(grid, quickEdits(grid, "Build a village"))).toEqual(
        starter("village")
    );
    expect(
        applyEdits(grid, [{ op: "start", theme: "garden", empty: true }])
    ).toMatchObject({
        theme: "garden",
        items: [],
    });
});

test.each([...themes])(
    "starter %s has a clear arrival and room to grow",
    (theme) => {
        const plan = starter(theme);
        expect(canWalk(plan, spawn.x, spawn.z)).toBe(true);
        for (let z = 23; z >= 5; z -= 0.25)
            expect(canWalk(plan, 0, z)).toBe(true);
        expect(cost(plan)).toBeLessThan(budget * 0.8);
        expect(validatePlan(JSON.parse(JSON.stringify(plan)))).toEqual(plan);
        for (const item of plan.items)
            if (item.kind !== "arch")
                expect(canWalk(plan, item.x, item.z)).toBe(false);
    }
);
test.each([...kinds])(
    "auto-sites a %s safely even if asked to occupy spawn",
    (kind) => {
        const next = applyEdits(base, [{ op: "add", kind, ...spawn }]);
        expect(next.items.length).toBe(base.items.length + 1);
        expect(canWalk(next, spawn.x, spawn.z)).toBe(true);
        expect(validatePlan(next)).toEqual(next);
    }
);
test("protects original on a partially invalid batch and rejects executable or unknown fields", () => {
    const before = JSON.stringify(base);
    for (const edit of [
        { op: "change", id: "wheel-1", x: 0, z: 23 },
        { op: "remove", id: "gone" },
        { op: "add", kind: "booth", color: "url(https://example.org)" },
        { op: "set", title: "<img>" },
        { op: "add", kind: "wheel", count: 6 },
        { op: "add", kind: "tree", x: Infinity },
        { op: "set", time: "day", script: "alert(1)" },
        { op: "set", time: "afternoon" },
        { op: "add", kind: "house" },
        { op: "run" },
    ])
        expect(() =>
            applyEdits(base, [{ op: "set", title: "New" }, edit])
        ).toThrow();
    expect(JSON.stringify(base)).toBe(before);
    expect(() =>
        validatePlan({ ...base, items: [...base.items, base.items[0]] })
    ).toThrow(/unique/);
});
test("a ring around a booth denies access without overlapping objects", () => {
    const lamps = Array.from({ length: 18 }, (_, i) => ({
        id: "lamp-" + i,
        kind: "lamp",
        x: 5 * Math.cos((i * Math.PI) / 9),
        z: -10 + 5 * Math.sin((i * Math.PI) / 9),
        turn: 0,
        color: base.items[0].color,
    }));
    const booth = { ...base.items[0], kind: "booth", x: 0, z: -10 };
    expect(() => validatePlan({ ...base, items: [booth, ...lamps] })).toThrow(
        /route/
    );
});
test("simple compound edits are free, preserve constraints, and never run a partial request", () => {
    const next = applyEdits(
        base,
        quickEdits(base, "Make it night and add 3 trees on the left")
    );
    expect(next.time).toBe("night");
    expect(next.items.length).toBe(base.items.length + 3);
    expect(quickEdits(base, "Add trees and a castle")).toBeNull();
    expect(quickEdits(base, "Add a wheel with gold cabins")).toBeNull();
    expect(
        applyEdits(
            base,
            quickEdits(base, "Remove the Ferris wheel")
        ).items.some((i) => i.kind === "wheel")
    ).toBe(false);
});
test("the actual gate posts and the near edge of a fountain cannot block the walk", () => {
    for (const move of [
        { id: "arch-1", turn: 90 },
        { id: "fountain-1", z: 6 },
    ]) {
        expect(() => applyEdits(base, [{ op: "change", ...move }])).toThrow(
            /entrance/
        );
    }
});
test("a reachable grid point outside a tight fence cannot serve as the approach", () => {
    const lamps = Array.from({ length: 13 }, (_, i) => ({
        id: "lamp-" + i,
        kind: "lamp",
        x: 3.55 * Math.cos((i * 2 * Math.PI) / 13),
        z: 3.55 * Math.sin((i * 2 * Math.PI) / 13),
        turn: 0,
        color: base.items[0].color,
    }));
    const booth = { ...base.items[0], kind: "booth", x: 0, z: 0 };
    expect(() => validatePlan({ ...base, items: [booth, ...lamps] })).toThrow(
        /route/
    );
});
test("group actions do the spacing and palette work for a short request", () => {
    const edits = quickEdits(base, "Paint the booths blue and gold");
    const booths = applyEdits(base, edits).items.filter(
        (i) => i.kind === "booth"
    );
    expect(booths[0].color).toBe(booths[2].color);
    expect(booths[0].color).not.toBe(booths[1].color);
    const lit = applyEdits(base, quickEdits(base, "Line the path with lamps"));
    expect(lit.items.length).toBe(base.items.length + 8);
    const garden = applyEdits(base, [
        { op: "start", theme: "garden", empty: true },
        { op: "arrange", kind: "garden", pattern: "ring", count: 6, z: -8 },
    ]);
    expect(garden.items).toHaveLength(6);
    expect(() =>
        applyEdits(base, [
            { op: "arrange", kind: "wheel", pattern: "row", count: 12 },
        ])
    ).toThrow();
});

test("single-object quick edits respect selection and avoid guessing which booth", () => {
    const booths = base.items.filter((i) => i.kind === "booth");
    const id = booths[0].id;
    expect(quickEdits(base, "Paint it blue", id)).toEqual(
        quickEdits(base, "Paint the booth blue", id)
    );
    const painted = applyEdits(base, quickEdits(base, "Paint it blue", id));
    expect(painted.items.filter((i) => i.kind === "booth").slice(1)).toEqual(
        booths.slice(1)
    );
    expect(quickEdits(base, "Paint the booth blue")).toBeNull();
    expect(quickEdits(base, "Remove the booth")).toBeNull();
    for (const request of ["Remove it", "Remove the booth"])
        expect(quickEdits(base, request, id)).toEqual([{ op: "remove", id }]);
});
