import Head from "next/head";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { UserContext } from "@components/context/UserContext";
import { useIsoLayoutEffect } from "@components/hooks/useIsoLayoutEffect";
import ConnectWallet from "@ui/components/ConnectWallet";
import PhoneApproval from "@features/local-players/PhoneApproval";
import { AuthServerSidePropsLite } from "@utils/authServerSideProps";

export const getServerSideProps = AuthServerSidePropsLite(({ res }) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Robots-Tag", "noindex");
    return {};
});

type Screen = {
    state:
        | "review"
        | "signed-out"
        | "waiting"
        | "expired"
        | "joined"
        | "declined"
        | "error";
    player?: number;
    name?: string;
    expiresAt?: number;
};
const storage = "oncyber:join-player";

// Keep this short-lived challenge out of query strings and sign-in redirects.
// Only the tab that opened the QR can resume after a sign-in reload.
function readTicket() {
    let code = location.hash.slice(1);
    if (location.hash)
        history.replaceState(
            history.state,
            "",
            location.pathname + location.search
        );
    try {
        code ||= sessionStorage.getItem(storage) || "";
        sessionStorage.removeItem(storage);
    } catch {}
    if (!/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(code)) return;
    const [id, phoneKey] = code.split(".");
    return { id, phoneKey };
}

export default function JoinPlayer() {
    const { user, isSignedIn } = useContext(UserContext);
    const [screen, setScreen] = useState<Screen>({ state: "waiting" });
    const [login, setLogin] = useState(false);
    const ticket = useRef<ReturnType<typeof readTicket>>();
    const pending = useRef<AbortController>();
    const send = useCallback(
        async (action: "inspect" | "approve" | "decline", name?: string) => {
            if (!ticket.current) return setScreen({ state: "expired" });
            pending.current?.abort();
            const request = (pending.current = new AbortController());
            setScreen({ state: "waiting" });
            try {
                const response = await fetch("/api/local-players/pair", {
                    method: "POST",
                    mode: "same-origin",
                    credentials: "same-origin",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ ...ticket.current, action, name }),
                    signal: request.signal,
                });
                if (!response.ok) throw Error();
                const data: Screen = await response.json();
                if (!request.signal.aborted) setScreen(data);
            } catch {
                if (!request.signal.aborted) setScreen({ state: "error" });
            }
        },
        []
    );
    useIsoLayoutEffect(() => {
        ticket.current ??= readTicket();
        void send("inspect");
        return () => pending.current?.abort();
    }, [send, isSignedIn, user?.id]);
    useEffect(() => {
        if (screen.expiresAt) {
            const timer = setTimeout(
                () => setScreen({ state: "expired" }),
                Math.max(0, screen.expiresAt - Date.now())
            );
            return () => clearTimeout(timer);
        }
        if (["expired", "declined", "joined"].includes(screen.state)) {
            ticket.current = undefined;
            setLogin(false);
            try {
                sessionStorage.removeItem(storage);
            } catch {}
        }
    }, [screen]);
    const onSignIn = () => {
        const { id, phoneKey } = ticket.current;
        try {
            sessionStorage.setItem(storage, id + "." + phoneKey);
        } catch {}
        setLogin(true);
    };
    return (
        <>
            <Head>
                <title>Join a local game · Oncyber</title>
            </Head>
            <PhoneApproval
                state={screen.state}
                player={screen.player}
                host={
                    "Oncyber #" +
                    (ticket.current?.id.slice(0, 4).toUpperCase() ?? "")
                }
                name={screen.name}
                onApprove={() => void send("approve", screen.name)}
                onSignIn={onSignIn}
                onDecline={() => void send("decline")}
                onRetry={() => void send("inspect")}
            />
            {login && <ConnectWallet open toggle={() => setLogin(false)} />}
        </>
    );
}
