import React, { ReactNode, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styled from "styled-components";
import Icon from "@features/landing-carousel/components/Icon";
import { useCyberTranslation } from "@components/context/I18nContext";
import {
    sidebarScroll,
    sidebarShade,
    sidebarSurface,
} from "@styles/brand/sidebar";
import { baseTokens as base } from "@styles/tokens";
import {
    escapeInsideWindow,
    openWindow,
    StackedWindow,
} from "@utils/windowStack";

const CONTROLS =
    'button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]';

type Props = {
    title: ReactNode;
    /** Shows Back beside the title. Escape goes back too, before it closes. */
    onBack?: () => void;
    onClose: () => void;
    children: ReactNode;
};

/**
 * The shared sidebar at the right of the page, which stays in view beside
 * it. Its look is `sidebarSurface`, the same as the account and space panels.
 *
 * It keeps out of the browser's top layer (`showModal`), because what a
 * wallet opens (WalletConnect's code, the list of Solana wallets) has to
 * appear above it.
 */
export default function Sidebar({ title, onBack, onClose, children }: Props) {
    const { t } = useCyberTranslation();
    const id = useId();
    const surface = useRef<HTMLDialogElement>(null);
    const [closing, setClosing] = useState(false);
    const timer = useRef<ReturnType<typeof setTimeout>>();
    const controls = () =>
        Array.from(
            surface.current.querySelectorAll<HTMLElement>(CONTROLS)
        ).filter((control) => control.getClientRects().length > 0);

    const dismiss = () => {
        if (timer.current) return;
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
            return onClose();
        setClosing(true);
        timer.current = setTimeout(onClose, base.motion.standard);
    };
    const escape = useRef<() => void>();
    escape.current = onBack ?? dismiss;
    const [stacked] = useState<StackedWindow>(() => ({
        contains: (node) => !!surface.current?.contains(node),
        canClose: () => true,
        close: () => escape.current(),
    }));

    useEffect(() => {
        const previous = document.activeElement as HTMLElement;
        const overflow = document.body.style.overflow;
        const closeWindow = openWindow(stacked);
        document.exitPointerLock?.();
        document.body.style.overflow = "hidden";
        // The first thing to choose, or the panel when there is nothing yet.
        const aside = surface.current.querySelector("aside");
        (
            controls().find((control) => !control.closest("header")) ?? aside
        ).focus({ preventScroll: true });
        return () => {
            clearTimeout(timer.current);
            closeWindow();
            document.body.style.overflow = overflow;
            if (previous?.isConnected) previous.focus({ preventScroll: true });
        };
    }, []);

    function onKeyDown(event: React.KeyboardEvent<HTMLElement>) {
        escapeInsideWindow(stacked, event);
        if (event.defaultPrevented || event.nativeEvent.isComposing) return;
        const step =
            event.key === "Tab"
                ? event.shiftKey
                    ? -1
                    : 1
                : (event.target as HTMLElement).matches("input, textarea")
                ? 0
                : Number(event.key === "ArrowDown") -
                  Number(event.key === "ArrowUp");
        if (!step) return;
        const all = controls();
        const next = all.indexOf(document.activeElement as HTMLElement) + step;
        // Tab only needs help at the ends, where it would leave the sidebar.
        if (event.key === "Tab" && next >= 0 && next < all.length) return;
        event.preventDefault();
        all[(next + all.length) % all.length]?.focus();
    }

    return createPortal(
        <Surface
            ref={surface}
            open
            aria-modal="true"
            aria-labelledby={id}
            data-closing={closing || undefined}
            onKeyDown={onKeyDown}
            onPointerDown={(event) => {
                if (event.target === event.currentTarget) dismiss();
            }}
        >
            <aside tabIndex={-1}>
                <header>
                    {onBack && (
                        <button
                            type="button"
                            aria-label={t("Back")}
                            onClick={onBack}
                        >
                            <Icon name="back" size={18} />
                        </button>
                    )}
                    <h2 id={id}>{title}</h2>
                    <button
                        type="button"
                        aria-label={t("Close sidebar")}
                        onClick={dismiss}
                    >
                        <Icon name="close" size={20} />
                    </button>
                </header>
                <div className="sidebar-scroll">{children}</div>
            </aside>
        </Surface>,
        document.body
    );
}

const Surface = styled.dialog`
    ${sidebarSurface("right")}
    ${sidebarShade}
    /* Over the page's own controls, under what a wallet opens. */
    z-index: 100000;
    --oc-accent: var(--oc-ink);
    font: ${base.font.weight.regular} ${base.font.size.body}px / 1.5
        var(--oc-font);
    > aside:focus-visible {
        outline: none;
    }
    && :is(button, a, input):focus-visible {
        outline: ${base.focus.width}px solid var(--oc-accent);
        outline-offset: -${base.focus.width}px;
    }
    h2 {
        flex: 1;
        min-width: 0;
        margin: 0;
        font-size: 18px;
        font-weight: ${base.font.weight.medium};
        line-height: 1.4;
    }
    .sidebar-scroll {
        ${sidebarScroll}
        padding: 8px 16px 24px;
    }
    @media (max-width: ${base.breakpoint.phone}px) {
        .sidebar-scroll {
            padding-bottom: calc(24px + env(safe-area-inset-bottom, 0px));
        }
    }
`;
