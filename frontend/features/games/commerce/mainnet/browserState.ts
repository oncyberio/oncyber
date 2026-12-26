import { address, hash, same, RECIPIENT, type Payment } from "./terms";

// Synchronous namespace for local preferences and review prompts only.
// Never use it as an identity proof or to authorize a payment.
export function accountTag(account: string) {
    const id = address(account) ? account.toLowerCase() : account;
    let hash = 0xcbf29ce484222325n;
    for (let i = 0; i < id.length; i++)
        hash = BigInt.asUintN(
            64,
            (hash ^ BigInt(id.charCodeAt(i))) * 0x100000001b3n
        );
    return hash.toString(16);
}

const legacy = "oncyber:tempo:lemonade:unsettled";
type Reference = { payment: Payment; memo: string };

// Keep a warning from before submission until settlement or dismissal.
// Signed-in players can also look up a known transaction in this tab.
// No client record can fulfill an order or choose a signing wallet.
export function paymentReview(account?: string) {
    const signedIn =
        account?.trim() &&
        !/^(guest(-.*)?|anonymous|null|undefined)$/i.test(account.trim());
    const key = signedIn ? legacy + ":" + accountTag(account) : legacy;
    let interrupted = false;
    let lookup: Reference | undefined;
    try {
        const raw = sessionStorage.getItem(key);
        interrupted = !!raw || sessionStorage.getItem(legacy) === "1";
        if (signedIn && raw && raw.length <= 360 && raw !== "1") {
            const { owner, transaction, memo, expires } = JSON.parse(raw);
            if (
                address(owner) &&
                !same(owner, RECIPIENT) &&
                hash(transaction) &&
                hash(memo) &&
                (expires === undefined ||
                    (Number.isSafeInteger(expires) && expires > 0))
            )
                lookup = {
                    payment: { address: owner, transaction, expires },
                    memo,
                };
        }
    } catch {
        /* Malformed references leave the warning in place. */
    }
    return {
        interrupted,
        lookup,
        save(unsettled: boolean, reference?: Reference) {
            try {
                if (!unsettled) {
                    sessionStorage.removeItem(key);
                    if (sessionStorage.getItem(legacy) === "1")
                        sessionStorage.removeItem(legacy);
                } else if (signedIn && reference) {
                    const {
                        payment: { address: owner, transaction, expires },
                        memo,
                    } = reference;
                    sessionStorage.setItem(
                        key,
                        JSON.stringify({ owner, transaction, memo, expires })
                    );
                } else sessionStorage.setItem(key, "1");
            } catch {
                /* The in-memory guard still covers this visit. */
            }
        },
    };
}
