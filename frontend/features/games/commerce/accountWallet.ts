import { useEffect, useState } from "react";
import { nodeEnv } from "@env";
import { isTrustedContentHostWindow } from "@features/content-host/security";
import { ORIGIN } from "./mainnet/terms";
import stand from "./lemonade.json";

type Payer = {
    address: string;
    external: boolean;
    privy?: boolean;
    cents: number | null;
};
type Preview = { key: string; payer?: Payer | null; failed?: boolean };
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

export function useAccountWallet(account: string | undefined, open: boolean) {
    const [state, setState] = useState<Preview>();
    const [revision, refresh] = useState(0);
    const [checking, setChecking] = useState(false);
    const enabled =
        !!account &&
        nodeEnv.GAME_COMMERCE &&
        isTrustedContentHostWindow() &&
        (!nodeEnv.TEMPO_MAINNET ||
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
        if (!enabled || nodeEnv.TEMPO_MAINNET) {
            setState(undefined);
            return;
        }
        let live = true;
        setChecking(true);
        // Lazy loads only for signed-in visitors to the commerce preview.
        void import("./tempo")
            .then((api) => api.readWalletPreview(account, stand.commerce))
            .then((payer) => {
                if (live) setState({ key, payer });
            })
            .catch(() => {
                if (live) setState({ key, failed: true });
            })
            .finally(() => {
                if (live) setChecking(false);
            });
        return () => {
            live = false;
        };
    }, [enabled, key, revision]);
    // A returning visitor may have received more funds outside Oncyber.
    useEffect(() => {
        if (open && enabled && !checking) refresh((n) => n + 1);
    }, [open]);
    if (!enabled) return null;
    const current = state?.key === key ? state : undefined;
    const payer = current?.payer;
    const amount =
        payer?.cents == null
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
        mainnet: !!nodeEnv.TEMPO_MAINNET,
        loading:
            !nodeEnv.TEMPO_MAINNET && payer === undefined && !current?.failed,
        failed: !!current?.failed || payer?.cents === null,
        refresh: () => refresh((n) => n + 1),
    };
}
export type AccountWallet = NonNullable<ReturnType<typeof useAccountWallet>>;
