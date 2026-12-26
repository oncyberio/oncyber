/** @jest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { validatePlan } from "@features/world-builder/plan";
import { useCloudDraft } from "./useCloudDraft";

let root: ReturnType<typeof createRoot>;
let draft: ReturnType<typeof useCloudDraft>;
const key = "oncyber.console.draft.1";
const wasAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
function Preview() {
    draft = useCloudDraft();
    return null;
}
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    root = createRoot(document.createElement("div"));
    act(() => root.render(<Preview />));
});
afterEach(() => {
    act(() => root.unmount());
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = wasAct;
    jest.restoreAllMocks();
    localStorage.clear();
});

test("a fresh draft is an empty grid without overwriting storage", () => {
    expect(draft.plan).toMatchObject({ theme: "empty", items: [] });
    expect(draft.canUndo).toBe(false);
    expect(localStorage.getItem(key)).toBeNull();
    act(() => draft.submit("Add a tree"));
    expect(draft.plan.items).toHaveLength(1);
    expect(draft.plan.theme).toBe("empty");
    act(draft.undo);
    expect(draft.plan).toMatchObject({ theme: "empty", items: [] });
});

test("edits a selected object, clears selection and saves undo separately from the editor", () => {
    act(() => draft.submit("Start a carnival"));
    const original = draft.plan;
    const guest = "oncyber.worldBuilder.guest.1";
    localStorage.setItem(guest, "existing project");
    act(() => draft.select(original.items[0].id));
    act(() => draft.submit("Paint it purple"));
    expect(draft.plan.items[0].color).not.toBe(original.items[0].color);
    expect(draft.selected).toBe("");
    expect(draft.canUndo).toBe(true);
    act(draft.undo);
    expect(draft.plan).toEqual(original);
    expect(JSON.parse(localStorage.getItem(key))).toEqual(original);
    expect(localStorage.getItem(guest)).toBe("existing project");
});

test("restores only valid saved plans and leaves damaged data alone until an edit", () => {
    const initial = draft.plan;
    act(() => draft.submit("Start a garden"));
    act(() => root.render(<Preview key="reopen" />));
    expect(draft.plan.theme).toBe("garden");
    const corrupt = JSON.stringify({ ...initial, time: "invalid" });
    localStorage.setItem(key, corrupt);
    act(() => root.render(<Preview key="recover" />));
    expect(draft.plan).toEqual(initial);
    expect(localStorage.getItem(key)).toBe(corrupt);
});

test("keeps unknown or invalid requests editable without changing the scene", () => {
    const plan = draft.plan;
    const request = "Make it night and add a spaceship";
    act(() => draft.submit(request));
    expect(draft.prompt).toBe(request);
    expect(draft.error).toContain("full editor");
    act(() => draft.submit("Add 500 trees"));
    expect(draft.error).toBeTruthy();
    expect(draft.prompt).toBe("Add 500 trees");
    act(() => draft.setPrompt("x".repeat(1300)));
    expect(draft.prompt.length).toBe(1200);
    act(() => draft.submit("night".padEnd(1201)));
    expect(draft.plan).toBe(plan);
    expect(draft.canUndo).toBe(false);
    expect(localStorage.getItem(key)).toBeNull();
});

test("retains the latest twelve revisions in memory when storage is unavailable", () => {
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("Unavailable");
    });
    for (let i = 1; i <= 13; i++)
        act(() => draft.submit("Rename to Pier " + i));
    expect(draft.plan.title).toBe("Pier 13");
    expect(draft.error).toContain("Storage");
    for (let i = 0; i < 12; i++) act(draft.undo);
    expect(draft.canUndo).toBe(false);
    expect(draft.plan.title).toBe("Pier 2");
});

test("downloads an importable plan.json without prompts or history", async () => {
    let file: Blob;
    const create = URL.createObjectURL;
    const revoke = URL.revokeObjectURL;
    URL.createObjectURL = (blob: Blob) => {
        file = blob;
        return "blob:plan";
    };
    URL.revokeObjectURL = jest.fn();
    const click = jest
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => {});
    jest.useFakeTimers();
    try {
        act(() => draft.submit("Make it night"));
        act(draft.exportPlan);
        expect(click.mock.instances[0]).toHaveProperty("download", "plan.json");
        expect(file.size).toBeLessThan(48 * 1024);
        jest.runOnlyPendingTimers();
        expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:plan");
    } finally {
        jest.useRealTimers();
        URL.createObjectURL = create;
        URL.revokeObjectURL = revoke;
    }
    const reader = new FileReader();
    const text = new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
    });
    reader.readAsText(file);
    expect(validatePlan(JSON.parse(await text))).toEqual(draft.plan);
});
