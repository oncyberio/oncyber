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
test("access and paid edits use the account shown in the current workspace", async () => {
    await render("first-account");
    expect(api.access).toHaveBeenCalledWith({
        expectedAccount: "first-account",
    });
    await render("second-account");
    expect(api.access).toHaveBeenLastCalledWith({
        expectedAccount: "second-account",
    });
    const field = parent.querySelector("textarea");
    const request =
        "Design a floating city with seven interconnected districts";
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLTextAreaElement.prototype,
            "value"
        ).set.call(field, request);
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    jest.mocked(api.enqueue).mockRejectedValue(new Error("Account changed."));
    await act(async () => button("Send request").click());
    expect(api.enqueue).toHaveBeenCalledWith({
        expectedAccount: "second-account",
        id: "old",
        base: 1,
        request,
    });
    expect(field.value).toBe(request);
    expect(api.run).not.toHaveBeenCalled();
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

const allowance = (remainingUsd: number) => ({
    allowed: remainingUsd > 0,
    earlyAccess: true,
    budget: { remainingUsd, limitUsd: 0.1 },
});
const meter = () => parent.querySelector(".aiBudget")?.textContent;

test("only a personal AI allowance appears, and quick edits stay free when exhausted", async () => {
    await render("unmetered");
    expect(meter()).toBeUndefined();
    jest.mocked(api.access).mockResolvedValue(allowance(0));
    await render("owner");
    expect(meter()).toContain("$0.00 of $0.10");
    await act(async () => button("Night").click());
    expect(parent.querySelector("output").textContent).toBe("garden night");
    expect(api.enqueue).not.toHaveBeenCalled();
    expect(api.access).toHaveBeenCalledTimes(2);
    await render();
    expect(meter()).toBeUndefined();
});

test.each(["completed", "failed", "cancelled"])(
    "refreshes the budget after a %s build and ignores older access results",
    async (outcome) => {
        jest.useFakeTimers();
        try {
            let complete: (value: ReturnType<typeof allowance>) => void;
            jest.mocked(api.access)
                .mockReturnValueOnce(
                    new Promise((resolve) => {
                        complete = resolve;
                    })
                )
                .mockResolvedValue(allowance(0.009812));
            const job = {
                id: "job",
                request: "Repaint",
                status: "running" as const,
            };
            jest.mocked(api.run).mockResolvedValue(undefined);
            jest.mocked(api.get).mockResolvedValueOnce({
                ...project(plan),
                job,
            });
            if (outcome === "failed")
                jest.mocked(api.get).mockResolvedValueOnce({
                    ...project(plan),
                    job: { ...job, status: "failed", reason: "Failed" },
                });
            jest.mocked(api.cancel).mockResolvedValue(project(plan));
            await render("owner");
            expect(api.access).toHaveBeenCalledTimes(1);
            await act(async () => {
                if (outcome === "cancelled") button("Stop build").click();
                else jest.advanceTimersByTime(1100);
            });
            expect(api.access).toHaveBeenCalledTimes(2);
            await act(async () => complete(allowance(0.1)));
            expect(meter()).toContain("$0.009812 of $0.10");
        } finally {
            jest.useRealTimers();
        }
    }
);

test("an open builder sees its allowance renew at midnight UTC", async () => {
    jest.useFakeTimers();
    try {
        jest.setSystemTime(new Date("2026-01-01T23:59:59Z"));
        jest.mocked(api.access)
            .mockResolvedValueOnce(allowance(0))
            .mockResolvedValue(allowance(0.1));
        await render("owner");
        await act(async () => {
            jest.advanceTimersByTime(2000);
        });
        expect(meter()).toContain("$0.10 of $0.10");
    } finally {
        jest.useRealTimers();
    }
});

test("signed-in creators see their credits separately from the daily limit and refresh after closing checkout", async () => {
    const dialog = window.HTMLDialogElement.prototype;
    const show = dialog.showModal;
    const close = dialog.close;
    dialog.showModal = jest.fn();
    dialog.close = jest.fn();
    try {
        jest.mocked(api.access)
            .mockResolvedValueOnce({
                ...allowance(0.1),
                allowed: false,
                credits: { balanceMicros: 0, heldMicros: 20000 },
            })
            .mockResolvedValueOnce({
                ...allowance(0.1),
                credits: { balanceMicros: 950000, heldMicros: 0 },
            });
        await render("owner");
        expect(button("Manage AI credits").textContent).toContain("$0.00");
        expect(meter()).toContain("$0.10 of $0.10");
        await act(async () => button("Manage AI credits").click());
        expect(parent.querySelector("dialog").textContent).toContain(
            "$0.02 reserved"
        );
        expect(parent.querySelector("dialog").textContent).toContain(
            "New credit purchases are paused."
        );
        await act(async () => button("Close credits").click());
        expect(button("Manage AI credits").textContent).toContain("$0.95");
        await render();
        expect(button("Manage AI credits")).toBeUndefined();
    } finally {
        dialog.showModal = show;
        dialog.close = close;
    }
});
