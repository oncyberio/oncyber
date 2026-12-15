import {
    useEffect,
    useRef,
    useState,
    type MouseEvent,
    type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { GameControl } from "../interface/gameControls";
import dynamic from "next/dynamic";
import { isTrustedContentHostWindow } from "@features/content-host/security";
import { fromFrame } from "../../frame/frameOrigin";
import { gamePauseHeld, holdGamePause } from "../contract/gamePause";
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

const SignIn = dynamic(() => import("@ui/components/ConnectWallet"), {
    ssr: false,
});

export function WorldCheckout({
    frame,
    title,
    cover,
    shop,
    signedIn,
    offer,
}: {
    frame: RefObject<HTMLIFrameElement>;
    title: string;
    cover: string;
    shop: Storefront;
    signedIn: boolean;
    /** For pre-SDK worlds, accept purchases only through the host's button. */
    offer?: { product: string; anchor: HTMLElement | null };
}) {
    const [view, setView] = useState<CheckoutView>({ open: false });
    const [login, setLogin] = useState(false);
    const visit = useRef<Checkout>();
    const hostOnly = !!offer;
    const [purchases, setPurchases] = useState(0);
    useEffect(() => {
        const game = frame.current;
        const active = () => !document.hidden && isTrustedContentHostWindow();
        const start = () => {
            visit.current?.dispose();
            setView({ open: false });
            setPurchases(0);
            setLogin(false);
            visit.current = checkout(
                shop,
                setView,
                async (...args) =>
                    (await import("./tempo")).openWorldWallet(...args),
                active
            );
        };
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
            const reply = (result: string) => {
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
            // recent gesture in the foreground and explicit per-visit consent.
            if (
                hostOnly ||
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
            const current = visit.current;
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
            visit.current.dispose();
        };
    }, [frame, shop, hostOnly]);
    useEffect(() => {
        if (!view.open && !login) return;
        document.exitPointerLock?.();
        const release = holdGamePause();
        return () => {
            release();
            if (!gamePauseHeld()) frame.current?.focus();
        };
    }, [view.open, login, frame]);

    if (login)
        return (
            <SignIn
                open
                toggle={() => setLogin(false)}
                noShowClose={false}
                fullScreenMobile={false}
                skipRedirectToAccount
            />
        );
    if (view.open)
        return (
            <CheckoutPanel
                view={view}
                title={title}
                cover={cover}
                shop={shop}
                visit={visit.current}
                signIn={
                    signedIn
                        ? undefined
                        : () => {
                              visit.current.close();
                              setLogin(true);
                          }
                }
            />
        );
    const item = offer && shop.products[offer.product];
    function buy(event: MouseEvent<HTMLButtonElement>) {
        if (!event.isTrusted || gamePauseHeld() || !offer?.anchor?.isConnected)
            return;
        visit.current?.request(
            {
                request: crypto.randomUUID(),
                product: offer.product,
                reply(result) {
                    if (result !== "paid") return;
                    setPurchases((count) => count + 1);
                    if (!gamePauseHeld()) frame.current?.focus();
                },
            },
            item.cents
        );
    }
    const receipt = purchases
        ? `${purchases} ${purchases === 1 ? "bottle" : "bottles"} · `
        : "";
    const balance = view.funds?.unexpectedApproval
        ? "Purchases blocked"
        : receipt + priceLabel(view.funds?.remaining ?? 0) + " left";
    return (
        <>
            {item &&
                offer.anchor &&
                createPortal(
                    <GameControl
                        disabled={!!view.progress || !!view.stopped}
                        onClick={buy}
                    >
                        {item.name} · {priceLabel(item.cents)}
                    </GameControl>,
                    offer.anchor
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
