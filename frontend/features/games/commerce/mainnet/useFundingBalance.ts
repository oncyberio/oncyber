import { useEffect, useRef } from "react";
import { address } from "./terms";
import type { MainnetVisit, State } from "./visit";

const interval = 5000;
const maxReads = 18;
type BalanceReader = Pick<MainnetVisit, "peekBalance">;

type Watch = {
    owner: string;
    visit: BalanceReader;
    baseline?: bigint;
    busy: boolean;
    stop(): void;
};

/** A balance change is informational only. Funding never submits an order. */
export function useFundingBalance(
    active: boolean,
    view: Pick<State, "open" | "owner" | "balance" | "busy">,
    visit: BalanceReader
): bigint | undefined {
    const owner =
        active && view.open && address(view.owner)
            ? view.owner.toLowerCase()
            : undefined;
    const watch = useRef<Watch>();
    const current = watch.current;
    const baseline =
        current && current.owner === owner && current.visit === visit
            ? current.baseline
            : undefined;
    const increase =
        baseline !== undefined &&
        view.balance !== undefined &&
        view.balance > baseline
            ? view.balance - baseline
            : undefined;

    // Keep a single deadline across balance updates, busy states and refocus.
    useEffect(() => {
        if (!owner) return;
        const deadline = Date.now() + interval * maxReads;
        const session: Watch = { owner, visit, busy: false, stop };
        watch.current = session;
        let timer: ReturnType<typeof setTimeout>;
        let remaining = maxReads;
        let next = 0;

        function stop() {
            clearTimeout(timer);
            window.removeEventListener("focus", check);
            document.removeEventListener("visibilitychange", check);
        }
        function check() {
            clearTimeout(timer);
            if (document.hidden) return;
            const now = Date.now();
            if (now > deadline) return stop();
            // Browsers often report both focus and visibility on return.
            if (!session.busy && now >= next) {
                remaining--;
                next = now + interval;
                visit.peekBalance();
            }
            if (!remaining || now >= deadline) return stop();
            const delay = next > now ? next - now : interval;
            timer = setTimeout(check, Math.min(delay, deadline - now));
        }
        if (!document.hidden) timer = setTimeout(check, interval);
        window.addEventListener("focus", check);
        document.addEventListener("visibilitychange", check);
        return () => {
            stop();
            watch.current = undefined;
        };
    }, [owner, visit]);

    useEffect(() => {
        const session = watch.current;
        if (!session) return;
        session.busy = !!view.busy;
        session.baseline ??= view.balance;
        if (increase !== undefined) session.stop();
    }, [owner, visit, view.balance, view.busy, increase]);

    return increase;
}
