/** @jest-environment jsdom */
import { act } from "react";
import { connectEmbedded } from "./EmbeddedTempo";
import { sendEmbedded } from "./embeddedPayment";
import type { EmbeddedTempo } from "../../mainnet/embedded";

const owner = "0x" + "12".repeat(20),
    account = "0x" + "34".repeat(20),
    memo = "0x" + "ab".repeat(32);
const app = { account, appId: "live", method: "wallet", oncyberSession: true };
const session = { ...app, jwt: "short-lived" };
const subject = "did:privy:buyer";
const verified = {
    ...app,
    subject,
    needs: "ready",
    walletId: "key",
    wallet: owner,
};
const mockSync = jest.fn();
const mockAccessToken = jest.fn();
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
            expect(config.loginMethods).toBeUndefined();
            return children;
        },
        usePrivy: () => ({
            ready: true,
            authenticated: mockAuthenticated(),
            user: { id: "did:privy:buyer" },
            getAccessToken: mockAccessToken,
        }),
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
    mockSync.mockReturnValue({ state: { status: "done" } });
    mockAuthenticated.mockReturnValue(true);
    mockAccessToken.mockResolvedValue("example");
    lifetime = new AbortController();
    mockWallets = [
        { linked: true, address: account, walletClientType: "metamask" },
        { linked: true, address: owner, walletClientType: "privy" },
    ];
    mockPost
        .mockResolvedValueOnce(response(app))
        .mockResolvedValueOnce(response(session))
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
    const signer = mockWallets.pop();
    mockPost.mockResolvedValueOnce(
        response({ ...app, subject, needs: "create" })
    );
    mockCreate.mockImplementation(async () => {
        mockWallets.push(signer);
        return { address: owner };
    });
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
test.each(["external", "ambiguous"])(
    "an %s wallet cannot replace the verified signer",
    async (kind) => {
        if (kind === "external") mockWallets.pop();
        else
            mockWallets.push({
                ...mockWallets[1],
                address: "0x" + "99".repeat(20),
            });
        jest.useFakeTimers("legacy");
        try {
            let pending: Promise<EmbeddedTempo>;
            await act(async () => {
                pending = connectEmbedded(
                    account,
                    lifetime.signal,
                    mockDisconnect
                );
                pending.catch(() => {});
            });
            await act(async () => {
                jest.advanceTimersByTime(5100);
                await expect(pending).rejects.toThrow("preview-sync");
            });
            expect(mockCreate).not.toHaveBeenCalled();
            expect(mockSign).not.toHaveBeenCalled();
        } finally {
            jest.useRealTimers();
        }
    }
);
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

test("an expired visit cannot sign after the wallet identity check", async () => {
    const payer = await start();
    let allowed = true;
    mockPost.mockImplementationOnce(async () => {
        allowed = false;
        return response(verified);
    });
    await expect(
        payer.once(memo, lifetime.signal, undefined, () => allowed)
    ).rejects.toThrow("expired");
    expect(mockSign).not.toHaveBeenCalled();
});

test("losing permission during signing stops the send before broadcast", async () => {
    const payer = await start();
    const submitted = jest.fn();
    let allowed = true;
    mockSign.mockImplementationOnce(async () => {
        allowed = false;
        return { signedTransaction: "0x76" };
    });
    await expect(
        payer.once(memo, lifetime.signal, submitted, () => allowed)
    ).rejects.toThrow("expired");
    expect(mockSign).toHaveBeenCalledTimes(1);
    expect(submitted).not.toHaveBeenCalled();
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
        expect(mockPost).toHaveBeenCalledTimes(5);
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

describe("Oncyber-only game wallet sessions", () => {
    test.each([
        "preview-session",
        "preview-signer",
        "preview-owner",
        "preview-policy",
        "preview-multiple",
        "preview-upgrade",
        "preview-jwt",
        "preview-config",
        "preview-provider",
        "preview-credentials",
        "unsafe provider error",
        null,
    ])("verification failure %s never provisions a wallet", async (issue) => {
        mockPost.mockResolvedValueOnce({
            ok: false,
            status: 403,
            json: async () => (issue ? { issue } : null),
        });
        await expect(start()).rejects.toThrow(
            !issue || issue === "unsafe provider error"
                ? "preview-verify"
                : issue
        );
        expect(mockPost).toHaveBeenCalledTimes(3);
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
    });
    test.each([
        "preview-upgrade",
        "preview-jwt",
        "preview-config",
        "preview-credentials",
    ])(
        "%s is actionable before mounting Privy on both setup requests",
        async (issue) => {
            for (const stage of ["available", "session"]) {
                mockPost.mockReset();
                if (stage === "session")
                    mockPost.mockResolvedValueOnce(response(app));
                mockPost.mockResolvedValueOnce({
                    ok: false,
                    status: 503,
                    json: async () => ({ issue }),
                });
                await expect(start()).rejects.toThrow(issue);
                expect(mockSync).not.toHaveBeenCalled();
                expect(mockCreate).not.toHaveBeenCalled();
            }
        }
    );
    test("missing server config stops before loading the SDK", async () => {
        mockPost.mockReset().mockResolvedValueOnce({
            ok: false,
            status: 404,
            json: async () => {
                throw Error("no body");
            },
        });
        await expect(start()).rejects.toThrow("wallet-setup");
        expect(mockSync).not.toHaveBeenCalled();
        expect(mockCreate).not.toHaveBeenCalled();
    });
    test.each([
        { account: owner },
        { appId: "another" },
        { method: "google" },
        { oncyberSession: undefined },
        { jwt: "" },
    ])("rejects a changed or incomplete JWT exchange %#", async (patch) => {
        mockPost
            .mockReset()
            .mockResolvedValueOnce(response(app))
            .mockResolvedValueOnce(response({ ...session, ...patch }));
        await expect(start()).rejects.toThrow("account");
        expect(mockSync).not.toHaveBeenCalled();
        expect(mockCreate).not.toHaveBeenCalled();
    });
    test.each([
        { account: owner },
        { appId: "another" },
        { subject: "did:privy:other" },
        { method: "google" },
        { oncyberSession: false },
    ])("never uses a changed identity after JWT sync %#", async (patch) => {
        mockPost.mockResolvedValueOnce(response({ ...verified, ...patch }));
        await expect(start()).rejects.toThrow("account");
        expect(mockAccessToken).toHaveBeenCalledTimes(1);
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
    });
    test("a new wallet waits for its verified link without a second create", async () => {
        const signer = mockWallets.pop();
        mockCreate.mockImplementation(async () => {
            mockWallets.push(signer);
            return { address: owner };
        });
        const empty = response({ ...app, subject, needs: "create" });
        mockPost.mockResolvedValueOnce(empty).mockResolvedValueOnce(empty);
        const payer = await start();
        expect(payer.address).toBe(owner);
        expect(mockCreate).toHaveBeenCalledTimes(1);
        expect(mockPost).toHaveBeenCalledTimes(5);
        expect(mockSign).not.toHaveBeenCalled();
    });

    test("waits for an existing wallet instead of creating another", async () => {
        mockPost.mockResolvedValueOnce(
            response({ ...app, subject, needs: "create" })
        );
        expect((await start()).address).toBe(owner);
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockPost).toHaveBeenCalledTimes(4);
    });

    test("a signer arriving during verification blocks a stale create response", async () => {
        const signer = mockWallets.pop();
        mockPost.mockImplementationOnce(async () => {
            mockWallets.push(signer);
            return response({ ...app, subject, needs: "create" });
        });
        expect((await start()).address).toBe(owner);
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockPost).toHaveBeenCalledTimes(4);
    });

    test("a wallet upgrade cannot start a second wallet even if the client list is empty", async () => {
        mockWallets.pop();
        mockPost
            .mockResolvedValueOnce({
                ok: false,
                status: 403,
                json: async () => ({ issue: "preview-migration" }),
            })
            .mockResolvedValue(response({ ...app, subject, needs: "create" }));
        let pending: Promise<EmbeddedTempo>;
        await act(async () => {
            pending = connectEmbedded(account, lifetime.signal, mockDisconnect);
        });
        await act(async () => {
            await expect(pending).rejects.toThrow("preview-sync");
        });
        expect(mockPost).toHaveBeenCalledTimes(5);
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
    });

    test.each(["preview-sync", "preview-migration"])(
        "a lagging server read can recover from %s",
        async (issue) => {
            mockPost.mockResolvedValueOnce({
                ok: false,
                status: 403,
                json: async () => ({ issue }),
            });
            expect((await start()).address).toBe(owner);
            expect(mockPost).toHaveBeenCalledTimes(4);
        }
    );
});
test.each(["google", "wallet"])(
    "a cached %s session cannot replace missing JWT configuration",
    async (method) => {
        mockPost
            .mockReset()
            .mockResolvedValueOnce(
                response({ ...app, method, oncyberSession: undefined })
            );
        await expect(start()).rejects.toThrow("wallet-setup");
        expect(mockPost).toHaveBeenCalledTimes(1);
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockFund).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
        expect(document.body.children).toHaveLength(0);
    }
);

test("a conflict during session exchange cannot replace an existing game wallet", async () => {
    mockPost
        .mockReset()
        .mockResolvedValueOnce(response(app))
        .mockResolvedValueOnce({ ok: false, status: 409 });
    await expect(start()).rejects.toThrow("wallet-link");
    expect(mockSync).not.toHaveBeenCalled();
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockSign).not.toHaveBeenCalled();
});

test("completed sync without authentication ends promptly even with a stale wallet list", async () => {
    mockAuthenticated.mockReturnValue(false);
    await expect(start()).rejects.toThrow("preview-session");
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockPost).toHaveBeenCalledTimes(2);
});

test("a returning player waits for the attested signer when wallets lag behind sync", async () => {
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
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockSign).not.toHaveBeenCalled();
});

test("session sync waits for Oncyber and never launches Privy login or an external wallet", async () => {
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
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockSign).not.toHaveBeenCalled();
    expect(mockPost.mock.calls.map(([, req]) => JSON.parse(req.body))).toEqual([
        { action: "available" },
        { action: "session", account, appId: app.appId },
        { action: "verify", token: "example" },
    ]);
});
const missingProvider = "App does not have a configured external auth provider";
test.each([
    [{ status: "not-enabled" }, "preview-jwt-disabled"],
    [{ status: "error", error: null }, "preview-jwt"],
    [
        {
            status: "error",
            error: {
                status: 401,
                privyErrorCode: "invalid_data",
                data: { error: missingProvider },
            },
        },
        "preview-jwt-disabled",
    ],
    [{ status: "error", error: { status: 429 } }, "preview-jwt-rate"],
] as const)(
    "sync failure %j never falls back to a cached Privy account",
    async (state, issue) => {
        mockSync.mockReturnValue({ state });
        await expect(start()).rejects.toMatchObject({ message: issue });
        expect(mockPost).toHaveBeenCalledTimes(2);
        expect(mockAccessToken).not.toHaveBeenCalled();
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
    }
);
test.each([
    [{ message: missingProvider + ".", status: 401 }, "preview-jwt-disabled"],
    [{ data: { message: missingProvider } }, "preview-jwt-disabled"],
    [{ message: missingProvider + ". private details" }, "preview-jwt"],
    [
        { privyErrorCode: "private code", data: { error: "private" } },
        "preview-jwt",
    ],
    [{ privyErrorCode: "missing_or_invalid_token" }, "preview-jwt-token"],
    [{ privyErrorCode: "invalid_origin", status: 403 }, "preview-jwt-origin"],
    [{ privyErrorCode: "session_storage_unavailable" }, "preview-jwt-storage"],
    [{ privyErrorCode: "client_request_timeout" }, "preview-jwt-network"],
    [{ status: null }, "preview-jwt-network"],
    [{ status: 503 }, "preview-jwt-network"],
    [{ code: "allowlist_rejected" }, "preview-jwt-access"],
    [{ code: "too_many_requests" }, "preview-jwt-rate"],
] as const)(
    "SDK error %j returns only a safe reason",
    async (fields, issue) => {
        mockSync.mockImplementation(({ onError }) => {
            require("react").useEffect(() => {
                onError(Object.assign(Error("private SDK error"), fields));
            }, []);
            return { state: { status: "loading" } };
        });
        await expect(start()).rejects.toMatchObject({ message: issue });
        expect(mockPost).toHaveBeenCalledTimes(2);
        expect(mockAccessToken).not.toHaveBeenCalled();
        expect(mockCreate).not.toHaveBeenCalled();
        expect(mockSign).not.toHaveBeenCalled();
    }
);
