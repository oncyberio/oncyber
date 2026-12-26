import React, {
    useEffect,
    useImperativeHandle,
    useRef,
    useState,
    type Ref,
} from "react";
import type { WalletConnection } from "@dapp/connect";
import {
    ProviderButtonsWrapper,
    type ProviderButtonsReturnProps,
} from "@components/modals/SignupProvider/ProviderButtonsWrapper";
import { GoogleLabel } from "./GoogleLabel";
import { ActionButton } from "../interface/gameControls";
import { WalletButtons } from "@ui/components/WalletButtons";
import {
    confirmWithGoogle,
    confirmWithWallet,
    isWalletAccount,
} from "@features/auth/confirmAccount";
import { describeSignInError } from "@features/auth/signInErrors";

// A wallet in this browser gets the one main button. The full list is for
// everybody else, and for those who keep this account somewhere else.
function Wallets({
    busy,
    start,
    shouldDisableButtons,
    isConnecting,
    onConnectClick,
    error,
}: Partial<ProviderButtonsReturnProps> & {
    busy?: boolean;
    start?: Ref<() => void>;
}) {
    const [others, showOthers] = useState(!(window as any).ethereum);
    const waiting = !!(busy || shouldDisableButtons);
    useImperativeHandle(start, () => () => {
        if (!waiting && !others) void onConnectClick?.("metamask");
    });
    return (
        <>
            {others ? (
                <WalletButtons
                    filter={(item) => item.onlyEthereum === true}
                    isDarkTheme
                    shouldDisableButtons={waiting}
                    isConnecting={isConnecting ?? {}}
                    onConnectClick={(key) => void onConnectClick?.(key)}
                />
            ) : (
                <>
                    <div className="actions">
                        <ActionButton
                            data-main-action={start ? undefined : true}
                            $variant="white"
                            disabled={waiting}
                            onClick={() => void onConnectClick?.("metamask")}
                        >
                            {waiting ? "Confirming…" : "Confirm with wallet"}
                        </ActionButton>
                    </div>
                    <div className="support">
                        <button
                            type="button"
                            className="link"
                            disabled={waiting}
                            onClick={() => showOthers(true)}
                        >
                            Use another wallet
                        </button>
                    </div>
                </>
            )}
            {error && <p role="alert">{error}</p>}
        </>
    );
}

/**
 * Asks somebody who is already signed in to confirm it's them, before their
 * money is used. They stay signed in, in the same place, and it is asked
 * once for as long as that sign-in lasts.
 */
export function ConfirmAccount({
    account,
    start,
    onConfirmed,
    onBusy,
}: {
    account: string;
    /** Start this same identity check on the host's Pay click. */
    start?: Ref<() => void>;
    onConfirmed: () => void;
    onBusy?: (busy: boolean) => void;
}) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const live = useRef(true);
    useEffect(() => {
        live.current = true;
        return () => {
            live.current = false;
        };
    }, []);
    const wallet = isWalletAccount(account);
    useImperativeHandle(wallet ? undefined : start, () => () => {
        void confirm(() => confirmWithGoogle(account));
    });
    async function confirm(work: () => Promise<void>) {
        if (busy) return;
        setBusy(true);
        onBusy?.(true);
        setError("");
        try {
            await work();
            if (live.current) onConfirmed();
        } catch (e) {
            if (live.current) setError(describeSignInError(e).message);
        } finally {
            if (live.current) {
                setBusy(false);
                onBusy?.(false);
            }
        }
    }
    return (
        <>
            <p>
                Confirm it’s you to open your wallet. You stay signed in.
                {wallet && (
                    <>
                        {" "}
                        Sign with{" "}
                        <bdi>
                            {account.slice(0, 6)}…{account.slice(-4)}
                        </bdi>
                        , it’s free.
                    </>
                )}
            </p>
            {wallet ? (
                <>
                    <ProviderButtonsWrapper
                        isDarkTheme
                        skipAuth
                        authCallback={({ connection }) =>
                            void confirm(() =>
                                confirmWithWallet(
                                    account,
                                    connection as WalletConnection
                                )
                            )
                        }
                    >
                        <Wallets busy={busy} start={start} />
                    </ProviderButtonsWrapper>
                </>
            ) : (
                <div className="actions">
                    <ActionButton
                        data-main-action={start ? undefined : true}
                        $variant="white"
                        disabled={busy}
                        onClick={() =>
                            void confirm(() => confirmWithGoogle(account))
                        }
                    >
                        <GoogleLabel>
                            {busy ? "Confirming…" : "Confirm with Google"}
                        </GoogleLabel>
                    </ActionButton>
                </div>
            )}
            {error && <p role="alert">{error}</p>}
        </>
    );
}
