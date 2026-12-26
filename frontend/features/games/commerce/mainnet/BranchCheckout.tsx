import { useCyberTranslation } from "@components/context/I18nContext";
import { useEffect, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import styled from "styled-components";
import Icon from "@features/landing-carousel/components/Icon";
import { baseTokens as base } from "@styles/tokens";
import {
    ActionButton,
    GameGlass,
    GameMark,
} from "../../interface/gameControls";
import {
    connectFrame,
    foreground,
    type Offer,
    type Result,
} from "../social/bridge";
import { CheckoutBrand } from "./CheckoutBrand";
import { openCheckout } from "./checkoutChannel";
import { catalog } from "./terms";

const Prompt = styled(GameGlass)`
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    z-index: 10030;
    display: grid;
    gap: 16px;
    box-sizing: border-box;
    width: min(340px, 100vw - 32px);
    max-height: calc(100dvh - 32px);
    overflow-y: auto;
    border-radius: ${base.radius.panel}px;
    padding: 20px;
    header {
        display: flex;
        align-items: center;
        justify-content: space-between;
    }
    p {
        margin: 0;
        line-height: 1.45;
        font-weight: ${base.font.weight.regular};
    }
`;

type PromptState = {
    waiting: boolean;
    resume(): void;
    cancel(): void;
};

// Branches may suggest one catalog item. Only the trusted checkout handles
// sign-in, payment confirmation and receipt verification.
export function BranchCheckout({
    frame,
    host,
    onBusyChange,
}: {
    frame: RefObject<HTMLIFrameElement>;
    host: string;
    onBusyChange: (busy: boolean) => void;
}) {
    const { t } = useCyberTranslation();
    const [prompt, setPrompt] = useState<PromptState>();
    useEffect(() => {
        const game = frame.current;
        if (!game || window !== window.top) return;
        let order: Offer | undefined;
        let popup: ReturnType<typeof openCheckout>;
        let keepAlive: ReturnType<typeof setInterval>;
        let blocked: ReturnType<typeof setTimeout>;

        function finish(result: Result, abort = false) {
            if (!order) return;
            const offer = order;
            order = undefined;
            clearInterval(keepAlive);
            clearTimeout(blocked);
            if (abort) popup?.close();
            popup = null;
            setPrompt(undefined);
            game.removeAttribute("inert");
            onBusyChange(false);
            offer.finish(result);
            if (game.isConnected && foreground()) game.focus();
        }
        const cancel = () => finish({ ok: false, reason: "cancelled" }, true);
        function start(offer: Offer) {
            if (order) return offer.finish({ ok: false, reason: "busy" });
            if (
                offer.action !== "buy" ||
                offer.product !== "lemonade" ||
                !foreground() ||
                game.hasAttribute("inert")
            )
                return offer.finish({ ok: false, reason: "unavailable" });
            order = offer;
            document.exitPointerLock?.();
            game.setAttribute("inert", "");
            onBusyChange(true);
            keepAlive = setInterval(() => offer.keepOpen?.(), 60000);
            blocked = setTimeout(cancel, 120000);

            // Use the original keypress. Retry a blocked popup only on a
            // click in the host, and never restart an existing checkout.
            function resume() {
                if (order !== offer || !foreground()) return;
                if (popup) return popup.focus();
                popup = openCheckout(host, (paid) => {
                    if (order !== offer) return;
                    finish(
                        paid ? { ok: true } : { ok: false, reason: "failed" }
                    );
                });
                if (popup) clearTimeout(blocked);
                setPrompt({ waiting: !!popup, resume, cancel });
            }
            resume();
        }
        const disconnect = connectFrame(
            game,
            catalog,
            start,
            (id) => {
                if (order?.request === id) cancel();
            },
            cancel
        );
        window.addEventListener("pagehide", cancel);
        return () => {
            window.removeEventListener("pagehide", cancel);
            disconnect();
        };
    }, [frame, host, onBusyChange]);

    if (!prompt) return null;
    const { name, cents } = catalog.lemonade;
    return createPortal(
        <Prompt
            data-game-overlay="purchase"
            role="dialog"
            aria-label={t("PAYMENT_FOR", { item: "Luna Luna" })}
            onKeyDown={(event) => {
                if (event.key === "Escape") prompt.cancel();
            }}
        >
            <header>
                <CheckoutBrand busy={prompt.waiting} />
                <GameMark
                    aria-label={t("CANCEL_PAYMENT")}
                    onClick={prompt.cancel}
                >
                    <Icon name="close" size={18} />
                </GameMark>
            </header>
            <div>
                {name} · {cents}¢
                <p role="status">
                    {prompt.waiting
                        ? t("FINISH_PAYMENT_WINDOW")
                        : t("ALLOW_PAYMENT_WINDOW")}
                </p>
            </div>
            <ActionButton
                $variant="white"
                type="button"
                autoFocus={!prompt.waiting}
                onClick={prompt.resume}
            >
                {prompt.waiting
                    ? t("RETURN_TO_PAYMENT")
                    : t("PAY_PRICE", { price: cents + "¢" })}
            </ActionButton>
        </Prompt>,
        document.body
    );
}
