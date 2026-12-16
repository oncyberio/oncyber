import { useEffect, useRef, useState, type RefObject } from "react";
import styled from "styled-components";
import dynamic from "next/dynamic";
import { isTrustedContentHostWindow } from "@features/content-host/security";
import { fromFrame } from "../../frame/frameOrigin";
import { gamePauseHeld } from "../contract/gamePause";
import { GAME_MESSAGE_PREFIX } from "../contract/gameContract";
import {
    checkout,
    isPurchaseMessage,
    type Checkout,
    type CheckoutView,
} from "./checkout";
import { CheckoutPanel, TabButton } from "./CheckoutPanel";
import {
    priceLabel,
    type Storefront,
} from "../../../../games/runtime/src/storefront";

const SignIn = dynamic(() => import("./CommerceSignIn"), {
    ssr: false,
    loading: ({ error }) => (
        <p role="status">
            {error
                ? "Couldn’t load sign-in. Close and try again."
                : "Loading sign-in…"}
        </p>
    ),
});

const Receipt = styled.div`
    position: fixed;
    pointer-events: none;
    z-index: 15;
    top: max(18px, calc(env(safe-area-inset-top) + 8px));
    right: max(16px, env(safe-area-inset-right));
    border-radius: 999px;
    background: rgba(22, 22, 22, 0.95);
    color: white;
    border: 1px solid rgba(255, 255, 255, 0.19);
    box-shadow: 0 4px 16px #0002;
    padding: 12px 18px;
    font: 500 15px/1.3 var(--oc-font, sans-serif);
`;

export function WorldCheckout({
    frame,
    title,
    cover,
    shop,
    account,
    onBusyChange,
}: {
    frame: RefObject<HTMLIFrameElement>;
    title: string;
    cover: string;
    shop: Storefront;
    account?: string | null;
    onBusyChange: (busy: boolean) => void;
}) {
    const [view, setView] = useState<CheckoutView>({ open: false });
    const [receipt, setReceipt] = useState("");
    const visit = useRef<Checkout>();
    const owner = useRef(account);
    const [canManage, setCanManage] = useState(false);
    // A non-sensitive hint avoids loading a wallet library on ordinary
    // arrivals. Manage checks the actual owner and chain before using it.
    useEffect(() => {
        setCanManage(false);
        if (!account) return;
        try {
            if (view.funds && !view.progress) {
                if (view.funds.remaining || view.funds.unexpectedApproval)
                    localStorage.setItem("oc.luna.manage", "1");
            }
            if (
                !view.wallet &&
                localStorage.getItem("oc.luna.manage") === "1"
            ) {
                let live = true;
                void import("./tempo")
                    .then((api) => api.hasLimit(account, shop))
                    .then((found) => {
                        if (live) setCanManage(found);
                    })
                    .catch(() => {});
                return () => {
                    live = false;
                };
            }
        } catch {}
    }, [account, shop, view.wallet, view.funds, view.progress]);
    const restart = useRef<() => void>();
    // Signing in completes the same pending order. Signing out or switching
    // accounts disconnects the in-memory wallet. An allowance can only be
    // restored for its own account.
    useEffect(() => {
        if (owner.current && owner.current !== account) restart.current?.();
        owner.current = account;
    }, [account]);
    useEffect(() => {
        const game = frame.current;
        const active = () => !document.hidden && isTrustedContentHostWindow();
        let timer: ReturnType<typeof setTimeout>;
        const start = () => {
            visit.current?.dispose();
            setView({ open: false });
            clearTimeout(timer);
            setReceipt("");
            visit.current = checkout(
                shop,
                setView,
                async (...args) =>
                    (await import("./tempo")).openWorldWallet(...args),
                active,
                () => owner.current || null
            );
        };
        restart.current = start;
        start();
        const receive = (event: MessageEvent) => {
            if (
                !fromFrame(event, game) ||
                event.data?.type !== GAME_MESSAGE_PREFIX + "purchase" ||
                event.ports?.length !== 1
            )
                return;
            const [port] = event.ports;
            const { request, product, cents } = event.data;
            if (typeof request !== "string" || request.length !== 36) {
                port.close();
                return;
            }
            const current = visit.current;
            const reply = (result: string) => {
                if (
                    result === "paid" &&
                    current === visit.current &&
                    game.isConnected
                ) {
                    clearTimeout(timer);
                    setReceipt(
                        "You spent " + priceLabel(shop.products[product].cents)
                    );
                    timer = setTimeout(() => setReceipt(""), 2800);
                }
                port.postMessage({
                    type: GAME_MESSAGE_PREFIX + "purchase-result",
                    request,
                    ...(result === "paid"
                        ? { bought: true, order: request }
                        : { bought: false, reason: result }),
                });
                port.close();
            };
            // An opaque game can't prove which key was pressed. Require a
            // recent gesture in the foreground and a capped world grant.
            if (
                !isPurchaseMessage(event.data) ||
                gamePauseHeld() ||
                document.activeElement !== game ||
                !navigator.userActivation?.isActive ||
                !active()
            )
                return reply("unavailable");
            port.postMessage({
                type: GAME_MESSAGE_PREFIX + "purchase-result",
                request,
                pending: true,
            });
            port.onmessage = ({ data }) => {
                if (data?.request === request && data.cancel === true)
                    current.cancel(request);
            };
            current.request(
                {
                    request,
                    product,
                    reply,
                    paying: () =>
                        port.postMessage({
                            type: GAME_MESSAGE_PREFIX + "purchase-result",
                            request,
                            pending: true,
                        }),
                },
                cents
            );
        };
        game.addEventListener("load", start);
        window.addEventListener("message", receive);
        return () => {
            game.removeEventListener("load", start);
            window.removeEventListener("message", receive);
            clearTimeout(timer);
            restart.current = undefined;
            visit.current.dispose();
            visit.current = undefined;
        };
    }, [frame, shop]);
    // The page owns input. The world's clock and ambient audio stay live.
    const busy = view.open || !!(view.product && view.progress);
    useEffect(() => {
        if (!busy) return;
        onBusyChange(true);
        return () => onBusyChange(false);
    }, [busy, onBusyChange]);
    useEffect(() => {
        if (!view.open) return;
        document.exitPointerLock?.();
        return () => {
            if (!gamePauseHeld()) frame.current?.focus();
        };
    }, [view.open, frame]);

    if (view.open)
        return (
            <CheckoutPanel
                view={view}
                title={title}
                cover={cover}
                shop={shop}
                visit={visit.current}
                signIn={account ? undefined : <SignIn />}
            />
        );
    const balance = view.funds?.unexpectedApproval
        ? "Purchases blocked"
        : priceLabel(view.funds?.remaining ?? 0) + " left";
    return (
        <>
            {view.progress && !view.wallet && (
                <Receipt role="status">{view.progress}</Receipt>
            )}
            {receipt && !view.progress && (
                <Receipt role="status" aria-live="polite">
                    {receipt}
                </Receipt>
            )}
            {canManage && !view.wallet && !busy && (
                <TabButton onClick={() => visit.current.manage()}>
                    Manage Luna Luna allowance
                </TabButton>
            )}
            {view.wallet && (
                <TabButton
                    aria-live="polite"
                    disabled={!!view.progress}
                    onClick={() => visit.current.manage()}
                >
                    {view.progress || balance + " · Manage"}
                </TabButton>
            )}
        </>
    );
}
