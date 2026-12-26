/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { createHash } from "crypto";
import { TextEncoder } from "util";
import { Activity } from "./Activity";
import {
    readActivity,
    recordCashout,
    recordPhoto,
    recordPurchase,
} from "./history";
import {
    beginTransfer,
    readTransfer,
    submitted,
    type TransferRecord,
} from "./journal";
import { walletView } from "./WalletView";
import { mainnetVisit, type MainnetVisit } from "./visit";
import { personalWallet } from "./personal";
import { PHOTO_PRICE, PRICE, type TempoProvider } from "./terms";

const owner = "0x" + "ab".repeat(20);
const other = "0x" + "cd".repeat(20);
const account = "signed-in-id";
const payment = { address: owner, transaction: "0x" + "ef".repeat(32) };
const quote = {
    owner,
    to: other,
    units: 1_123_456n,
    fee: 4n,
    expires: 1700000000,
    memo: "0x" + "12".repeat(32),
};
const initial = ["crypto", "TextEncoder", "IS_REACT_ACT_ENVIRONMENT"].map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const
);

beforeAll(() => {
    // jsdom lacks SubtleCrypto. Keep the same SHA-256 scope derivation.
    const digest = async (_name: string, bytes: Uint8Array) =>
        createHash("sha256").update(bytes).digest();
    Object.defineProperties(globalThis, {
        crypto: {
            configurable: true,
            value: {
                subtle: { digest },
                getRandomValues: (bytes: Uint8Array) => bytes.fill(1),
            },
        },
        TextEncoder: { configurable: true, value: TextEncoder },
        IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    });
});
afterAll(() => {
    for (const [key, descriptor] of initial)
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
});
afterEach(() => {
    Reflect.deleteProperty(navigator, "locks");
    jest.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
});

test("history is private to a signed-in account and Tempo owner, and keeps no provider data", async () => {
    for (const guest of [
        undefined,
        "",
        "guest",
        "guest-1",
        "anonymous",
        "null",
        "undefined",
    ])
        await recordPurchase(guest, payment);
    await recordPurchase(account, {
        ...payment,
        transaction: "0x" + "00".repeat(32),
    });
    expect(localStorage.length).toBe(0);
    const providerPayment = {
        ...payment,
        signature: "secret",
        memo: "secret",
        label: "game input",
    };
    await recordPurchase(account, providerPayment);
    await recordPurchase(account, {
        ...payment,
        transaction: payment.transaction.toUpperCase(),
    });
    const entries = await readActivity(account, owner.toUpperCase());
    expect(entries).toEqual([
        {
            category: "lemonade",
            units: PRICE.toString(),
            transaction: payment.transaction,
            at: expect.any(Number),
        },
    ]);
    expect(await readActivity("another", owner)).toEqual([]);
    expect(await readActivity(account, other)).toEqual([]);
    expect(await readActivity(undefined, owner)).toEqual([]);
    const stored =
        localStorage.key(0) + localStorage.getItem(localStorage.key(0));
    for (const value of [account, owner, "secret", "game input"])
        expect(stored).not.toContain(value);
});

test("a photo has its own row and its own price", async () => {
    await recordPhoto("guest", payment);
    expect(localStorage.length).toBe(0);
    await recordPhoto(account, payment);
    await recordPhoto(account, payment);
    expect(await readActivity(account, owner)).toEqual([
        {
            category: "photo",
            units: PHOTO_PRICE.toString(),
            transaction: payment.transaction,
            at: expect.any(Number),
        },
    ]);
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () =>
        root.render(<Activity account={account} owner={owner} />)
    );
    expect(host.textContent).toContain("Photo");
    expect(host.textContent).toContain("2.00");
    act(() => root.unmount());
    // Nobody can pass one price off as the other's.
    const key = localStorage.key(0);
    const [row] = JSON.parse(localStorage.getItem(key));
    for (const changed of [
        { ...row, category: "lemonade" },
        { ...row, units: PRICE.toString() },
    ]) {
        localStorage.setItem(key, JSON.stringify([changed]));
        expect(await readActivity(account, owner)).toEqual([]);
    }
});

test("retains only the latest twelve distinct receipts", async () => {
    const tx = (n: number) => "0x" + n.toString(16).padStart(64, "0");
    for (let i = 1; i <= 15; i++)
        await recordPurchase(account, { address: owner, transaction: tx(i) });
    const rows = await readActivity(account, owner);
    expect(rows).toHaveLength(12);
    expect(rows[0].transaction).toBe(tx(15));
    expect(rows[11].transaction).toBe(tx(4));
});

test("the visit adds lemonade only when the receipt check succeeds", async () => {
    const provider = {
        once: jest.fn(async () => payment),
        verify: jest.fn(async () => {
            expect(await readActivity(account, owner)).toEqual([]);
            return true;
        }),
        forget: jest.fn(),
    };
    const visit = mainnetVisit(
        async () => provider as unknown as TempoProvider,
        () => true,
        jest.fn(),
        { account }
    );
    try {
        await visit.init();
        visit.suggest({
            request: "lemonade",
            action: "buy",
            product: "lemonade",
            finish: jest.fn(),
        });
        await visit.confirm(false);
        expect(provider.verify).toHaveBeenCalledTimes(1);
        expect(await readActivity(account, owner)).toMatchObject([
            {
                category: "lemonade",
                units: "20000",
                transaction: payment.transaction,
            },
        ]);
        expect(provider.once).toHaveBeenCalledTimes(1);
    } finally {
        visit.dispose();
    }
});

test("oversized, malformed, spoofed or unavailable local history cannot supply UI data or fail a purchase", async () => {
    await recordPurchase(account, payment);
    const key = localStorage.key(0);
    const [good] = await readActivity(account, owner);
    const corrupt = [
        { category: "other" },
        { units: "-1" },
        { units: "20001" },
        { transaction: "javascript:alert(1)" },
        { at: -1 },
        { category: "sweep", units: "100000000" },
        { category: "cashout", units: (1n << 256n).toString() },
        { label: "pretend transaction" },
    ];
    for (const raw of [
        "{",
        " ".repeat(5000),
        JSON.stringify(corrupt.map((change) => ({ ...good, ...change }))),
    ]) {
        localStorage.setItem(key, raw);
        expect(await readActivity(account, owner)).toEqual([]);
    }
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw Error("quota");
    });
    await expect(recordPurchase(account, payment)).resolves.toBeUndefined();
    jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw Error("blocked");
    });
    expect(await readActivity(account, owner)).toEqual([]);
});

test.each([false, true])(
    "only a verified receipt check adds a cash-out (automatic %s)",
    async (auto) => {
        Object.defineProperty(navigator, "locks", {
            configurable: true,
            value: { request: jest.fn() },
        });
        beginTransfer(quote, auto);
        submitted(quote, payment);
        await recordCashout(account, readTransfer(owner));
        const verify = jest
            .fn()
            .mockResolvedValueOnce(false)
            .mockResolvedValueOnce(true);
        const send = jest.fn();
        const wallet = personalWallet({
            account,
            gameVisit: true,
            owner: () => owner,
            available: () => true,
            idle: () => false,
            embedded: () => undefined,
            update: jest.fn(),
            notify: jest.fn(),
            refresh: async () => {},
            run: (_label, _ms, work) => work(new AbortController().signal),
            provider: () =>
                ({ cashout: { verify, send } } as unknown as TempoProvider),
        });
        wallet.activity();
        await expect(wallet.check()).rejects.toThrow("unconfirmed");
        expect(await readActivity(account, owner)).toEqual([]);
        await wallet.check();
        await wallet.check();
        expect(readTransfer(owner).status).toBe("verified");
        expect(await readActivity(account, owner)).toEqual([
            {
                category: auto ? "sweep" : "cashout",
                units: quote.units.toString(),
                transaction: payment.transaction,
                at: expect.any(Number),
            },
        ]);
        expect(send).not.toHaveBeenCalled();
    }
);

test("the device list updates after settlement and never shows a previous visitor's receipts", async () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    const render = async (id?: string) => {
        await act(async () => {
            root.render(<Activity account={id} owner={owner} />);
        });
    };
    try {
        await render(account);
        expect(host.textContent).toBe("");
        await act(async () => {
            await recordPurchase(account, payment);
        });
        expect(host.querySelector("details").open).toBe(false);
        expect(host.querySelector("summary").textContent).toContain(
            "On this device"
        );
        expect(host.textContent).toContain("Cold lemonade");
        expect(host.textContent).toContain("0.02 OUSD");
        expect(host.querySelector("time").dateTime).toBeTruthy();
        const link = host.querySelector("a");
        expect(link.href).toBe(
            "https://explore.tempo.xyz/tx/" + payment.transaction
        );
        expect(link.rel).toContain("noreferrer");
        await render("another");
        expect(host.textContent).toBe("");
        await render(account);
        expect(host.textContent).toContain("Cold lemonade");
        await render();
        expect(host.textContent).toBe("");
    } finally {
        act(() => root.unmount());
    }
});

test("wallet home preserves guest and unsaved transfers while recovery remains separate from history", async () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    const activity = jest.fn();
    const visit = { personal: { activity } } as unknown as MainnetVisit;
    const render = async (
        id: string | undefined,
        status: TransferRecord["status"]
    ) => {
        const record: TransferRecord = {
            quote,
            auto: false,
            status,
            payment,
            started: Date.now(),
        };
        const view = {
            open: true,
            owner,
            account: id,
            receipt: payment.transaction,
            personal: { record },
        };
        const { body } = walletView({
            view,
            visit,
            locked: false,
            value: "",
            change: jest.fn(),
            fund: jest.fn(),
            deadlinePassed: false,
        });
        await act(async () => {
            root.render(<>{body}</>);
        });
    };
    try {
        await render(undefined, "verified");
        expect(host.textContent).toContain("Last transfer");
        expect(host.querySelector("a")).toBeNull();
        await render(account, "verified");
        expect(host.textContent).toContain("Last transfer");
        expect(host.querySelector("a").href).toBe(
            "https://explore.tempo.xyz/tx/" + payment.transaction
        );
        await act(async () => {
            await recordPurchase(account, payment);
        });
        expect(host.textContent).not.toContain("Last transfer");
        expect(host.textContent).toContain("Cold lemonade");
        expect(host.querySelectorAll("a")).toHaveLength(1);
        for (const status of ["pending", "sending"] as const) {
            await render(account, status);
            const button = Array.from(host.querySelectorAll("button")).find(
                (element) => element.textContent.includes("Check transfer")
            );
            expect(button.closest("details")).toBeNull();
            button.click();
        }
        expect(activity).toHaveBeenCalledTimes(2);
        await render(undefined, "verified");
        expect(host.textContent).not.toContain("Cold lemonade");
        expect(host.textContent).toContain("Last transfer");
    } finally {
        act(() => root.unmount());
    }
});
