import { Interface } from "ethers/lib/utils";
import type { BirdQuote } from "../commerce/mainnet/embedded";

import { maxOutput, type PrivyFunding } from "./privySwap";
import { withScreenDeadline } from "../commerce/mainnet/screen";
import { address, isValidCap, LIFETIME, same } from "../commerce/mainnet/terms";
import { batch, observeData } from "./birds";

// Chainlink ETH/USD proxy on Ethereum. Use the same feed and 65-minute
// freshness window as the server-side price reader.
const feed = "0x5f4ec3df9cbd43714fe2740f5e3616155c5b8419";
const aggregator = new Interface([
    "function decimals() view returns (uint8)",
    "function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)",
]);
const time = () => Math.floor(Date.now() / 1000);

export async function readRate(signal: AbortSignal): Promise<bigint> {
    const call = (name: string) => [
        { to: feed, data: aggregator.encodeFunctionData(name) },
        "latest",
    ];
    const [chain, decimals, round] = await withScreenDeadline(
        7500,
        (abort) =>
            batch(abort, [
                ["eth_chainId", []],
                ["eth_call", call("decimals")],
                ["eth_call", call("latestRoundData")],
            ]),
        signal
    );
    if (
        signal.aborted ||
        chain !== "0x1" ||
        decimals !== aggregator.encodeFunctionResult("decimals", [8]) ||
        typeof round !== "string" ||
        !/^0x[0-9a-f]{320}$/i.test(round)
    )
        throw Error("Invalid ETH/USD feed");
    const data = aggregator.decodeFunctionResult("latestRoundData", round);
    const [id, answer, , stamp, answered] = data.map((x) => BigInt(x));
    const age = BigInt(time()) - stamp;
    if (
        aggregator.encodeFunctionResult("latestRoundData", data) !==
            round.toLowerCase() ||
        id <= 0n ||
        answered < id ||
        answer <= 0n ||
        stamp <= 0n ||
        age < 0n ||
        age > 3900n
    )
        throw Error("Invalid ETH/USD round");
    return answer;
}

// 18 decimals of ETH times 8 decimals of USD per ETH, rounded up to
// the 6 decimals used for the visit limit and actual OUSD debits.
const scale = 10n ** 20n;
const positive = (n: bigint) => typeof n === "bigint" && n > 0n;
export function dollars(wei: bigint, rate: bigint): bigint {
    if (typeof wei !== "bigint" || wei < 0n || !positive(rate))
        throw Error("Invalid conversion");
    return (wei * rate + scale - 1n) / scale;
}

// The controller supplies host-issued quotes and verifies the transaction
// receipts. An interrupted or unverifiable payment leaves the visit locked.
export function birdBudget(owner: string, cap: bigint, expires: number) {
    const started = time();
    if (
        !address(owner) ||
        !isValidCap(cap) ||
        !Number.isSafeInteger(expires) ||
        expires <= started ||
        expires > started + LIFETIME
    )
        throw Error("Invalid visit limit");

    let remaining = cap;
    let credit = 0n;
    let pending = false;
    const used = new Set<string>();
    const active = (q: PrivyFunding | BirdQuote, now: number) =>
        !pending &&
        Number.isSafeInteger(now) &&
        now >= started &&
        now < expires &&
        same(q?.owner, owner) &&
        Object.isFrozen(q) &&
        Number.isSafeInteger(q.expires) &&
        now < q.expires;
    function cost(wei: bigint, rate: bigint) {
        if (typeof wei !== "bigint" || wei < 0n) throw Error("Invalid cost");
        return dollars(wei > credit ? wei - credit : 0n, rate);
    }

    return {
        remaining: () => remaining,
        credit: () => credit,
        cost,
        reserveTopUp(q: PrivyFunding, now: number) {
            if (
                !active(q, now) ||
                q.recipient !== q.owner ||
                q.destination !== 1 ||
                !positive(q.output) ||
                q.output > maxOutput ||
                !positive(q.units) ||
                q.provider !== "privy" ||
                typeof q.fee !== "bigint" ||
                q.fee < 0n ||
                q.fee > 50_000n ||
                q.units + q.fee > remaining ||
                typeof q.reference !== "string" ||
                !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
                    q.reference
                )
            )
                return;
            const key = q.reference.toLowerCase();
            if (used.has(key)) return;
            used.add(key);
            remaining -= q.units + q.fee;
            pending = true;
            let settled = false;
            return {
                settle(delivered: bigint, actualFee?: bigint): boolean {
                    if (settled) return false;
                    settled = true;
                    if (
                        !positive(delivered) ||
                        delivered > maxOutput ||
                        (actualFee !== undefined &&
                            (typeof actualFee !== "bigint" || actualFee < 0n))
                    )
                        return false;
                    // The sold amount is fixed. Reconcile actual network fees
                    // when available, retaining the reserve otherwise.
                    remaining += q.fee - (actualFee ?? q.fee);
                    if (remaining < 0n) remaining = 0n;
                    credit += delivered;
                    pending = false;
                    return true;
                },
            };
        },
        reserveObservation(q: BirdQuote, rate: bigint, now: number) {
            if (
                !active(q, now) ||
                !Object.isFrozen(q.sighting) ||
                !positive(q.gas) ||
                !positive(q.balance) ||
                !positive(rate)
            )
                return;
            try {
                observeData(q.sighting);
            } catch {
                return;
            }
            const { sanctuary, bird, block, fee } = q.sighting;
            const key = [block, sanctuary, bird].join("/");
            const total = fee + q.gas;
            const debit = cost(total, rate);
            if (used.has(key) || total > q.balance || debit > remaining) return;
            used.add(key);
            // Prepaid wei have already been charged once in OUSD. Keep
            // the full gas bound charged even if the final gas is lower.
            credit = credit > total ? credit - total : 0n;
            remaining -= debit;
            pending = true;
            let settled = false;
            return {
                settle(): boolean {
                    if (settled) return false;
                    settled = true;
                    pending = false;
                    return true;
                },
            };
        },
    };
}
