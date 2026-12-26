/** @jest-environment jsdom */
import React, { act } from "react";
import { utils } from "ethers";
import { mountWallet } from "./WalletPanel";
import { prepareHost } from "../live";
import { typed, type Card } from "./postcard";

const mockSend = jest.fn(),
    mockExternal = jest.fn(),
    mockWallets: any[] = [],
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
    useSendTransaction: () => ({ sendTransaction: mockSend }),
    useWallets: () => ({ wallets: mockWallets }),
}));
jest.mock("viem/chains", () => ({ sepolia: { id: 11155111 } }));
const fixture = new utils.SigningKey(utils.hexZeroPad("0x01", 32));
const issuer = utils.computeAddress(fixture.publicKey),
    wallet = "0x" + "31".repeat(20),
    parent = "0x" + "22".repeat(20),
    hash = utils.id("mock tx");
const capability = {
    appId: "mock",
    issuer,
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
    mockWallets.splice(
        0,
        mockWallets.length,
        { address: wallet, walletClientType: "privy", linked: true },
        {
            address: parent,
            walletClientType: "external",
            chainId: "eip155:11155111",
            linked: true,
            getEthereumProvider: async () => ({ request: mockExternal }),
        }
    );
    mockSend.mockResolvedValue({ hash });
    mockExternal.mockImplementation(
        async ({ method }) =>
            ({
                eth_accounts: [parent],
                eth_chainId: "0xaa36a7",
                eth_sendTransaction: hash,
            }[method])
    );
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
                priceWei: "1000000000000000",
                deadline: Math.floor(Date.now() / 1000) + 120,
            };
        }
        let signature = "";
        if (data.action === "review") {
            const doc = typed(capability.contract, card);
            signature = utils.joinSignature(
                fixture.signDigest(
                    utils._TypedDataEncoder.hash(
                        doc.domain,
                        doc.types,
                        doc.message
                    )
                )
            );
        }
        const rate = "200000000000";
        return {
            ok: true,
            json: async () =>
                ({
                    available: capability,
                    verify: route,
                    starter: {
                        state: "pending",
                        hash,
                        amount: data.amount,
                        balance: "0",
                    },
                    publish: { card, rate },
                    review: { card, rate, signature, gasWei: "12345678" },
                    status: { state: "confirmed", hash },
                }[data.action]),
        };
    }) as any;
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
    expect(root.textContent).not.toContain("Save PNG");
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
test("starter transfer needs a separate click and publication waits for balance confirmation", async () => {
    route.starter = {
        state: "eligible",
        amount: "2000000000000000",
        balance: "0",
    };
    const { root, click, dispose } = render();
    try {
        await click("Check delivery");
        expect(root.textContent).toContain("Get test ETH");
        expect(root.textContent).not.toContain("Publish photo to IPFS");
        expect(calls).toEqual(["verify"]);
        await click("Get test ETH");
        expect(calls).toEqual(["verify", "starter"]);
        expect(root.textContent).toContain("Transfer submitted");
        expect(mockSend).not.toHaveBeenCalled();
        route.starter = { state: "funded", balance: "2000000000000000" };
        await click("Check balance");
        expect(root.textContent).toContain("Publish photo to IPFS");
        expect(calls).toEqual(["verify", "starter", "verify"]);
    } finally {
        dispose();
    }
});
for (const recipient of [wallet, parent]) {
    test(
        "only the final verified recipient pays the exact mint price plus gas: " +
            recipient,
        async () => {
            const { root, click, dispose } = render();
            route.recipient = recipient;
            try {
                await click("Check delivery");
                await click("Publish photo to IPFS");
                await click("Review gas");
                expect(root.textContent).toContain("$1.96");
                expect(root.textContent).toContain("$0.04");
                expect(root.textContent).toContain("0.001 test ETH");
                expect(mockSend).not.toHaveBeenCalled();
                expect(mockExternal).not.toHaveBeenCalled();
                await click("Pay & mint");
                if (recipient === wallet) {
                    expect(mockSend).toHaveBeenCalledWith(
                        expect.objectContaining({
                            to: capability.contract,
                            from: wallet,
                            chainId: 11155111,
                            value: utils.hexlify("0x038d7ea4c68000"),
                        }),
                        expect.objectContaining({
                            address: wallet,
                            sponsor: false,
                            uiOptions: expect.objectContaining({
                                showWalletUIs: true,
                            }),
                        })
                    );
                } else {
                    expect(mockSend).not.toHaveBeenCalled();
                    expect(mockExternal).toHaveBeenCalledWith({
                        method: "eth_sendTransaction",
                        params: [
                            expect.objectContaining({
                                from: parent,
                                to: capability.contract,
                                value: "0x38d7ea4c68000",
                                chainId: "0xaa36a7",
                            }),
                        ],
                    });
                }
                await click("Check transaction");
                expect(root.textContent).toContain("Delivery verified");
                expect(calls).not.toContain("collect");
            } finally {
                dispose();
            }
        }
    );
}
test("reject a changed payer after review", async () => {
    const { click, dispose } = render();
    try {
        await click("Check delivery");
        await click("Publish photo to IPFS");
        await click("Review gas");
        route = { ...route, recipient: parent };
        await click("Pay & mint");
        expect(mockSend).not.toHaveBeenCalled();
        expect(mockExternal).not.toHaveBeenCalled();
    } finally {
        dispose();
    }
});
