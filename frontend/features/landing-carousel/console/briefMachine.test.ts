import {
    choices,
    initialBrief,
    motion,
    readyAt,
    spanishCommand,
    transition,
    type GameBrief,
} from "./briefMachine";
import { validatePlan } from "@features/world-builder/plan";

const start = (reduced = false) =>
    transition(initialBrief, { type: "start", reduced });
const answer = (state: GameBrief, value: string) =>
    transition(state, { type: "answer", value });
const done = () =>
    ["Race", "Garden", "With friends", "Mobile", ""].reduce(
        answer,
        start(true)
    );
const edit = (state: GameBrief, request: string) =>
    transition(state, {
        type: "edit",
        request,
        command: spanishCommand(request),
    });

test.each([
    [0, "dark"],
    [299, "dark"],
    [300, "walking"],
    [1959, "walking"],
    [1960, "settled"],
    [readyAt, "asking"],
    [60000, "asking"],
] as const)(
    "the same clock reaches %s ms and %s, even on a late frame",
    (elapsed, phase) => {
        const next = transition(start(), { type: "tick", elapsed });
        expect(next.phase).toBe(phase);
        expect(transition(next, { type: "exit" })).toBe(initialBrief);
        expect(transition(initialBrief, { type: "tick", elapsed })).toBe(
            initialBrief
        );
    }
);

test("the lights, stride, turn and zoom reach their marks together", () => {
    expect(motion(0)).toMatchObject({
        shade: 0,
        glass: 0,
        turn: 0,
        travel: 0,
        zoom: 0,
    });
    expect(motion(300)).toMatchObject({ shade: 1, glass: 0 });
    expect(motion(1210)).toMatchObject({
        walk: 1,
        turn: 1,
        glass: 1,
        travel: 0.5,
        zoom: 0,
    });
    expect(motion(readyAt)).toMatchObject({
        walk: 0,
        turn: 0,
        glass: 1,
        travel: 1,
        zoom: 1,
    });
    expect(start(true).phase).toBe("asking");
    const moving = start();
    expect(answer(moving, "Race")).toBe(moving);
});

test("only a name can be skipped and previous restores the right world", () => {
    const entry = start(true);
    expect(answer(entry, "   ")).toBe(entry);
    const state = done();
    expect(state.phase).toBe("done");
    expect(state.plan.theme).toBe("garden");
    const naming = transition(state, { type: "previous" });
    expect(answer(naming, "<")).toMatchObject({
        phase: "asking",
        error: expect.any(String),
    });
    expect(answer(naming, "  Golden hour  ").plan.title).toBe("Golden hour");
    expect(transition(state, { type: "tick", elapsed: 0 })).toBe(state);
    expect(transition(state, { type: "exit" })).toBe(initialBrief);
});

test.each([...choices[0], "Other"])(
    "%s starts on the empty grid until a template is chosen",
    (kind) => {
        const empty = { theme: "empty", items: [] };
        expect(choices[1][0]).toBe("Empty world");
        expect(start().plan).toMatchObject(empty);
        const entry = answer(start(true), kind);
        expect(entry.plan).toMatchObject(empty);
        for (const setting of ["Empty world", "A moonlit street"]) {
            const plan = [
                setting,
                "Shared world",
                "Controller",
                "Orbit",
            ].reduce(answer, entry).plan;
            expect(plan).toMatchObject({ ...empty, title: "Orbit" });
        }
        const themed = answer(entry, "Carnival");
        expect(themed.plan.theme).toBe("carnival");
        expect(transition(themed, { type: "previous" }).plan).toMatchObject(
            empty
        );
    }
);

test("an edit and undo leave only the original grid", () => {
    const state = ["Race", "Empty world", "Solo", "Mobile", ""].reduce(
        answer,
        start(true)
    );
    const next = edit(transition(state, { type: "continue" }), "Add a tree");
    expect(next.plan.items).toHaveLength(1);
    expect(transition(next, { type: "undo" }).plan).toEqual(state.plan);
});

test.each(["Race", "Hide and seek", "Treasure hunt", "Other"])(
    "all places, including the defaults, work for %s",
    (kind) => {
        for (const place of ["Village", "Garden", "Carnival", "Other"]) {
            const { plan } = [kind, place].reduce(answer, start(true));
            expect(validatePlan(plan)).toEqual(plan);
        }
    }
);

test.each(["Village", "Garden", "Carnival"])(
    "commands edit the same %s plan, reject invalid changes and undo",
    (place) => {
        const base = [
            "Hide and seek",
            place,
            "Solo",
            "Desktop",
            "Fireflies",
        ].reduce(answer, start(true));
        expect(edit(base, "night")).toBe(base);
        const active = transition(base, { type: "continue" });
        for (const request of ["Add a pond", "Line the path with lamps"]) {
            const suggested = edit(active, request);
            expect(suggested.error).toBeUndefined();
            expect(suggested.plan.items.length).toBeGreaterThan(
                base.plan.items.length
            );
        }
        const next = edit(active, "Añade dos árboles");
        expect(next.plan.items).toHaveLength(base.plan.items.length + 2);
        expect(next.plan.title).toBe("Fireflies");
        expect(validatePlan(next.plan)).toEqual(next.plan);
        const changed = edit(
            next,
            next.plan.time === "night"
                ? "Haz que atardezca"
                : "Haz que sea de noche"
        );
        expect(changed.plan.time).toBe(
            next.plan.time === "night" ? "sunset" : "night"
        );
        expect(transition(changed, { type: "undo" }).plan).toBe(next.plan);
        for (const request of [
            "Add 999 trees",
            "Build an entire new game",
            "Añade dos árboles y un cohete",
        ]) {
            const invalid = edit(next, request);
            expect(invalid.error).toBeTruthy();
            expect(invalid.plan).toBe(next.plan);
            expect(invalid.edits).toBe(next.edits);
        }
        expect(transition(next, { type: "review" })).toMatchObject({
            editing: false,
            plan: next.plan,
        });
        expect(transition(next, { type: "exit" })).toBe(initialBrief);
    }
);
