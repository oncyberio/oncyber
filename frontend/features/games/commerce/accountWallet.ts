import { useEffect, useState } from "react";
import { nodeEnv } from "@env";
import { isTrustedContentHostWindow } from "@features/content-host/security";
import { ORIGIN } from "./mainnet/terms";
import { balanceText } from "./mainnet/display";
import stand from "./lemonade.json";

type Payer = {
    address: string;
    external: boolean;
    privy?: boolean;
    cents: number | null;
};
type Preview = {
    key: string;
    payer?: Payer | null;
    amount?: string;
    spendable?: string;
    checkedAt?: number;
    failed?: boolean;
};
const signal = "oc.tempo.balance";

// Direct park visits reuse the active controller. No order or provider
// crosses this boundary. Pages without the game have a manage-only panel.
let counter: { account: string; open: () => void } | undefined;
export function registerCounter(account: string, open: () => void) {
    const current = { account, open };
    counter = current;
    return () => {
        if (counter === current) counter = undefined;
    };
}
export function manageAtCounter(account: string) {
    if (counter?.account !== account) return false;
    counter.open();
    return true;
}

// Invalidate a preview after checkout. Same-origin lobby frames and other
// tabs hear the storage change. No account, address or amount in the signal.
export function balanceChanged() {
    window.dispatchEvent(new Event(signal));
    try {
        localStorage.setItem(signal, String(Date.now()));
    } catch {}
}

// A profile read only uses the Oncyber session. It must never initialize
// the signing SDK, prompt for login or provision an embedded wallet.
async function mainnetBalance(account: string, signal: AbortSignal) {
    const response = await fetch("/api/commerce/embedded", {
        method: "POST",
        mode: "same-origin",
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-OC-Embedded": "1" },
        body: JSON.stringify({
            action: "balance",
            account,
        }),
        signal,
    });
    if (!response.ok) throw Error("balance");
    const data = await response.json();
    if (data?.account !== account) throw Error("balance");
    if (
        data.setupRequired === true &&
        data.spendableUnits === "0" &&
        data.units === undefined
    )
        return {
            key: account,
            spendable: "$" + balanceText(BigInt(data.spendableUnits)),
        };
    if (
        data.setupRequired !== undefined ||
        typeof data.units !== "string" ||
        !/^(0|[1-9]\d{0,77})$/.test(data.units)
    )
        throw Error("balance");
    const units = BigInt(data.units);
    if (units >= 1n << 256n) throw Error("balance");
    return { key: account, amount: "$" + balanceText(units) };
}

export function useAccountWallet(account: string | undefined, open: boolean) {
    const [state, setState] = useState<Preview>();
    const [revision, refresh] = useState(0);
    const [checking, setChecking] = useState(false);
    const mainnet = !!nodeEnv.TEMPO_MAINNET;
    const enabled =
        !!account &&
        nodeEnv.GAME_COMMERCE &&
        isTrustedContentHostWindow() &&
        (!mainnet ||
            (typeof location !== "undefined" && location.origin === ORIGIN));
    const key = account;
    useEffect(() => {
        if (!enabled) return;
        const invalidate = () => refresh((n) => n + 1);
        const storage = (e: StorageEvent) => {
            if (e.key === signal || !e.key) invalidate();
        };
        window.addEventListener(signal, invalidate);
        window.addEventListener("storage", storage);
        return () => {
            window.removeEventListener(signal, invalidate);
            window.removeEventListener("storage", storage);
        };
    }, [enabled]);
    useEffect(() => {
        if (!enabled) {
            setState(undefined);
            setChecking(false);
            return;
        }
        let live = true;
        const controller = new AbortController();
        const timeout = mainnet
            ? setTimeout(() => controller.abort(), 12_000)
            : undefined;
        setChecking(true);
        const read: Promise<Preview> = mainnet
            ? mainnetBalance(key, controller.signal)
            : import("./tempo")
                  .then((api) => api.readWalletPreview(key, stand.commerce))
                  .then((payer) => ({ key, payer }));
        void read
            .then((value) => {
                if (live) setState({ ...value, checkedAt: Date.now() });
            })
            .catch(() => {
                if (live) setState({ key, failed: true });
            })
            .finally(() => {
                clearTimeout(timeout);
                if (live) setChecking(false);
            });
        return () => {
            live = false;
            clearTimeout(timeout);
            controller.abort();
        };
    }, [enabled, key, mainnet, revision]);
    // A returning visitor may have received more funds outside Oncyber.
    useEffect(() => {
        if (
            open &&
            enabled &&
            !checking &&
            (!mainnet ||
                (state?.key === key &&
                    (!state.checkedAt ||
                        Date.now() - state.checkedAt > 30_000)))
        )
            refresh((n) => n + 1);
    }, [open]);
    if (!enabled) return null;
    const current = state?.key === key ? state : undefined;
    const payer = current?.payer;
    const amount = mainnet
        ? current?.amount
        : payer?.cents == null
        ? undefined
        : (payer.cents / 100).toLocaleString("en-US", {
              style: "currency",
              currency: "USD",
          });
    return {
        payer,
        amount,
        checking,
        address: payer
            ? payer.address.slice(0, 6) + "…" + payer.address.slice(-4)
            : undefined,
        mainnet,
        loading: !current,
        spendable: current?.spendable,
        failed: !!current?.failed || payer?.cents === null,
        refresh: () => refresh((n) => n + 1),
    };
}
export type AccountWallet = NonNullable<ReturnType<typeof useAccountWallet>>;
