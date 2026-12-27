import React, {
    ReactNode,
    useEffect,
    useId,
    useLayoutEffect,
    useRef,
    useState,
} from "react";
import { createPortal } from "react-dom";
import styled from "styled-components";
import { PadOr } from "@features/controller/PadGlyph";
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

/**
 * The last sidebar that went, and when. One that comes right after it, at
 * the same side, stands in its place: it doesn't slide in once more.
 */
let last = { side: "", at: -Infinity };
const SWAP_MS = 60;

type Props = {
    id?: string;
    /** Turn it off to play the way out, which ends with `onClose`. */
    open?: boolean;
    title: ReactNode;
    /** In the title's row, such as how many people are in. */
    note?: ReactNode;
    side?: "left" | "right";
    /** Dims the page. Off when the page beside it is part of what is shown. */
    shade?: boolean;
    /**
     * Opened from an open payment, which is in the browser's top layer. It
     * goes there too, to be over it, and has its size.
     */
    overCheckout?: boolean;
    /** Shows Back beside the title. Escape goes back too, before it closes. */
    onBack?: () => void;
    onClose: () => void;
    children: ReactNode;
    /** Marks for the page's own input code. */
    [mark: `data-${string}`]: string | number | undefined;
};

/**
 * The shared sidebar at one side of the page, which stays in view beside
 * it. Its look is `sidebarSurface`, the same as the account and space panels.
 *
 * It keeps out of the browser's top layer (`showModal`), because what a
 * wallet opens (WalletConnect's code, the list of Solana wallets) has to
 * appear above it.
 */
export default function Sidebar({
    id,
    open = true,
    title,
    note,
    side = "right",
    shade = true,
    overCheckout = false,
    onBack,
    onClose,
    children,
    ...marks
}: Props) {
    const { t } = useCyberTranslation();
    const titleId = useId();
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
    useEffect(() => {
        if (!open) dismiss();
    }, [open]);
    const [stacked] = useState<StackedWindow>(() => ({
        contains: (node) => !!surface.current?.contains(node),
        canClose: () => true,
        close: () => escape.current(),
    }));

    useLayoutEffect(() => {
        if (last.side === side && performance.now() - last.at < SWAP_MS)
            surface.current.dataset.inPlace = "";
        return () => {
            last = { side, at: performance.now() };
        };
    }, []);

    useEffect(() => {
        const previous = document.activeElement as HTMLElement;
        if (overCheckout) surface.current.showModal();
        const overflow = document.body.style.overflow;
        const closeWindow = openWindow(stacked);
        document.exitPointerLock?.();
        document.body.style.overflow = "hidden";
        // What most people come for, else the first thing to choose, or the
        // panel when there is nothing yet.
        const inside = controls().filter((el) => !el.closest("header"));
        (
            inside.find((el) => el.matches("[data-preferred]")) ??
            inside[0] ??
            surface.current.querySelector("aside")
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
        // The page beneath keeps its own shortcuts to itself meanwhile.
        event.stopPropagation();
        const step =
            event.key === "Tab"
                ? event.shiftKey
                    ? -1
                    : 1
                : (event.target as HTMLElement).matches("input, textarea")
                ? 0
                : Number(/^Arrow(Down|Right)$/.test(event.key)) -
                  Number(/^Arrow(Up|Left)$/.test(event.key));
        if (!step) return;
        const all = controls();
        const next = all.indexOf(document.activeElement as HTMLElement) + step;
        // Tab only needs help at the ends, where it would leave the sidebar.
        if (event.key === "Tab" && next >= 0 && next < all.length) return;
        event.preventDefault();
        all[(next + all.length) % all.length]?.focus();
    }

    const cross = <Icon name="close" size={20} />;
    return createPortal(
        <Surface
            {...marks}
            id={id}
            $side={side}
            $shade={shade && !overCheckout}
            ref={surface}
            open={!overCheckout}
            aria-modal="true"
            aria-labelledby={titleId}
            data-checkout={overCheckout || undefined}
            data-closing={closing || undefined}
            onCancel={(event) => {
                event.preventDefault();
                escape.current();
            }}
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
                            <PadOr name="menu-back">
                                <Icon name="back" size={18} />
                            </PadOr>
                        </button>
                    )}
                    <h2 id={titleId}>{title}</h2>
                    {note && <small>{note}</small>}
                    <button
                        type="button"
                        aria-label={t("Close sidebar")}
                        onClick={dismiss}
                    >
                        {onBack ? (
                            cross
                        ) : (
                            <PadOr name="menu-back">{cross}</PadOr>
                        )}
                    </button>
                </header>
                <div className="sidebar-scroll">{children}</div>
            </aside>
        </Surface>,
        document.body
    );
}

const Surface = styled.dialog<{ $side: "left" | "right"; $shade: boolean }>`
    ${({ $side }) => sidebarSurface($side)}
    ${({ $shade }) => $shade && sidebarShade}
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
        font-size: 16px;
        font-weight: ${base.font.weight.medium};
        line-height: 1.5;
        letter-spacing: normal;
    }
    header small {
        color: var(--oc-muted);
        font-size: ${base.font.size.md}px;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
    }
    .pad-glyph {
        display: inline-flex;
        font-size: 22px;
    }
    .sidebar-scroll {
        ${sidebarScroll}
        padding: 8px 16px 24px;
    }
    &[data-in-place]:not([data-closing]),
    &[data-in-place]:not([data-closing]) > aside {
        animation: none;
    }
    &[data-checkout] {
        padding: var(--checkout-edge);
        > aside {
            width: var(--checkout-width);
            border-radius: var(--checkout-radius);
        }
    }
    @media (max-width: ${base.breakpoint.phone}px) {
        /* The smallest phone keeps a title and its note on one line. */
        > aside > header {
            gap: 12px;
        }
        .sidebar-scroll {
            padding-bottom: calc(24px + env(safe-area-inset-bottom, 0px));
        }
    }
`;
