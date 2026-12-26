/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { UserContext } from "@components/context/UserContext";
import {
    useFriendSuggestions,
    type FriendSuggestions,
} from "./useFriendSuggestions";

jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({}),
}));

const person = { uid: "featured", name: "rayan_oncyber", avatar: "/face.png" };
let root: Root;
let suggestions: FriendSuggestions;
const originalFetch = global.fetch;
const request = jest.fn();
const answer = (body: unknown) => ({ ok: true, json: async () => body });
function Controls({ enabled }) {
    suggestions = useFriendSuggestions(enabled);
    return null;
}
const render = (id = "", enabled = true) =>
    act(async () => {
        root.render(
            <UserContext.Provider
                value={{ isSignedIn: !!id, user: { id } } as any}
            >
                <Controls enabled={enabled} />
            </UserContext.Provider>
        );
    });

beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    root = createRoot(document.createElement("div"));
    request
        .mockReset()
        .mockResolvedValue(
            answer({ guest: false, canRequest: true, people: [person] })
        );
    global.fetch = request;
});
afterEach(() => {
    act(() => root.unmount());
    global.fetch = originalFetch;
});

test("a guest sees a real name without requesting anything on their behalf", async () => {
    await render("", false);
    expect(request).not.toHaveBeenCalled();
    request.mockResolvedValue(
        answer({ guest: true, canRequest: true, people: [person] })
    );
    await render();
    await render();
    expect(suggestions.guest).toBe(true);
    expect(suggestions.people).toEqual([{ ...person, state: "available" }]);
    await suggestions.add(person.uid);
    expect(request).toHaveBeenCalledTimes(1);
});

test("no service offers a profile, never a pretend friend request", async () => {
    request.mockResolvedValue(
        answer({ guest: false, canRequest: false, people: [person] })
    );
    await render("me");
    expect(suggestions.people[0].state).toBe("profile");
    await suggestions.add(person.uid);
    expect(request).toHaveBeenCalledTimes(1);
});

test("one intentional request shared by the picker and sidebar with an explicit retry", async () => {
    await render("me");
    await suggestions.add("someone-else");
    request.mockResolvedValueOnce({ ok: false });
    await act(async () => {
        await Promise.all([
            suggestions.add(person.uid),
            suggestions.add(person.uid),
        ]);
    });
    expect(suggestions.people[0].state).toBe("failed");
    expect(request).toHaveBeenCalledTimes(2);
    request.mockResolvedValueOnce(answer({ ok: true, status: "pending" }));
    await act(() => suggestions.add(person.uid));
    expect(suggestions.people[0].state).toBe("sent");
    await suggestions.add(person.uid);
    expect(request).toHaveBeenCalledTimes(3);
    expect(request).toHaveBeenLastCalledWith(
        "/api/social/suggestions",
        expect.objectContaining({
            method: "POST",
            body: JSON.stringify({ uid: person.uid }),
        })
    );
});

test("a newly ineligible person disappears without offering a retry", async () => {
    await render("me");
    request.mockResolvedValueOnce({ ok: false, status: 409 });
    await act(() => suggestions.add(person.uid));
    expect(suggestions.people).toEqual([]);
});

test("a late response or action from an old account cannot affect a new one", async () => {
    await render("me");
    const previous = suggestions;
    let respond;
    request.mockReturnValueOnce(
        new Promise((resolve) => {
            respond = resolve;
        })
    );
    act(() => {
        void previous.add(person.uid);
    });
    expect(suggestions.people[0].state).toBe("sending");
    await render("new");
    await act(async () => respond(answer({ ok: true, status: "pending" })));
    await previous.add(person.uid);
    expect(suggestions.people[0].state).toBe("available");
    expect(request).toHaveBeenCalledTimes(3);
});
