import { nodeEnv } from "@env";
import { MainnetCheckout } from "./mainnet/MainnetCheckout";
import { useEffect, useRef, useState } from "react";
import { isTrustedContentHostWindow } from "@features/content-host/security";
import { CheckoutPanel } from "./CheckoutPanel";
import { checkout, type CheckoutView, type Checkout } from "./checkout";
import { balanceChanged } from "./accountWallet";
import stand from "./lemonade.json";

/** Outside the park there is no frame, message listener or purchase request.
 * Reuse the same connection, funding and revocation controls as the counter. */
export default function WalletSettings(
    props: Parameters<typeof TestWalletSettings>[0]
) {
    return nodeEnv.TEMPO_MAINNET ? (
        <MainnetCheckout account={props.account} onClose={props.onClose} />
    ) : (
        <TestWalletSettings {...props} />
    );
}
function TestWalletSettings({
    account,
    login,
    onClose,
}: {
    account: string;
    login?: import("@dapp/connect").WalletConnection;
    onClose: () => void;
}) {
    const visit = useRef<Checkout>();
    const [view, setView] = useState<CheckoutView>();
    useEffect(() => {
        if (!isTrustedContentHostWindow() || document.hidden) return onClose();
        const session = checkout(
            stand.commerce,
            setView,
            async (...args) =>
                (await import("./tempo")).openWorldWallet(...args),
            () => !document.hidden && isTrustedContentHostWindow(),
            () => account,
            () => login
        );
        visit.current = session;
        session.manage();
        return () => session.dispose();
    }, [account]);
    useEffect(() => {
        if (view && !view.open) {
            balanceChanged();
            onClose();
        }
    }, [view]);
    return view?.open ? (
        <CheckoutPanel
            account={account}
            view={view}
            title="Luna Luna 1987"
            cover=""
            shop={stand.commerce}
            visit={visit.current}
        />
    ) : null;
}
