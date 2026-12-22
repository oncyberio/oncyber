/** @jest-environment jsdom */
import { act } from "react";
import { connectEmbedded } from "./EmbeddedTempo";
import { sendEmbedded } from "./embeddedPayment";
import type { EmbeddedTempo } from "../../mainnet/embedded";

const owner = "0x" + "12".repeat(20),
    account = "0x" + "34".repeat(20),
    memo = "0x" + "ab".repeat(32);
const app = { account, appId: "live", method: "wallet" };
const subject = "did:privy:buyer";
const verified = {
    ...app,
    subject,
    needs: "ready",
    walletId: "key",
    wallet: owner,
};
const mockLogin = jest.fn();
const mockLoginOptions = jest.fn();
const mockSync = jest.fn();
const mockAuthenticated = jest.fn();
const mockCreate = jest.fn(),
    mockSign = jest.fn(),
    mockFund = jest.fn(),
    mockDisconnect = jest.fn(),
    mockPost = jest.fn();
let mockWallets: {
    linked: boolean;
    address: string;
    walletClientType: string;
}[] = [];
jest.mock("@env", () => ({
    nodeEnv: { TEMPO_MAINNET: true, TEMPO_EMBEDDED: true },
}));
jest.mock("../../mainnet/terms", () => ({
    ...jest.requireActual("../../mainnet/terms"),
    ORIGIN: globalThis.location.origin,
}));
jest.mock("viem/chains", () => ({ tempo: { id: 4217 } }), { virtual: true });
jest.mock("./embeddedPayment", () => ({
    embeddedTerms: (_owner, request) => ({
        memo: typeof request === "string" ? request : request.memo,
        expires: Math.floor(Date.now() / 1000) + 25,
    }),
    sendEmbedded: jest.fn(),
}));
jest.mock(
    "@privy-io/react-auth",
    () => ({
        PrivyProvider: ({ children, config }) => {
            expect(config.embeddedWallets.ethereum.createOnLogin).toBe("off");
            expect(config.embeddedWallets.solana.createOnLogin).toBe("off");
            expect(config.defaultChain.id).toBe(4217);
            return children;
        },
        usePrivy: () => ({
            ready: true,
            authenticated: mockAuthenticated(),
            user: { id: "did:privy:buyer" },
            getAccessToken: async () => "example",
        }),
        useLogin: (options) => {
            mockLoginOptions(options);
            return { login: mockLogin };
        },
        useSubscribeToJwtAuthWithFlag: (options) => mockSync(options),
        useWallets: () => ({ ready: true, wallets: mockWallets }),
        useCreateWallet: () => ({ createWallet: mockCreate }),
        useAddFunds: () => ({ addFunds: mockFund }),
    }),
    { virtual: true }
);
jest.mock(
    "@privy-io/react-auth/tempo",
    () => ({
        useSignTransaction: () => ({ signTransaction: mockSign }),
    }),
    { virtual: true }
);
const previous = globalThis.fetch;
let lifetime: AbortController;
const response = (data: unknown) => ({ ok: true, json: async () => data });
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    jest.resetAllMocks();
    mockSync.mockReturnValue({ state: { status: "not-enabled" } });
    mockAuthenticated.mockReturnValue(true);
    lifetime = new AbortController();
    mockWallets = [
        { linked: true, address: account, walletClientType: "metamask" },
        { linked: true, address: owner, walletClientType: "privy" },
    ];
    mockPost
        .mockResolvedValueOnce(response(app))
        .mockResolvedValue(response(verified));
    globalThis.fetch = mockPost;
    (sendEmbedded as jest.Mock).mockImplementation(
        async (transfer, check, sign) => {
            check();
            await sign({ type: 118 });
            check();
            return { address: owner, transaction: transfer.memo };
        }
    );
    mockSign.mockResolvedValue({ signedTransaction: "0x76" });
});
afterEach(async () => {
    await act(async () => {
        lifetime.abort();
    });
    globalThis.fetch = previous;
});
async function start() {
    let result: Promise<EmbeddedTempo>;
    await act(async () => {
        result = connectEmbedded(account, lifetime.signal, mockDisconnect);
        result.catch(() => {});
    });
    return result;
}
test("only creates on a verified commerce choice and revalidates the exact signer", async () => {
    mockPost.mockResolvedValueOnce(
        response({ ...app, subject, needs: "create" })
    );
    mockCreate.mockResolvedValue({ address: owner });
    const payer = await start();
    expect(payer.address).toBe(owner);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockSign).not.toHaveBeenCalled();
    await payer.once(memo, lifetime.signal);
    expect(mockSign).toHaveBeenCalledWith({
        wallet: mockWallets[1],
        transaction: { type: 118 },
    });
    await expect(payer.once(memo, lifetime.signal)).rejects.toThrow("expired");
    expect(mockSign).toHaveBeenCalledTimes(1);
    expect(mockDisconnect).not.toHaveBeenCalled();
});
test("an external login wallet cannot replace the verified signer", async () => {
    mockWallets.pop();
    await expect(start()).rejects.toThrow();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockSign).not.toHaveBeenCalled();
});
test("wallet rebinding during signing stops broadcast and disconnects", async () => {
    const payer = await start();
    mockPost
        .mockResolvedValueOnce(response(verified))
        .mockResolvedValueOnce(response({ ...verified, walletId: "other" }));
    await act(async () => {
        await expect(payer.once(memo, lifetime.signal)).rejects.toThrow(
            "account"
        );
    });
    expect(mockSign).toHaveBeenCalledTimes(1);
    expect(mockDisconnect).toHaveBeenCalledTimes(1);
});
test("cancellation cannot dispatch a pending payment", async () => {
    const payer = await start();
    const abort = new AbortController();
    abort.abort();
    await expect(payer.once(memo, abort.signal)).rejects.toThrow();
    expect(mockSign).not.toHaveBeenCalled();
});

describe("Privy funding", () => {
    const original = Object.getOwnPropertyDescriptor(
        navigator,
        "userActivation"
    );
    const activation = { isActive: true };

    beforeEach(() => {
        activation.isActive = true;
        Object.defineProperty(navigator, "userActivation", {
            configurable: true,
            value: activation,
        });
        mockFund.mockResolvedValue({ method: "fiat", status: "submitted" });
    });
    afterEach(() => {
        if (original)
            Object.defineProperty(navigator, "userActivation", original);
        else Reflect.deleteProperty(navigator, "userActivation");
    });

    test("only opens on request, targeting the verified Tempo OUSD wallet, without purchasing", async () => {
        const payer = await start();
        expect(mockFund).not.toHaveBeenCalled();
        expect(mockCreate).not.toHaveBeenCalled();
        await expect(payer.addFunds(lifetime.signal)).resolves.toBeUndefined();
        expect(mockFund).toHaveBeenCalledTimes(1);
        expect(mockFund).toHaveBeenCalledWith({
            destination: {
                address: owner,
                chain: "eip155:4217",
                asset: "0x20c0000000000000000000006a37DA5C996874BE",
            },
            crypto: {},
            fiat: { environment: "production" },
        });
        expect(mockPost).toHaveBeenCalledTimes(4);
        expect(mockSign).not.toHaveBeenCalled();
        expect(sendEmbedded).not.toHaveBeenCalled();
    });

    test("requires an active user gesture and a live funding attempt", async () => {
        const payer = await start();
        activation.isActive = false;
        await expect(payer.addFunds(lifetime.signal)).rejects.toThrow(
            "unavailable"
        );
        activation.isActive = true;
        const request = new AbortController();
        request.abort();
        await expect(payer.addFunds(request.signal)).rejects.toThrow(
            "unavailable"
        );
        mockPost.mockImplementationOnce(async () => {
            activation.isActive = false;
            return response(verified);
        });
        await expect(payer.addFunds(lifetime.signal)).rejects.toThrow(
            "unavailable"
        );
        expect(mockFund).not.toHaveBeenCalled();
        expect(mockDisconnect).not.toHaveBeenCalled();
    });

    test.each(["before", "after"])(
        "rechecks the account %s the provider, closing on change",
        async (when) => {
            const payer = await start();
            if (when === "after")
                mockPost.mockResolvedValueOnce(response(verified));
            mockPost.mockResolvedValueOnce(
                response({ ...verified, walletId: "other" })
            );
            await act(async () => {
                await expect(payer.addFunds(lifetime.signal)).rejects.toThrow(
                    "account"
                );
            });
            expect(mockFund).toHaveBeenCalledTimes(when === "before" ? 0 : 1);
            expect(mockDisconnect).toHaveBeenCalledTimes(1);
            expect(mockSign).not.toHaveBeenCalled();
        }
    );

    test("provider refusal leaves the verified address and manual deposit path available", async () => {
        const payer = await start();
        mockFund.mockRejectedValueOnce(Error("UNSUPPORTED_ROUTE"));
        await expect(payer.addFunds(lifetime.signal)).rejects.toThrow(
            "funding"
        );
        expect(mockDisconnect).not.toHaveBeenCalled();
        expect(mockFund).toHaveBeenCalledTimes(1);
        expect(payer.address).toBe(owner);
        expect(mockSign).not.toHaveBeenCalled();
        await expect(payer.addFunds(lifetime.signal)).resolves.toBeUndefined();
    });

    test("no second request or payment can start while funding, and abort closes the session", async () => {
        const payer = await start();
        const abort = new AbortController();
        let open: () => void;
        const shown = new Promise<void>((resolve) => {
            open = resolve;
        });
        let finish: () => void;
        mockFund.mockImplementationOnce(
            () =>
                new Promise<void>((resolve) => {
                    finish = resolve;
                    open();
                })
        );
        const pending = payer.addFunds(abort.signal);
        await shown;
        await expect(payer.addFunds(lifetime.signal)).rejects.toThrow(
            "unavailable"
        );
        await expect(payer.once(memo, lifetime.signal)).rejects.toThrow(
            "unavailable"
        );
        await act(async () => {
            abort.abort();
            finish();
            await expect(pending).rejects.toThrow("account");
        });
        expect(mockDisconnect).toHaveBeenCalledTimes(1);
        expect(mockSign).not.toHaveBeenCalled();
        expect(mockFund).toHaveBeenCalledTimes(1);
    });
});

describe("temporary wallet sign-in link", () => {
    const preview = { ...app, previewLogin: true };
    const ready = { ...verified, previewLogin: true };
    const requests = () =>
        mockPost.mock.calls.map(([, init]) => JSON.parse(init.body));
    beforeEach(() => {
        window.history.replaceState(
            null,
            "",
            "/games/luna-luna-1987?privyTest=1"
        );
        mockPost
            .mockReset()
            .mockResolvedValueOnce(response(preview))
            .mockResolvedValue(response(ready));
    });
    afterEach(() => window.history.replaceState(null, "", "/"));

    test("no cached session prompts once, verifies, and creates only on demand", async () => {
        const signer = mockWallets.pop();
        mockAuthenticated.mockReturnValue(false);
        mockPost.mockResolvedValueOnce(
            response({ ...preview, subject, needs: "create" })
        );
        mockCreate.mockImplementation(async () => {
            mockWallets.push(signer);
            return { address: owner };
        });
        let rerender: () => void;
        mockSync.mockImplementation(() => {
            const [, render] = require("react").useReducer((n) => n + 1, 0);
            rerender = render;
            return { state: { status: "not-enabled" } };
        });
        let pending: Promise<EmbeddedTempo>;
        await act(async () => {
            pending = connectEmbedded(account, lifetime.signal, mockDisconnect);
        });
        await act(async () => {
            rerender();
        });
        expect(mockLogin).toHaveBeenCalledTimes(1);
        expect(mockLogin).toHaveBeenCalledWith({ loginMethods: ["wallet"] });
        expect(mockSync).toHaveBeenCalledWith(
            expect.objectContaining({ enabled: false })
        );
        expect(requests()).toEqual([
            { action: "available", previewLogin: true },
        ]);
        expect(mockCreate).not.toHaveBeenCalled();
        await act(async () => {
            mockAuthenticated.mockReturnValue(true);
            rerender();
        });
        expect((await pending).address).toBe(owner);
        expect(requests().slice(1)).toEqual(
            Array(2).fill({
                action: "verify",
                token: "example",
                previewLogin: true,
            })
        );
        expect(mockCreate).toHaveBeenCalledTimes(1);
        expect(mockFund).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
    });

    test("a matching session skips login and rechecks the same mode for signing", async () => {
        const payer = await start();
        expect(mockLogin).not.toHaveBeenCalled();
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
        await payer.once(memo, lifetime.signal);
        expect(requests().slice(1)).toEqual(
            Array(3).fill({
                action: "verify",
                token: "example",
                previewLogin: true,
            })
        );
        expect(mockSign).toHaveBeenCalledTimes(1);
    });

    test("cancel closes the provider without provisioning or retry", async () => {
        mockAuthenticated.mockReturnValue(false);
        mockLogin.mockImplementation(() =>
            mockLoginOptions.mock.calls[0][0].onError("USER_EXITED_AUTH_FLOW")
        );
        await expect(start()).rejects.toThrow("preview-cancelled");
        expect(document.body.children).toHaveLength(0);
        expect(mockPost).toHaveBeenCalledTimes(1);
        expect(mockLogin).toHaveBeenCalledTimes(1);
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
    });

    test.each([
        ["preview-mismatch", "preview-mismatch"],
        ["preview-session", "preview-session"],
        ["preview-signer", "preview-signer"],
        ["preview-owner", "preview-owner"],
        ["preview-policy", "preview-policy"],
        ["preview-multiple", "preview-multiple"],
        ["preview-upgrade", "preview-upgrade"],
        ["preview-provider", "preview-provider"],
        ["preview-credentials", "preview-credentials"],
        ["unsafe provider error", "preview-verify"],
        [null, "preview-verify"],
    ])(
        "verification failure %s does not create a wallet or guess a mismatch",
        async (issue, expected) => {
            mockPost.mockResolvedValueOnce({
                ok: false,
                status: 403,
                json: async () => (issue ? { issue } : null),
            });
            await expect(start()).rejects.toThrow(expected);
            expect(mockPost).toHaveBeenCalledTimes(2);
            expect(mockLogin).not.toHaveBeenCalled();
            expect(mockCreate).not.toHaveBeenCalled();
            expect(mockSign).not.toHaveBeenCalled();
        }
    );

    test("a new wallet waits for its verified link without a second create", async () => {
        const signer = mockWallets.pop();
        mockCreate.mockImplementation(async () => {
            mockWallets.push(signer);
            return { address: owner };
        });
        const empty = response({ ...preview, subject, needs: "create" });
        mockPost.mockResolvedValueOnce(empty).mockResolvedValueOnce(empty);
        const payer = await start();
        expect(payer.address).toBe(owner);
        expect(mockCreate).toHaveBeenCalledTimes(1);
        expect(mockPost).toHaveBeenCalledTimes(4);
        expect(mockSign).not.toHaveBeenCalled();
    });

    test("waits for an existing wallet instead of creating another", async () => {
        mockPost.mockResolvedValueOnce(
            response({ ...preview, subject, needs: "create" })
        );
        expect((await start()).address).toBe(owner);
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockPost).toHaveBeenCalledTimes(3);
    });

    test("a wallet upgrade cannot start a second wallet even if the client list is empty", async () => {
        mockWallets.pop();
        mockPost
            .mockResolvedValueOnce({
                ok: false,
                status: 403,
                json: async () => ({ issue: "preview-migration" }),
            })
            .mockResolvedValue(
                response({ ...preview, subject, needs: "create" })
            );
        await expect(start()).rejects.toThrow("preview-sync");
        expect(mockPost).toHaveBeenCalledTimes(4);
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
    });

    test.each(["preview-proof", "preview-migration"])(
        "a lagging server read can recover from %s",
        async (issue) => {
            mockPost.mockResolvedValueOnce({
                ok: false,
                status: 403,
                json: async () => ({ issue }),
            });
            expect((await start()).address).toBe(owner);
            expect(mockLogin).not.toHaveBeenCalled();
            expect(mockPost).toHaveBeenCalledTimes(3);
        }
    );

    test.each([
        app,
        { ...preview, method: "google" },
        { ...preview, oncyberSession: true },
    ])("an inconsistent server mode never starts login %#", async (reply) => {
        mockAuthenticated.mockReturnValue(false);
        mockPost.mockReset().mockResolvedValueOnce(response(reply));
        await expect(start()).rejects.toThrow("account");
        expect(mockLogin).not.toHaveBeenCalled();
        expect(mockCreate).not.toHaveBeenCalled();
    });
});

test.each(["google", "wallet"])(
    "no JWT configuration or cached %s session never opens another login",
    async (method) => {
        mockAuthenticated.mockReturnValue(false);
        mockPost
            .mockReset()
            .mockResolvedValueOnce(response({ ...app, method }));
        await expect(start()).rejects.toThrow("wallet-setup");
        expect(mockPost).toHaveBeenCalledTimes(1);
        expect(mockLogin).not.toHaveBeenCalled();
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockFund).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
        expect(document.body.children).toHaveLength(0);
    }
);

test("a conflict during session exchange cannot replace an existing game wallet", async () => {
    mockPost
        .mockReset()
        .mockResolvedValueOnce(response({ ...app, oncyberSession: true }))
        .mockResolvedValueOnce({ ok: false, status: 409 });
    await expect(start()).rejects.toThrow("wallet-link");
    expect(mockSync).not.toHaveBeenCalled();
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(mockLogin).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockSign).not.toHaveBeenCalled();
});

test("completed sync without authentication ends promptly even with a stale wallet list", async () => {
    mockPost
        .mockReset()
        .mockResolvedValueOnce(response({ ...app, oncyberSession: true }))
        .mockResolvedValueOnce(
            response({ ...app, oncyberSession: true, jwt: "short-lived" })
        );
    mockAuthenticated.mockReturnValue(false);
    mockSync.mockReturnValue({ state: { status: "done" } });
    await expect(start()).rejects.toThrow("account");
    expect(mockLogin).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockPost).toHaveBeenCalledTimes(2);
});

test("a returning player waits for the attested signer when wallets lag behind sync", async () => {
    mockPost
        .mockReset()
        .mockResolvedValueOnce(response({ ...app, oncyberSession: true }))
        .mockResolvedValueOnce(
            response({ ...app, oncyberSession: true, jwt: "short-lived" })
        )
        .mockResolvedValue(response({ ...verified, oncyberSession: true }));
    let publish: () => void;
    const expected = mockWallets;
    mockWallets = [
        expected[0],
        { ...expected[1], address: "0x" + "99".repeat(20) },
    ];
    mockSync.mockImplementation(() => {
        const [, render] = require("react").useState(false);
        publish = () => {
            mockWallets = expected;
            render(true);
        };
        return { state: { status: "done" } };
    });
    let pending: Promise<EmbeddedTempo>;
    await act(async () => {
        pending = connectEmbedded(account, lifetime.signal, mockDisconnect);
        pending.catch(() => {});
    });
    expect(mockPost).toHaveBeenCalledTimes(3);
    await act(async () => {
        publish();
    });
    await expect(pending).resolves.toMatchObject({ address: owner });
    expect(mockLogin).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockSign).not.toHaveBeenCalled();
});

test("session sync waits for Oncyber and never launches Privy login or an external wallet", async () => {
    const sessionApp = { ...app, oncyberSession: true };
    mockPost
        .mockReset()
        .mockResolvedValueOnce(response(sessionApp))
        .mockResolvedValueOnce(response({ ...sessionApp, jwt: "short-lived" }))
        .mockResolvedValue(response({ ...verified, oncyberSession: true }));
    let synced = false;
    mockAuthenticated.mockImplementation(() => synced);
    mockSync.mockImplementation(({ enabled, getExternalJwt }) => {
        const React = require("react");
        const [status, setStatus] = React.useState("loading");
        React.useEffect(() => {
            if (!enabled) return;
            void getExternalJwt().then((token) => {
                synced = token === "short-lived";
                setStatus("done");
            });
        }, []);
        return { state: { status } };
    });
    const payer = await start();
    expect(payer.address).toBe(owner);
    expect(mockLogin).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockSign).not.toHaveBeenCalled();
    expect(mockPost.mock.calls.map(([, req]) => JSON.parse(req.body))).toEqual([
        { action: "available" },
        { action: "session", account, appId: app.appId },
        { action: "verify", token: "example" },
    ]);
});
test("failed Oncyber sync cannot use a cached Privy account or open another login", async () => {
    mockPost
        .mockReset()
        .mockResolvedValueOnce(response({ ...app, oncyberSession: true }))
        .mockResolvedValueOnce(
            response({ ...app, oncyberSession: true, jwt: "short-lived" })
        );
    mockSync.mockReturnValue({ state: { status: "error" } });
    await expect(start()).rejects.toThrow("account");
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(mockLogin).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockSign).not.toHaveBeenCalled();
});
