/** @jest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { UserContext } from "@components/context/UserContext";
import JoinPlayer from "pages/join-player";

jest.mock("@utils/authServerSideProps", () => ({
    AuthServerSidePropsLite: () => null,
}));
jest.mock("@components/context/UserContext", () => ({
    UserContext: require("react").createContext({}),
}));
jest.mock("@ui/components/ConnectWallet", () => () => (
    <div>Oncyber sign-in</div>
));

const id = "abcd".repeat(16),
    phoneKey = "1".repeat(64);
const old = global.fetch;
const host = document.createElement("div");
const mockFetch = jest.fn();
let root: ReturnType<typeof createRoot>;
const environment = globalThis as any;
const original = environment.IS_REACT_ACT_ENVIRONMENT;
const inspect = { id, phoneKey, action: "inspect" };

beforeEach(() => {
    environment.IS_REACT_ACT_ENVIRONMENT = true;
    history.replaceState(null, "", "/join-player#" + id + "." + phoneKey);
    root = createRoot(host);
    mockFetch.mockReset();
    global.fetch = mockFetch;
});
afterEach(() => {
    act(() => root.unmount());
    environment.IS_REACT_ACT_ENVIRONMENT = original;
    global.fetch = old;
    sessionStorage.clear();
});

function reply(data: unknown) {
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => data });
}
async function render(isSignedIn = false) {
    await act(async () =>
        root.render(
            <UserContext.Provider value={{ isSignedIn } as any}>
                <JoinPlayer />
            </UserContext.Provider>
        )
    );
}
async function click(label: string) {
    const button = Array.from(host.querySelectorAll("button")).find(
        (b) => b.textContent === label
    );
    await act(async () => button.click());
}

test("sign-in returns to review; only an explicit tap approves the seat", async () => {
    reply({ state: "signed-out", player: 2 });
    await render();
    expect(location.hash).toBe("");
    expect(host.textContent).toContain("Oncyber #ABCD");
    await click("Sign in to continue");
    expect(host.textContent).toContain("Oncyber sign-in");
    reply({ state: "review", player: 2, name: "Lena" });
    await render(true);
    expect(host.textContent).toContain("Lena");
    expect(host.textContent).toContain("public display name");
    expect(
        mockFetch.mock.calls.map(([, opts]) => JSON.parse(opts.body))
    ).toEqual([inspect, inspect]);
    reply({ state: "joined", player: 2 });
    await click("Join party");
    expect(mockFetch).toHaveBeenLastCalledWith(
        "/api/local-players/pair",
        expect.objectContaining({
            mode: "same-origin",
            credentials: "same-origin",
            body: JSON.stringify({
                ...inspect,
                action: "approve",
                name: "Lena",
            }),
        })
    );
    expect(host.textContent).toContain("You’re Player 2");
    expect(sessionStorage.length).toBe(0);
});

test("an invalid fragment expires without requesting or exposing it", async () => {
    history.replaceState(null, "", "/join-player#invalid");
    await render();
    expect(location.hash).toBe("");
    expect(host.textContent).toContain("Code expired");
    expect(mockFetch).not.toHaveBeenCalled();
});
