import { CAP, isValidCap, PRICE } from "./terms";

// Only this build-time capability bit is public. The game never receives
// provider credentials, a risk override, or a signing capability.
export const screeningEnabled =
    process.env.NEXT_PUBLIC_GAME_TEMPO_SCREEN === "1";

export type ScreenInput = {
    action: "cashout" | "sweep" | "allowance";
    units: bigint;
    balance?: bigint;
    fee?: bigint;
    newDestination?: boolean;
};
export const decisions = ["standard", "review", "block"] as const;
export type Decision = (typeof decisions)[number];
type Result = { decision: Decision; source: "rules" | "ai" | "unavailable" };
const maxUnits = (BigInt(1) << BigInt(256)) - BigInt(1);

// Send only coarse categories. Never spread the caller's object into a
// request: even an accidental extra address or game string must stay local.
function summarize({
    action,
    units,
    balance,
    fee,
    newDestination,
}: ScreenInput) {
    if (
        !["cashout", "sweep", "allowance"].includes(action) ||
        typeof units !== "bigint" ||
        units <= 0 ||
        [units, balance, fee].some(
            (value) =>
                value !== undefined &&
                (typeof value !== "bigint" || value < 0 || value > maxUnits)
        ) ||
        (action === "allowance" && !isValidCap(units))
    )
        return null;
    // Granting a limit does not transfer it. The first drink costs PRICE.
    const debit = (action === "allowance" ? PRICE : units) + (fee ?? BigInt(0));
    if (debit > maxUnits || (balance !== undefined && debit > balance))
        return null;
    return {
        action,
        large: units >= BigInt(100_000_000), // 100 OUSD
        newDestination: action !== "allowance" && newDestination !== false,
        highFee: fee !== undefined && fee * BigInt(10) >= units,
        largeShare: balance !== undefined && debit * BigInt(2) >= balance,
        missingQuote:
            action !== "allowance" &&
            (fee === undefined || balance === undefined),
    };
}

// The remote service receives no limit amount. Enforce this threshold here
// without changing the meaning of the service's 100 OUSD "large" flag.
const higherLimit = (input: ScreenInput) =>
    input.action === "allowance" && input.units > CAP;

export function localScreen(input: ScreenInput): Decision {
    const facts = summarize(input);
    if (!facts) return "block";
    return higherLimit(input) ||
        facts.action === "sweep" ||
        facts.newDestination ||
        facts.highFee ||
        facts.large ||
        facts.largeShare ||
        facts.missingQuote
        ? "review"
        : "standard";
}

const cancelled = () =>
    Object.assign(Error("Screening cancelled"), { name: "AbortError" });

// Bound the entire operation, including reading JSON or waiting on the
// usage ledger. A late quota reservation must not start a model request.
export async function withScreenDeadline<T>(
    ms: number,
    work: (signal: AbortSignal) => Promise<T>,
    parent?: AbortSignal
): Promise<T> {
    if (parent?.aborted) throw cancelled();
    const controller = new AbortController();
    const abort = () => controller.abort();
    const stopped = new Promise<never>((_, reject) => {
        controller.signal.addEventListener("abort", () => reject(cancelled()), {
            once: true,
        });
    });
    parent?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, ms);
    try {
        return await Promise.race([work(controller.signal), stopped]);
    } finally {
        clearTimeout(timer);
        parent?.removeEventListener("abort", abort);
    }
}

export async function screenTransferDetails(
    input: ScreenInput,
    signal: AbortSignal
): Promise<Result> {
    if (signal.aborted) throw cancelled();
    const decision = localScreen(input);
    const rules: Result = { decision, source: "rules" };
    if (!screeningEnabled || decision === "block") return rules;
    const requiresVerdict = higherLimit(input);
    try {
        const response = await withScreenDeadline(
            3500,
            async (requestSignal) => {
                const res = await fetch("/api/commerce/screen", {
                    method: "POST",
                    credentials: "same-origin",
                    mode: "same-origin",
                    cache: "no-store",
                    redirect: "error",
                    signal: requestSignal,
                    headers: {
                        "Content-Type": "application/json",
                        "X-OC-Screen": "1",
                    },
                    body: JSON.stringify(summarize(input)),
                });
                if (res.status === 401) return { source: "rules" };
                if (!res.ok) throw Error("Screen unavailable");
                return res.json();
            },
            signal
        );
        if (signal.aborted) throw cancelled();
        // A guest or an unconfigured service cannot clear an increased
        // permission when the deployment requires remote screening.
        if (response?.source === "rules" && !requiresVerdict) return rules;
        if (
            response?.source === "ai" &&
            decisions.includes(response.decision)
        ) {
            return {
                source: "ai",
                decision:
                    decisions.indexOf(response.decision) >
                    decisions.indexOf(decision)
                        ? response.decision
                        : decision,
            };
        }
    } catch {
        if (signal.aborted) throw cancelled();
    }
    return { decision: "block", source: "unavailable" };
}

export async function screenTransfer(
    input: ScreenInput,
    signal: AbortSignal
): Promise<Decision> {
    return (await screenTransferDetails(input, signal)).decision;
}
