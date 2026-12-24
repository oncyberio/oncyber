import { useEffect, useState } from "react";
import styled from "styled-components";
import { ActionButton } from "@styles/brand";
import { baseTokens as base } from "@styles/tokens";
import Icon from "@features/landing-carousel/components/Icon";
import { ChainMark } from "./ChainMark";
import { relayRecipient } from "./relayFunding";

export function ReceiveCode({ owner }: { owner: string }) {
    // Remount on wallet changes so the previous image and copy state are
    // gone before paint, even if the encoder is still loading.
    return relayRecipient(owner) ? <Deposit key={owner} owner={owner} /> : null;
}

function Deposit({ owner }: { owner: string }) {
    const [src, setSrc] = useState<string>();
    const [copy, setCopy] = useState<"ready" | "copied" | "manual">("ready");
    useEffect(() => {
        let active = true;
        // Encode the same plain address as Copy. No third-party QR service,
        // amount, payment request, or action link.
        void import("qrcode")
            .then(({ default: qr }) =>
                qr.toString(owner, {
                    type: "svg",
                    margin: 4,
                    errorCorrectionLevel: "M",
                })
            )
            .then((svg: string) => {
                if (active)
                    setSrc("data:image/svg+xml," + encodeURIComponent(svg));
            })
            .catch(() => {
                if (active) setSrc("");
            });
        return () => {
            active = false;
        };
    }, [owner]);
    useEffect(() => {
        if (copy !== "copied") return;
        const timer = setTimeout(() => setCopy("ready"), 2200);
        return () => clearTimeout(timer);
    }, [copy]);
    return (
        <Card>
            <div className="symbol">
                {src ? (
                    <img
                        src={src}
                        alt="Tempo deposit address QR code"
                        onError={() => setSrc("")}
                    />
                ) : (
                    <span role="status">
                        {src === "" ? "QR unavailable" : "Preparing QR…"}
                    </span>
                )}
            </div>
            <figcaption>
                <span>
                    <ChainMark name="tempo" size={22} />
                    OUSD on Tempo only
                </span>
                <code dir="ltr">{owner}</code>
                <ActionButton
                    $shape="pill"
                    onClick={async () => {
                        try {
                            await navigator.clipboard.writeText(owner);
                            setCopy("copied");
                        } catch {
                            setCopy("manual");
                        }
                    }}
                >
                    <Icon
                        name={copy === "copied" ? "check" : "copy"}
                        size={16}
                    />
                    <span aria-live="polite">
                        {copy === "copied" ? "Address copied" : "Copy address"}
                    </span>
                </ActionButton>
                {copy === "manual" && (
                    <small role="status">
                        Select the address above to copy it.
                    </small>
                )}
            </figcaption>
        </Card>
    );
}

const Card = styled.figure`
    grid-column: 1 / -1;
    margin: 0;
    display: grid;
    justify-items: center;
    align-items: center;
    gap: 20px;
    text-align: center;
    .symbol {
        display: grid;
        place-items: center;
        background: ${base.color.white};
        color: ${base.color.black};
        width: min(100%, 222px);
        aspect-ratio: 1;
        overflow: hidden;
        border-radius: ${base.radius.card}px;
    }
    .symbol img {
        display: block;
        width: 100%;
        height: 100%;
    }
    figcaption {
        display: grid;
        justify-items: center;
        gap: 14px;
    }
    figcaption > span {
        display: flex;
        align-items: center;
        gap: 8px;
    }
    && code {
        font: ${base.font.size.md}px / 1.55 ${base.font.mono};
        color: var(--oc-secondary);
        max-width: 21.5ch;
        word-break: break-all;
        user-select: all;
    }
    @media (max-height: 640px) {
        gap: 12px;
        .symbol {
            width: 185px;
        }
        figcaption {
            gap: 10px;
        }
    }
    @media (min-width: 540px) and (max-height: 540px) {
        grid-template-columns: 1fr 1fr;
        .symbol {
            width: min(100%, 46svh, 185px);
        }
    }
`;
