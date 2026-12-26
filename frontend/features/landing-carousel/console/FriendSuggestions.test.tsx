/** @jest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import FriendSuggestions from "./FriendSuggestions";
import type { FriendSuggestion } from "./useFriendSuggestions";

jest.mock("@components/InAppLink", () => ({
    __esModule: true,
    default: (props) => <a {...props} />,
}));

const container = document.createElement("div");
const signIn = jest.fn();
const add = jest.fn(async () => {});
let root: Root;
const account = {
    uid: "featured-id",
    name: "example",
    avatar: "/test-account.png",
};
const button = () => container.querySelector("button");
function show(
    state?: FriendSuggestion["state"],
    guest = false,
    compact = false
) {
    act(() =>
        root.render(
            <FriendSuggestions
                suggestions={{
                    people: state ? [{ ...account, state }] : [],
                    guest,
                    add,
                }}
                signIn={signIn}
                compact={compact}
            />
        )
    );
}
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    document.body.appendChild(container);
    root = createRoot(container);
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

test("no account leaves no heading or placeholder", () => {
    show();
    expect(container.childElementCount).toBe(0);
});

test.each([true, false])(
    "profile-only mode has a real link and no request (compact %s)",
    (compact) => {
        show("profile", true, compact);
        expect(container.querySelector("h3").textContent).toBe("Suggested");
        expect(container.querySelector("bdi").textContent).toBe("@example");
        expect(container.querySelector("img").getAttribute("src")).toBe(
            account.avatar
        );
        const link = container.querySelector("a");
        expect(link.getAttribute("href")).toBe("/@example");
        expect(link.textContent).toBe("View profile");
        expect(button()).toBeNull();
        expect(add).not.toHaveBeenCalled();
        expect(signIn).not.toHaveBeenCalled();
    }
);

test("guests sign in, and signing in does not submit a request", () => {
    show("available", true);
    act(() => button().click());
    expect(signIn).toHaveBeenCalledTimes(1);
    show("available");
    expect(add).not.toHaveBeenCalled();
});

test("an intentional press sends or retries a request, pending and sent states cannot resend", () => {
    show("available");
    expect(button().textContent).toBe("Add friend");
    expect(button().type).toBe("button");
    button().focus();
    expect(document.activeElement).toBe(button());
    expect(add).not.toHaveBeenCalled();
    act(() => button().click());
    expect(add).toHaveBeenCalledWith(account.uid);
    show("sending");
    expect(button().disabled).toBe(true);
    act(() => button().click());
    show("failed");
    expect(container.querySelector('[role="status"]').textContent).toBe(
        "Request failed"
    );
    expect(button().textContent).toBe("Retry");
    expect(add).toHaveBeenCalledTimes(1);
    act(() => button().click());
    show("sent");
    expect(button().textContent).toBe("Sent");
    expect(button().disabled).toBe(true);
    act(() => button().click());
    expect(add).toHaveBeenCalledTimes(2);
});
