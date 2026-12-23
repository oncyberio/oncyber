import type { useWalletActions } from "@privy-io/react-auth";
import type { SwapReceipt, SwapStatus } from "../../../birdwatch/privySwap";
import { tempoSwapGas } from "../../../birdwatch/privySwapGas";
import { CHAIN, MAX_CAP, OUSD, same } from "../../mainnet/terms";

type Actions = ReturnType<typeof useWalletActions>;
type Action = Awaited<ReturnType<Actions["getAction"]>>;
const walletAction = "swap" as const;
const id = (s: unknown): s is string =>
    typeof s === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(s);
const skew = 60_000;

function check(condition: unknown): asserts condition {
    if (!condition) throw Error("unconfirmed");
}

function units(raw: unknown) {
    check(typeof raw === "string" && /^(0|[1-9]\d{0,77})$/.test(raw));
    const value = BigInt(raw);
    check(value < 1n << 256n);
    return value;
}

// Both the initial response and recovered actions must belong to this
// wallet and this request. An action ID alone is not a receipt.
export function swapResult(
    action: Action,
    walletId: string,
    receipt: SwapReceipt
): SwapStatus {
    const { actionId, started, owner, reference } = receipt;
    check(
        action?.type === walletAction &&
            id(action.id) &&
            (actionId === undefined || action.id === actionId) &&
            action.wallet_id === walletId &&
            action.reference_id === reference &&
            action.caip2 === "eip155:" + CHAIN &&
            same(action.input_token, OUSD) &&
            action.destination_caip2 === "eip155:1" &&
            action.output_token === "native" &&
            same(action.destination_address, owner)
    );
    const created = action.created_at;
    check(
        typeof created === "string" &&
            /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
                created
            )
    );
    const timestamp = Date.parse(created);
    check(timestamp >= started - skew && timestamp <= Date.now() + skew);

    if (action.input_amount != null)
        check(units(action.input_amount) === receipt.units);
    if (action.status === "pending") return { status: "pending" };
    if (action.status === "failed" || action.status === "rejected") {
        check(action.output_amount == null || action.output_amount === "0");
        return { status: action.status };
    }

    // Report only settled amounts, even for a short fill. Estimates cannot
    // establish delivery. Unknown gas must not be recorded as zero OUSD.
    check(action.status === "succeeded" && action.input_amount != null);
    const output = units(action.output_amount);
    check(output > 0n);
    const gas = action.gas ? tempoSwapGas(action.gas) : undefined;
    check(gas !== "scale");
    return {
        status: "delivered",
        actionId: action.id,
        output,
        ...(typeof gas === "bigint" ? { gas } : {}),
    };
}

export async function readSwap(
    actions: Actions,
    walletId: string,
    owner: string,
    receipt: SwapReceipt,
    active: () => void
): Promise<SwapStatus> {
    const row = { ...receipt };
    check(
        same(row.owner, owner) &&
            typeof row.units === "bigint" &&
            row.units > 0n &&
            row.units <= MAX_CAP &&
            typeof row.output === "bigint" &&
            row.output > 0n &&
            row.output <= 10n ** 16n &&
            typeof row.reference === "string" &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
                row.reference
            ) &&
            Number.isSafeInteger(row.started) &&
            row.started > 0 &&
            row.started <= Date.now() + skew
    );
    active();
    if (row.actionId !== undefined) {
        check(id(row.actionId));
        const action = await actions.getAction(walletId, row.actionId);
        active();
        return swapResult(action, walletId, row);
    }

    // A transport failure after submission leaves a reference but no ID.
    // Search the authenticated wallet's history without replaying the swap.
    let cursor: string | undefined;
    for (let page = 0; page < 4; page++) {
        const { data, next_cursor } = await actions.listActions(walletId, {
            type: walletAction,
            limit: 50,
            ...(cursor && { cursor }),
        });
        active();
        check(Array.isArray(data));
        const found = data.filter(
            (a) => a?.type === walletAction && a.reference_id === row.reference
        );
        check(found.length <= 1);
        if (found.length) return swapResult(found[0], walletId, row);
        if (!next_cursor) break;
        check(typeof next_cursor === "string" && next_cursor !== cursor);
        cursor = next_cursor;
    }
    return { status: "pending" };
}
