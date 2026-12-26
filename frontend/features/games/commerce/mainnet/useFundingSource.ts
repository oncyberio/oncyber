import { useEffect, useMemo, useRef, useState } from "react";
import {
    acknowledgeWalletFunding,
    fundingLoginAddress,
    fundingWalletName,
    inspectWalletFunding,
    preferredFundingWallet,
    readFundingWallet,
    readFundingWallets,
    solanaFundingWallet,
    solanaFundingWallets,
    watchFundingWallets,
    type FundingWallet,
    type FundingPreference,
} from "./walletFunding";
import { validRelayInput } from "./relayFunding";
import { readFundingBalances, type FundingBalances } from "./fundingBalances";
import {
    compareFunding,
    nowSeconds,
    type FundingOption,
} from "./fundingOptions";
import type { FundingRoute } from "./RelayPanel";

export type WalletPick = { providerId: string; address: string; name: string };
export type FundingProfile = Pick<
    FundingPreference,
    "connection" | "defaultWallet" | "linkedWallets"
>;
type Source = {
    preference: FundingPreference;
    owner: string;
    choices: WalletPick[];
    wallet?: FundingWallet;
    solana?: { name: string; address: string };
    name?: string;
    pending?: string;
    error?: string;
    ambiguous?: boolean;
};

export function useFundingSource(
    draft: FundingRoute | undefined,
    account: string | undefined,
    profile: FundingProfile | undefined,
    active: boolean,
    disabled: boolean
) {
    const owner = active ? draft?.owner : undefined;
    const { providerId, address: sourceAddress } = draft?.wallet ?? {};
    const { connection, defaultWallet, linkedWallets } = profile ?? {};
    const preference = useMemo(
        () => ({
            destination: owner,
            account,
            connection,
            defaultWallet,
            linkedWallets,
            providerId,
            sourceAddress,
        }),
        [
            owner,
            account,
            connection,
            defaultWallet,
            linkedWallets,
            providerId,
            sourceAddress,
        ]
    );
    const [state, set] = useState<Source>();
    const [prompting, prompt] = useState(false);
    const generation = useRef(0);
    const running = useRef(false);
    const current =
        owner && state?.owner === owner && state.preference === preference
            ? state
            : undefined;
    const read = async (mode: "passive" | "connect" | "check" = "passive") => {
        if (!owner || running.current) return;
        const id = ++generation.current;
        const explicit = mode !== "passive";
        if (explicit) {
            running.current = true;
            prompt(true);
        }
        const next: Source = { preference, owner, choices: [] };
        try {
            if (mode === "check")
                await acknowledgeWalletFunding(owner, current.wallet.address);
            if (mode === "connect") await readFundingWallet(true, preference);
            if (id !== generation.current) return;
            const isSolana = providerId === "solana";
            const solana = solanaFundingWallets(preference);
            const wallets = await readFundingWallets(preference, true);
            if (id !== generation.current) return;
            next.choices = [
                ...wallets,
                ...solana.map((w) => ({ ...w, providerId: "solana" })),
            ];
            // With no login wallet and multiple candidates, don't send the
            // first extension's address to balance or quote providers.
            const login = fundingLoginAddress(preference);
            next.ambiguous = !providerId && !login && next.choices.length > 1;
            if (!next.ambiguous) {
                next.solana = isSolana
                    ? solana.find((w) => w.address === sourceAddress)
                    : providerId
                    ? undefined
                    : solanaFundingWallet(preference) ??
                      (!login && !wallets.length ? solana[0] : undefined);
                if (!next.solana && !isSolana) {
                    next.wallet = preferredFundingWallet(wallets, preference);
                }
                if (next.wallet) {
                    next.pending = await inspectWalletFunding(
                        owner,
                        next.wallet.address
                    );
                } else if (
                    !next.solana &&
                    (providerId || next.choices.length)
                ) {
                    next.ambiguous = true;
                } else if (!next.solana) {
                    next.name = fundingWalletName(preference);
                }
            }
            if (id === generation.current) set(next);
        } catch (error) {
            if (id === generation.current)
                set({
                    ...(current ?? next),
                    name: current?.name ?? fundingWalletName(preference),
                    error:
                        mode === "check"
                            ? error?.message === "network"
                                ? "Switch to the network in Advanced to check this transfer."
                                : "Transfer still pending."
                            : error?.message === "storage"
                            ? "Storage unavailable. Choose another network."
                            : error?.message === "account"
                            ? "Select the account you signed in with."
                            : "Couldn’t connect. Check your wallet and try again.",
                });
        } finally {
            if (id === generation.current && explicit) {
                running.current = false;
                prompt(false);
            }
        }
    };
    useEffect(() => {
        running.current = false;
        prompt(false);
        if (!owner) {
            set(undefined);
            return;
        }
        if (disabled || draft?.opened) return;
        const refresh = () => {
            if (running.current) return;
            set(undefined);
            void read();
        };
        refresh();
        const stop = watchFundingWallets(refresh, preference);
        window.addEventListener("focus", refresh);
        return () => {
            generation.current++;
            stop();
            window.removeEventListener("focus", refresh);
        };
    }, [owner, preference, disabled, draft?.opened]);
    return {
        current,
        discovering: !!owner && !current && !disabled && !draft?.opened,
        prompting,
        connect: () => read("connect"),
        check: () => read("check"),
    };
}

// Keep reads scoped to this visit, sender and amount. A new selection
// invalidates old prices immediately, even before its effects run.
export function useFundingOptions(
    current: Source | undefined,
    draft?: FundingRoute
) {
    const [snapshot, save] = useState<{
        scope: Source;
        balances: FundingBalances;
    }>();
    const [review, finish] = useState<{
        snapshot: typeof snapshot;
        amount: string;
        options: FundingOption[];
    }>();
    const [revision, refresh] = useState(0);
    const accounts = useMemo(
        () => ({
            evm: current?.wallet?.address,
            solana: current?.solana?.address,
        }),
        [current]
    );
    const enabled = !!(
        current &&
        !current.pending &&
        !current.error &&
        (accounts.evm || accounts.solana) &&
        !draft?.opened
    );
    const amount = draft?.amount;
    const ready = enabled && snapshot?.scope === current ? snapshot : undefined;
    const valid = enabled && validRelayInput(amount);
    useEffect(() => {
        if (!enabled) {
            save(undefined);
            return;
        }
        const job = new AbortController();
        save(undefined);
        void readFundingBalances(accounts, job.signal)
            .then((balances) => {
                if (!job.signal.aborted) save({ scope: current, balances });
            })
            .catch(() => {
                if (!job.signal.aborted) save({ scope: current, balances: {} });
            });
        return () => job.abort();
    }, [enabled, current, accounts, revision]);
    useEffect(() => {
        if (!ready || !valid) {
            finish(undefined);
            return;
        }
        const job = new AbortController();
        const timer = setTimeout(async () => {
            const options = await compareFunding(
                accounts,
                ready.balances,
                current.owner,
                amount,
                job.signal
            ).catch(() => []);
            if (!job.signal.aborted)
                finish({ snapshot: ready, amount, options });
        }, 300);
        return () => {
            clearTimeout(timer);
            job.abort();
        };
    }, [ready, amount, valid, current, accounts]);
    const match =
        ready && review?.snapshot === ready && review.amount === amount
            ? review
            : undefined;
    useEffect(() => {
        if (!match) return;
        const expires = Math.min(
            nowSeconds() + 45,
            ...match.options.map((o) => o.quote?.expires ?? Infinity)
        );
        const timer = setTimeout(() => {
            if (!document.hidden) refresh((i) => i + 1);
        }, Math.max(0, expires * 1000 - Date.now()));
        return () => clearTimeout(timer);
    }, [match]);
    return {
        checking: valid && !match,
        balances: ready?.balances,
        options:
            match?.options.filter(
                (o) => !o.quote || o.quote.expires > nowSeconds()
            ) ?? [],
        retry: () => refresh((i) => i + 1),
    };
}
