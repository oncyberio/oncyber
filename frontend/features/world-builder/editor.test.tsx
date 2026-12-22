/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { UserContext } from "@components/context/UserContext";
import api from "@api/worldBuilder/_api";
import WorldBuilder from "./index";
import { starter, type Plan } from "./plan";

jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext(null),
}));
jest.mock("@api/worldBuilder/_api", () => ({
    __esModule: true,
    default: {
        save: jest.fn(),
        get: jest.fn(),
        list: jest.fn(),
        access: jest.fn(),
        enqueue: jest.fn(),
        run: jest.fn(),
        cancel: jest.fn(),
    },
}));
jest.mock("./Viewport", () => ({
    __esModule: true,
    default: ({ plan }: { plan: Plan }) => (
        <output>
            {plan.theme} {plan.time}
        </output>
    ),
}));
jest.mock("next/dynamic", () => () => () => null);

let root: Root, parent: HTMLDivElement;
const controls = () => Array.from(parent.querySelectorAll("button"));
const button = (label: string) =>
    controls().find(
        (b) => b.getAttribute("aria-label") === label || b.textContent === label
    );
const plan = starter("garden");
function project(value: Plan, id = "old", revision = 1) {
    return {
        id,
        revision,
        history: [{ plan: value, note: "Ready", revision, createdAt: 1 }],
        updatedAt: 1,
        job: null,
    };
}
function render(id = "") {
    return act(async () => {
        root.render(
            <UserContext.Provider
                value={{ user: { id }, isSignedIn: !!id } as any}
            >
                <WorldBuilder />
            </UserContext.Provider>
        );
    });
}
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(globalThis, "crypto", {
        configurable: true,
        value: { randomUUID: () => "new-project" },
    });
    parent = document.createElement("div");
    document.body.append(parent);
    root = createRoot(parent);
    localStorage.clear();
    jest.resetAllMocks();
    jest.mocked(api.access).mockResolvedValue({
        allowed: true,
        earlyAccess: true,
    });
    jest.mocked(api.list).mockResolvedValue([
        { id: "old", title: plan.title, updatedAt: 1 },
    ]);
    jest.mocked(api.get).mockResolvedValue(project(plan));
    jest.mocked(api.save).mockImplementation(async (input) =>
        project(input.plan as Plan, input.id, input.base + 1)
    );
});
afterEach(async () => {
    await act(async () => root.unmount());
    parent.remove();
    localStorage.clear();
    delete (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    delete (globalThis as any).crypto;
});
test("guest changes stay on device until the account explicitly copies them to a new draft", async () => {
    await render();
    await act(async () => button("Make it night").click());
    expect(parent.querySelector("output").textContent).toBe("carnival night");
    expect(api.save).not.toHaveBeenCalled();
    await render("owner");
    expect(parent.querySelector("output").textContent).toBe("garden day");
    expect(api.save).not.toHaveBeenCalled();
    await act(async () =>
        controls()
            .find((el) => el.textContent.includes("Save this browser"))
            .click()
    );
    expect(api.save).toHaveBeenCalledWith(
        expect.objectContaining({
            id: "new-project",
            base: 0,
            plan: expect.objectContaining({ time: "night" }),
        })
    );
    expect(parent.querySelector("output").textContent).toBe("carnival night");
    expect(api.enqueue).not.toHaveBeenCalled();
    await render();
    expect(parent.querySelector("output").textContent).toBe("carnival sunset");
});
test("first cloud edit retains the starting layout for undo and uses no model calls", async () => {
    jest.mocked(api.list).mockResolvedValue([]);
    await render("owner");
    await act(async () => button("Night").click());
    expect(
        jest
            .mocked(api.save)
            .mock.calls.map(([q]) => [q.base, (q.plan as Plan).time])
    ).toEqual([
        [0, "sunset"],
        [1, "night"],
    ]);
    expect(api.enqueue).not.toHaveBeenCalled();
});
test("input entered while saving survives the previous request completing", async () => {
    await render("owner");
    const field = parent.querySelector("textarea");
    const type = async (value: string) =>
        act(async () => {
            Object.getOwnPropertyDescriptor(
                HTMLTextAreaElement.prototype,
                "value"
            ).set.call(field, value);
            field.dispatchEvent(new Event("input", { bubbles: true }));
        });
    let complete: () => void;
    const delay = new Promise<void>((resolve) => {
        complete = resolve;
    });
    jest.mocked(api.save).mockImplementation(async () => {
        await delay;
        return project({ ...plan, time: "night" }, "old", 2);
    });
    await type("Make it night");
    await act(async () => button("Send request").click());
    await type("Add a pond");
    await act(async () => complete());
    expect(field.value).toBe("Add a pond");
    expect(parent.querySelector("output").textContent).toBe("garden night");
});
