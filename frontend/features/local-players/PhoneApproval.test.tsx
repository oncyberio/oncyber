/** @jest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import PhoneApproval, { type PhoneApprovalProps } from "./PhoneApproval";

const host = document.createElement("div");
let root: ReturnType<typeof createRoot>;
const onDecline = jest.fn();
const onApprove = jest.fn();
const onSignIn = jest.fn();
const onRetry = jest.fn();
const party = { player: 3, host: "Jun" };
const review = {
    ...party,
    state: "review",
    name: "Rosie",
    onDecline,
    onApprove,
} as const;
const environment = globalThis as any;
const wasAct = environment.IS_REACT_ACT_ENVIRONMENT;
beforeAll(() => {
    environment.IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
    jest.clearAllMocks();
    root = createRoot(host);
});
afterEach(() => act(() => root.unmount()));
afterAll(() => {
    environment.IS_REACT_ACT_ENVIRONMENT = wasAct;
});

function show(props: PhoneApprovalProps) {
    act(() => root.render(<PhoneApproval {...props} />));
}
function press(label: string) {
    const button = Array.from(host.querySelectorAll("button")).find(
        (b) => b.textContent === label
    );
    act(() => button.click());
}

it("shows the intended player, host and account and requires approval after sign-in", () => {
    show({ ...party, state: "signed-out", onSignIn, onDecline });
    expect(host.textContent).toContain("Join as Player 3?");
    expect(host.textContent).toContain(party.host);
    press("Sign in to continue");
    expect(onSignIn).toHaveBeenCalledTimes(1);
    show(review);
    expect(host.textContent).toContain(review.name);
    expect(onApprove).not.toHaveBeenCalled();
    press("Join party");
    expect(onApprove).toHaveBeenCalledTimes(1);
    show({ ...party, state: "joined" });
    expect(host.textContent).toContain("You’re Player 3");
    expect(host.querySelector("button")).toBeNull();
});

it("removes identity and actions when a request finishes, expires or is pending", () => {
    show(review);
    press("Decline");
    expect(onDecline).toHaveBeenCalledTimes(1);
    expect(onApprove).not.toHaveBeenCalled();
    for (const state of ["declined", "expired", "waiting"] as const) {
        show({ ...party, state });
        expect(host.textContent).not.toContain(review.name);
        expect(host.querySelector("button")).toBeNull();
    }
    show({ ...party, state: "error", onRetry });
    expect(host.querySelector('[role="alert"]')).toBeTruthy();
    press("Try again");
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onApprove).not.toHaveBeenCalled();
});
