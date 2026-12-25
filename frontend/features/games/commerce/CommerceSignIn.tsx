import React from "react";
import {
    ProviderButtonsWrapper,
    type ProviderButtonsReturnProps,
} from "@components/modals/SignupProvider/ProviderButtonsWrapper";
import { GoogleLabel } from "./GoogleLabel";
import { WalletButtons } from "@ui/components/WalletButtons";

function Options({
    authWeb2AfterConnect,
    web2Loading,
    shouldDisableButtons,
    isConnecting,
    onConnectClick,
    error,
    signInFailure,
}: Partial<ProviderButtonsReturnProps>) {
    const busy = !!(web2Loading || shouldDisableButtons);
    return (
        <>
            <div className="actions">
                <button
                    className="primary"
                    disabled={busy}
                    onClick={() => void authWeb2AfterConnect?.("google")}
                >
                    <GoogleLabel>
                        {web2Loading ? "Signing in…" : "Continue with Google"}
                    </GoogleLabel>
                </button>
            </div>
            <WalletButtons
                filter={(item) => item.onlyEthereum === true}
                isDarkTheme
                shouldDisableButtons={busy}
                isConnecting={isConnecting ?? {}}
                onConnectClick={(key) => void onConnectClick?.(key)}
            />
            <p role="status">{signInFailure?.message || error}</p>
        </>
    );
}

export default function CommerceSignIn({
    onAccount,
}: {
    onAccount?: (account: string) => void;
}) {
    return (
        <ProviderButtonsWrapper
            isDarkTheme
            authCallback={({ account }) => onAccount?.(account)}
        >
            <Options />
        </ProviderButtonsWrapper>
    );
}
