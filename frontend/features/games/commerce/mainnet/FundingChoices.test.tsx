/** @jest-environment jsdom */
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import {
    FundingChoices,
    fundingAmount,
    rememberFundingAmount,
    savedFundingAmount,
} from "./FundingChoices";

const host = document.createElement("div");
const previousAct = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    document.body.append(host);
    root = createRoot(host);
});

afterEach(() => {
    act(() => root.unmount());
    host.remove();
    jest.restoreAllMocks();
    localStorage.clear();
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = previousAct;
});

function mount(initial = savedFundingAmount(), disabled = false) {
    const submit = jest.fn((e) => e.preventDefault());
    const change = jest.fn();
    function Test() {
        const [value, setValue] = useState(initial);
        return (
            <form onSubmit={submit}>
                <FundingChoices
                    value={value}
                    disabled={disabled}
                    onChange={(v) => {
                        change(v);
                        setValue(v);
                    }}
                />
            </form>
        );
    }
    act(() => root.render(<Test />));
    return { change, submit };
}

const selected = () =>
    host.querySelector("button[aria-pressed=true]")?.textContent;
const input = () => host.querySelector("input");
function click(text: string) {
    const button = Array.from(host.querySelectorAll("button")).find(
        (el) => el.textContent === text
    );
    act(() => button.click());
}
function type(value: string) {
    act(() => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value"
        ).set.call(input(), value);
        input().dispatchEvent(new Event("input", { bubbles: true }));
    });
}

test("choosing a deposit hint never submits a form or records a preference", () => {
    const { change, submit } = mount();
    expect(selected()).toBe("$0.10");
    for (const value of ["1", "5", "10", "0.10"]) {
        click("$" + value);
        expect(change).toHaveBeenLastCalledWith(value);
        expect(selected()).toBe("$" + value);
    }
    expect(input()).toBeNull();
    expect(submit).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
});

test("Other keeps numeric input focused through matching presets and validates without rounding", () => {
    const { change, submit } = mount();
    click("Other");
    expect(change).toHaveBeenLastCalledWith("");
    expect(document.activeElement).toBe(input());
    type("1");
    expect(selected()).toBe("Other");
    type("10.1234567");
    expect(input().getAttribute("aria-invalid")).toBe("true");
    expect(change).toHaveBeenLastCalledWith("10.1234567");
    type(",000001");
    expect(change).toHaveBeenLastCalledWith("0.000001");
    expect(input().hasAttribute("aria-invalid")).toBe(false);
    expect(document.activeElement).toBe(input());
    click("$5");
    expect(input()).toBeNull();
    expect(selected()).toBe("$5");
    expect(submit).not.toHaveBeenCalled();
});

test("a saved custom amount stays editable and all controls lock while busy", () => {
    const { change } = mount("2.43", true);
    expect(selected()).toBe("Other");
    expect(input().value).toBe("2.43");
    expect(input().disabled).toBe(true);
    click("$1");
    click("Other");
    expect(change).not.toHaveBeenCalled();
});

test("accepts only positive decimals with up to six fractional digits", () => {
    for (const n of ["0.10", "1", "0.000001", "12.345600"])
        expect(fundingAmount(n)).toBe(n);
    for (const n of [
        null,
        undefined,
        1,
        {},
        "",
        "0",
        "0.000000",
        "01",
        " 1",
        "1.",
        "1e2",
        "-1",
        "1.0000001",
        "1000000000000",
    ])
        expect(fundingAmount(n)).toBeUndefined();
});

test("stores only the explicit successful amount for the signed-in player", () => {
    rememberFundingAmount(undefined, "10");
    expect(localStorage.length).toBe(0);
    rememberFundingAmount("AbcUser", "1.123456");
    rememberFundingAmount("AbcUser", "0");
    expect(savedFundingAmount("abcUser")).toBe("0.10");
    expect(savedFundingAmount("AbcUser")).toBe("1.123456");
    expect(localStorage.key(0)).not.toContain("AbcUser");
    const address = "0x" + "Ab".repeat(20);
    rememberFundingAmount(address, "5");
    expect(savedFundingAmount(address.toLowerCase())).toBe("5");
    expect(savedFundingAmount()).toBe("0.10");
});

test("untrusted or unavailable storage falls back to the lemonade hint", () => {
    rememberFundingAmount("user", "5");
    localStorage.setItem(localStorage.key(0), "7e9");
    expect(savedFundingAmount("user")).toBe("0.10");
    jest.spyOn(window, "localStorage", "get").mockImplementation(() => {
        throw Error("blocked");
    });
    rememberFundingAmount("user", "10");
    expect(savedFundingAmount("user")).toBe("0.10");
});
