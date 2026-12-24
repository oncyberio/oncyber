import {
    useLayoutEffect,
    useRef,
    useSyncExternalStore,
    type RefObject,
} from "react";
import { createPortal } from "react-dom";
import styled from "styled-components";
import { lobbyTokens } from "@styles/tokens";
import {
    nativePhoneControlsQuery,
    phoneHeaderRight,
} from "@features/content-host/experienceChrome";

export type PendingCheckout = { name: string; image: string };
type Slot = {
    target: HTMLSpanElement;
    account: string;
    item?: PendingCheckout;
};

// The native checkout makes the navbar inert. Let the signed-in header
// portal one matching hit target into it, keeping the live profile in place.
// Only the mounted review owns this slot. No orders or wallet handles persist.
let current: Slot | undefined;
const listeners = new Set<() => void>();
const subscribe = (update: () => void) => {
    listeners.add(update);
    return () => {
        listeners.delete(update);
    };
};
function publish(slot?: Slot) {
    current = slot;
    listeners.forEach((update) => update());
}
export function useCheckoutProfile(account?: string) {
    const slot = useSyncExternalStore(
        subscribe,
        () => current,
        () => undefined
    );
    return account && slot?.account === account ? slot : undefined;
}

export function CheckoutProfile({
    account,
    item,
}: {
    account?: string;
    item?: PendingCheckout;
}) {
    const ref = useRef<HTMLSpanElement>(null);
    useLayoutEffect(() => {
        if (!account || !ref.current) return;
        const slot = { account, target: ref.current, item };
        publish(slot);
        return () => {
            if (current === slot) publish();
        };
    }, [account, item?.name, item?.image]);
    return account ? <Target ref={ref} /> : null;
}

export function ProfileTrigger({
    slot,
    profile,
    label,
    controls,
    open,
    onOpen,
}: {
    slot: Slot;
    profile: RefObject<HTMLButtonElement>;
    label: string;
    controls: string;
    open: boolean;
    onOpen(): void;
}) {
    const ref = useRef<HTMLButtonElement>(null);
    useLayoutEffect(() => {
        const source = profile.current;
        const button = ref.current;
        if (!source || !button) return;
        const align = () => {
            button.style.width = source.offsetWidth + "px";
            button.style.height = Math.max(44, source.offsetHeight) + "px";
        };
        align();
        const observer =
            typeof ResizeObserver === "function" && new ResizeObserver(align);
        if (observer) observer.observe(source);
        return () => {
            if (observer) observer.disconnect();
        };
    }, [profile, slot]);
    return createPortal(
        <button
            type="button"
            ref={ref}
            aria-label={label}
            aria-haspopup="dialog"
            aria-controls={controls}
            aria-expanded={open}
            onClick={onOpen}
        />,
        slot.target
    );
}

const Target = styled.span`
    display: none;
    body:has([data-experience-chrome] > header[data-immersive]) & {
        grid-area: 1 / 1;
        align-self: stretch;
        justify-self: stretch;
        display: flex;
        align-items: center;
        justify-content: flex-end;
        pointer-events: none;
        --inset: ${lobbyTokens.header.experienceGutter}px;
        @media ${nativePhoneControlsQuery} {
            --inset: ${phoneHeaderRight};
        }
        /* Keep the left close button clear even for a long username. */
        margin: 0 calc(var(--inset) - var(--checkout-edge) - var(--gap) - 1px) 0
            48px;
    }
    > button {
        max-width: 100%;
        border: 0;
        border-radius: var(--oc-radius-control);
        padding: 0;
        pointer-events: auto;
        background: transparent;
        color: var(--oc-ink);
    }
`;
