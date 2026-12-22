import { CHAIN, OUSD, splitCredits, type CreditOrder } from "./credits";

type Wallet = ReturnType<
    typeof import("@features/games/commerce/mainnet/sdk/builder").builderWallet
>;
let wallet: Wallet;
let preparing: Promise<void>;

function guard(origin: string, signal?: AbortSignal) {
    if (
        typeof window === "undefined" ||
        window !== window.top ||
        !origin ||
        origin !== process.env.NEXT_PUBLIC_WORLD_BUILDER_TEMPO_ORIGIN ||
        origin !== window.location.origin ||
        !origin.startsWith("https://") ||
        signal?.aborted
    )
        throw new Error("Open checkout on the configured Oncyber site.");
}

/** Warm the wallet on opening checkout so the next click opens the popup
 * immediately. Loading the SDK never requests a signature or an allowance. */
export async function prepareTempo(origin: string): Promise<void> {
    guard(origin);
    if (!preparing)
        preparing = import("@features/games/commerce/mainnet/sdk/builder")
            .then(({ builderWallet }) => {
                guard(origin);
                wallet = builderWallet(origin, CHAIN, OUSD);
            })
            .catch(() => {
                preparing = undefined;
                throw new Error(
                    "Could not load Tempo. Reopen checkout to try again."
                );
            });
    return preparing;
}

function valid(value: unknown, bytes: number): value is string {
    return (
        typeof value === "string" &&
        value.length === bytes * 2 + 2 &&
        /^0x[\da-f]+$/i.test(value) &&
        !/^0x0+$/i.test(value)
    );
}

function address(value: unknown): value is string {
    return valid(value, 20) && value.toLowerCase() !== OUSD.toLowerCase();
}

function amount(cents: number) {
    return (cents / 100).toFixed(2);
}

export async function connectTempo(
    origin: string,
    signal: AbortSignal
): Promise<string> {
    guard(origin, signal);
    const session = await wallet.connect(signal);
    guard(origin, signal);
    if (!address(session?.address) || session.accessKey)
        throw new Error("Could not confirm a Tempo account.");
    return session.address;
}

export async function fundTempo(
    origin: string,
    owner: string,
    cents: number,
    signal: AbortSignal
): Promise<void> {
    guard(origin, signal);
    splitCredits(cents);
    if (!address(owner)) throw new Error("Invalid Tempo account.");
    // Closing funding is never evidence of a purchase or a deposit.
    await wallet.fund(owner, amount(cents), signal);
}

export async function payTempo(
    origin: string,
    order: CreditOrder,
    signal: AbortSignal
): Promise<string> {
    guard(origin, signal);
    const { payer, recipient, memo, cents } = order;
    const terms = splitCredits(cents);
    if (
        order.origin !== origin ||
        order.hash !== undefined ||
        !address(payer) ||
        !address(recipient) ||
        payer.toLowerCase() === recipient.toLowerCase() ||
        !valid(memo, 32) ||
        order.feeMicros !== terms.feeMicros ||
        order.creditMicros !== terms.creditMicros
    )
        throw new Error("Check the payment details before continuing.");
    const submitted = await wallet.pay(
        payer,
        recipient,
        amount(cents),
        memo,
        signal
    );
    // Retain a known hash even if the caller stopped waiting just as the
    // transaction landed. Only the server's OUSD receipt check grants credit.
    if (
        !address(submitted?.address) ||
        submitted.address.toLowerCase() !== payer.toLowerCase() ||
        !valid(submitted.transaction, 32)
    )
        throw new Error(
            "Check your Tempo activity before trying another payment."
        );
    return submitted.transaction;
}
