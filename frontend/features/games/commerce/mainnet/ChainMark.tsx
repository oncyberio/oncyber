import { baseTokens as base } from "@styles/tokens";
import type { relaySources } from "./relayFunding";

type Network = (typeof relaySources)[number]["name"] | "Tempo";
type Brand = Network | "MetaMask" | "Relay" | "Privy" | "USDC";
export type ChainName = Brand | Lowercase<Brand>;

// Artwork and attribution live in public/icons/checkout. Reuse the existing
// gradient Solana mark on a dark disc so it stays legible at menu sizes.
export function ChainMark({
    name,
    size = 24,
    label = "",
    className,
}: {
    name: ChainName;
    size?: number;
    label?: string;
    className?: string;
}) {
    const mark = name.toLowerCase();
    const solana = mark === "solana";
    const ext = mark === "privy" ? "png" : "svg";
    return (
        <img
            className={className}
            src={
                solana
                    ? "/v2/icons/solana.svg"
                    : `/icons/checkout/${mark}.${ext}`
            }
            alt={label}
            width={size}
            height={size}
            draggable={false}
            style={{
                width: size,
                height: size,
                flexShrink: 0,
                boxSizing: "border-box",
                borderRadius: "50%",
                objectFit: "contain",
                ...(solana && {
                    backgroundColor: base.color.black,
                    padding: size / 6,
                }),
            }}
        />
    );
}
