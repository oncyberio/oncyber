/** @jest-environment jsdom */
import React, { act } from "react";
import { utils } from "ethers";
import { mountWallet } from "./WalletPanel";
import { prepareHost } from "../live";
import { typed, type Card } from "./postcard";

const mockSign = jest.fn(),
    mockCreate = jest.fn(),
    mockLogin = jest.fn();
jest.mock("@privy-io/react-auth", () => ({
    PrivyProvider: ({ children }) => children,
    usePrivy: () => ({
        ready: true,
        authenticated: true,
        user: { id: "did:privy:trial" },
        login: mockLogin,
        getAccessToken: async () => "mock",
        logout: jest.fn(),
        linkWallet: jest.fn(),
    }),
    useCreateWallet: () => ({ createWallet: mockCreate }),
    useSignTypedData: () => ({ signTypedData: mockSign }),
}));
jest.mock("viem/chains", () => ({ sepolia: { id: 11155111 } }));
const fixture = new utils.SigningKey(utils.hexZeroPad("0x01", 32));
const wallet = utils.computeAddress(fixture.publicKey).toLowerCase();
const capability = {
    appId: "mock",
    account: "account",
    method: "google" as const,
    contract: "0x" + "77".repeat(20),
};
const offer = { score: 830, cans: 19 },
    saved = global.fetch;
const calls: string[] = [];
let route, card: Card;
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    calls.length = 0;
    jest.clearAllMocks();
    route = { needs: "ready", wallet, recipient: wallet };
    global.fetch = jest.fn(async (url, { body }: any) => {
        expect(url).toBe("/api/commerce/moments");
        const data = JSON.parse(body as string);
        calls.push(data.action);
        if (data.action === "publish") {
            expect(data.consent).toBe(true);
            expect(data.png).toBe("image");
            expect(data.recipient).toBe(route.recipient);
            card = {
                wallet,
                recipient: route.recipient,
                ...offer,
                uri: "ipfs://b" + "a".repeat(58),
                photo: utils.id("photo"),
                nonce: utils.id("intent"),
                deadline: Math.floor(Date.now() / 1000) + 120,
            };
        }
        if (data.action === "collect")
            expect(Object.keys(data).sort()).toEqual([
                "action",
                "nonce",
                "signature",
                "token",
            ]);
        return {
            ok: true,
            json: async () =>
                ({
                    available: capability,
                    verify: route,
                    publish: { card },
                    collect: { state: "pending" },
                    status: { state: "confirmed" },
                }[data.action]),
        };
    }) as any;
    mockSign.mockImplementation(async (d, { address, uiOptions }) => {
        expect(address).toBe(wallet);
        expect(uiOptions.showWalletUIs).toBe(true);
        expect(d).toEqual(typed(capability.contract, card));
        return {
            signature: utils.joinSignature(
                fixture.signDigest(
                    utils._TypedDataEncoder.hash(d.domain, d.types, d.message)
                )
            ),
        };
    });
});
afterEach(() => {
    global.fetch = saved;
    document.body.replaceChildren();
});
function render() {
    const root = document.createElement("div");
    const canvas = document.createElement("canvas");
    canvas.toDataURL = () => "data:image/png;base64,image";
    document.body.append(root);
    const controller = new AbortController();
    let dispose: () => void;
    act(() => {
        dispose = mountWallet(root, {
            capability,
            offer,
            canvas,
            close: () => controller.abort(),
            signal: controller.signal,
        });
    });
    const click = async (label: string) => {
        const button = Array.from(root.querySelectorAll("button")).find(
            (el) => el.textContent === label
        );
        expect(button).toBeDefined();
        await act(async () => button.click());
    };
    return { root, click, dispose: () => act(() => dispose()), controller };
}
test("no SDK capability for a changed Oncyber account, offline host or cancelled preflight", async () => {
    const controller = new AbortController();
    expect(await prepareHost("another", controller.signal)).toBeUndefined();
    expect(typeof (await prepareHost("account", controller.signal))).toBe(
        "function"
    );
    controller.abort();
    expect(await prepareHost("account", controller.signal)).toBeUndefined();
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false });
    await expect(
        prepareHost("account", new AbortController().signal)
    ).rejects.toThrow();
});
for (const recipient of [wallet, "0x" + "22".repeat(20)]) {
    test(
        "explicit separate publish and sign actions for " +
            (recipient === wallet ? "Google" : "parent"),
        async () => {
            route.recipient = recipient;
            const { root, click, dispose } = render();
            try {
                expect(calls).toEqual([]);
                await click("Check delivery");
                expect(root.textContent).toContain(recipient);
                expect(calls).toEqual(["verify"]);
                expect(mockCreate).not.toHaveBeenCalled();
                await click("Publish photo to IPFS");
                expect(mockSign).not.toHaveBeenCalled();
                await click("Sign & mint");
                expect(calls).toEqual([
                    "verify",
                    "publish",
                    "verify",
                    "collect",
                ]);
                expect(mockSign).toHaveBeenCalledTimes(1);
                expect(root.textContent).not.toContain("Delivery verified");
                await click("Check transaction");
                expect(root.textContent).toContain("Delivery verified");
            } finally {
                dispose();
            }
        }
    );
}
test("changed recipient and declined signatures never submit", async () => {
    const { click, dispose } = render();
    try {
        await click("Check delivery");
        await click("Publish photo to IPFS");
        route = { ...route, recipient: "0x" + "77".repeat(20) };
        await click("Sign & mint");
        expect(mockSign).not.toHaveBeenCalled();
        route.recipient = wallet;
        mockSign.mockRejectedValueOnce(new Error("Cancelled"));
        await click("Sign & mint");
        expect(mockSign).toHaveBeenCalledTimes(1);
        expect(calls).not.toContain("collect");
    } finally {
        dispose();
    }
});
test("closing while signing blocks the relay", async () => {
    const { click, controller, dispose } = render();
    try {
        await click("Check delivery");
        await click("Publish photo to IPFS");
        mockSign.mockImplementationOnce(async () => {
            controller.abort();
            return { signature: "unused" };
        });
        await click("Sign & mint");
        expect(calls).not.toContain("collect");
    } finally {
        dispose();
    }
});
