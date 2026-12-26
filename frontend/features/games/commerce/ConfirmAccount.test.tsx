/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { ConfirmAccount } from "./ConfirmAccount";
import { signInErrorFor } from "@features/auth/signInErrors";

const wallet = "0x" + "ab".repeat(20);
const mockGoogle = jest.fn();
const mockWallet = jest.fn();
jest.mock("@features/auth/confirmAccount", () => ({
    isWalletAccount: (account: string) => account.startsWith("0x"),
    confirmWithGoogle: (...args) => mockGoogle(...args),
    confirmWithWallet: (...args) => mockWallet(...args),
}));
let connected: (value: any) => void;
let mockProps: any;
const mockConnect = jest.fn();
jest.mock("@components/modals/SignupProvider/ProviderButtonsWrapper", () => ({
    ProviderButtonsWrapper: (props: any) => {
        mockProps = props;
        const { cloneElement } = jest.requireActual("react");
        return cloneElement(props.children, { onConnectClick: mockConnect });
    },
}));
jest.mock("@ui/components/WalletButtons", () => ({
    WalletButtons: () => <button>MetaMask</button>,
}));

const host = document.createElement("div");
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.clearAllMocks();
    document.body.append(host);
    root = createRoot(host);
    connected = (connection) => mockProps.authCallback({ connection });
});
afterEach(() => {
    delete (window as any).ethereum;
    act(() => root.unmount());
    host.remove();
});
function show(account: string) {
    const done = jest.fn();
    const busy = jest.fn();
    act(() =>
        root.render(
            <ConfirmAccount
                account={account}
                onConfirmed={done}
                onBusy={busy}
            />
        )
    );
    return { done, busy };
}

test.each(["GoogleUid", wallet])(
    "the Pay click can start the same check for %s without confirming on mount",
    async (account) => {
        (window as any).ethereum = {};
        const start = React.createRef<() => void>();
        const confirmed = jest.fn();
        act(() =>
            root.render(
                <ConfirmAccount
                    account={account}
                    start={start}
                    onConfirmed={confirmed}
                />
            )
        );
        expect(host.querySelector("[data-main-action]")).toBeNull();
        expect(mockConnect).not.toHaveBeenCalled();
        expect(mockGoogle).not.toHaveBeenCalled();
        await act(async () => start.current());
        if (account === wallet) {
            expect(mockConnect).toHaveBeenCalledWith("metamask");
            expect(confirmed).not.toHaveBeenCalled();
            await act(async () =>
                connected({ type: "ethereum", walletId: wallet })
            );
            expect(mockWallet).toHaveBeenCalledTimes(1);
        } else {
            expect(mockGoogle).toHaveBeenCalledWith(account);
        }
        expect(confirmed).toHaveBeenCalledTimes(1);
    }
);

test("a Google account confirms with one press, and can try again", async () => {
    mockGoogle.mockRejectedValueOnce(signInErrorFor("confirm/other-account"));
    const { done, busy } = show("GoogleUid");
    const button = host.querySelector("button");
    expect(button.querySelector("img").getAttribute("src")).toContain("google");
    await act(async () => button.click());
    expect(host.querySelector('[role="alert"]').textContent).toContain(
        "different account"
    );
    expect(done).not.toHaveBeenCalled();
    await act(async () => button.click());
    expect(done).toHaveBeenCalledTimes(1);
    expect(busy.mock.calls).toEqual([[true], [false], [true], [false]]);
    expect(host.querySelector('[role="alert"]')).toBeNull();
});

test("a wallet account is told which wallet, and only that one signs", async () => {
    mockWallet.mockResolvedValue(undefined);
    const { done } = show(wallet);
    expect(host.textContent).toContain("0xabab…abab");
    expect(host.textContent).not.toContain("Google");
    // Connecting must not sign anybody in, or switch account.
    expect(mockProps.skipAuth).toBe(true);
    const connection = { type: "ethereum", walletId: wallet };
    await act(async () => connected(connection));
    expect(mockWallet).toHaveBeenCalledWith(wallet, connection);
    expect(done).toHaveBeenCalledTimes(1);
});

test("a wallet in this browser is one press, with the others behind a link", () => {
    (window as any).ethereum = {};
    show(wallet);
    const [main, others] = host.querySelectorAll("button");
    expect(main.textContent).toBe("Confirm with wallet");
    act(() => main.click());
    expect(mockConnect).toHaveBeenCalledWith("metamask");
    expect(host.textContent).not.toContain("MetaMask");
    act(() => others.click());
    expect(host.textContent).toContain("MetaMask");
});
