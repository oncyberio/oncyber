import React, { useContext, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { UserContext } from "@components/context/UserContext";
import CommerceSignIn from "../CommerceSignIn";
import { css } from "./panel";
import { keepPrint } from "./handoff";
import type { Offer } from "./sepolia/postcard";

type Props = {
    canvas: HTMLCanvasElement;
    offer: Offer;
    close: () => void;
    signal: AbortSignal;
};
function GuestPanel({ canvas, offer, close, signal }: Props) {
    const { isAnonymous } = useContext(UserContext);
    const photo = useRef<HTMLDivElement>(null);
    useEffect(() => {
        photo.current?.append(canvas);
        return () => canvas.remove();
    }, [canvas]);
    return (
        <dialog
            open
            className="oc-moment"
            aria-label="Collect your Moment"
            onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Escape") close();
            }}
        >
            <style>
                {css +
                    `
            dialog.oc-moment[open]{z-index:1000}
            .oc-moment .signin .actions{margin:0 0 10px}
            .oc-moment .signin button{width:100%}
            .oc-moment .signin button:disabled{opacity:.65}
            .oc-moment .guest-print canvas{width:100%;display:block;border-radius:var(--oc-radius-inset)}
        `}
            </style>
            <header>
                <h2>Collect your Moment</h2>
                <button
                    autoFocus
                    className="icon"
                    aria-label="Back to gallery"
                    onClick={close}
                >
                    ×
                </button>
            </header>
            <div className="body">
                <div className="guest-print" ref={photo} />
                <section>
                    <h3>Schießbude · Luna Luna</h3>
                    <strong>
                        {offer.score.toLocaleString("en-US")} pts · {offer.cans}{" "}
                        cans
                    </strong>
                </section>
                <section className="signin">
                    <h3>Sign in to Oncyber</h3>
                    <CommerceSignIn
                        onAccount={(account) => {
                            if (signal.aborted) return;
                            keepPrint(account, canvas, offer);
                            if (isAnonymous) location.reload();
                        }}
                    />
                    <p>
                        Use Google to create a Privy wallet or sign in with
                        Ethereum. You can request test ETH while spots last.
                    </p>
                    <small>
                        This tab keeps your print briefly through sign-in. You
                        choose whether to publish it.
                    </small>
                </section>
            </div>
            <footer>
                <small>Ethereum Sepolia · Test ETH only</small>
                <div className="actions">
                    <button
                        onClick={() => {
                            const link = document.createElement("a");
                            link.download =
                                "luna-luna-gallery-" + offer.score + ".png";
                            link.href = canvas.toDataURL("image/png");
                            link.click();
                        }}
                    >
                        Save PNG
                    </button>
                    <button onClick={close}>Back to gallery</button>
                </div>
            </footer>
        </dialog>
    );
}
export function guestPanel(props: Props) {
    return createPortal(<GuestPanel {...props} />, document.body);
}
