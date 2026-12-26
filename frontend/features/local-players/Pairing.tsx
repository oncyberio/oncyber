import { useEffect, useState, useRef } from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import { ActionButton } from "@styles/brand";
import { useLocalPlayers, type PairCode } from "./LocalPlayers";

type Phase =
    | "loading"
    | "expired"
    | "declined"
    | "error"
    | { src: string; screen?: string };

export default function Pairing({
    controller,
    characterId,
    back,
    complete,
}: {
    controller: number;
    characterId?: string;
    back: () => void;
    complete: () => void;
}) {
    const { t } = useCyberTranslation();
    const {
        session: { pair },
    } = useLocalPlayers();
    const [phase, setPhase] = useState<Phase>("loading");
    const [attempt, setAttempt] = useState(0);
    const request = useRef(pair);
    request.current = pair;
    const done = useRef(complete);
    done.current = complete;
    useEffect(() => {
        const cancel = new AbortController();
        const { signal } = cancel;
        let timer: number;
        function stop(reason: "error" | "expired" | "declined") {
            if (signal.aborted) return;
            cancel.abort();
            setPhase(reason);
        }
        async function draw({ url, expiresAt, screen }: PairCode) {
            if (signal.aborted) return;
            try {
                const link = new URL(url);
                if (
                    !["http:", "https:"].includes(link.protocol) ||
                    link.origin !== location.origin ||
                    link.username ||
                    link.password ||
                    !Number.isFinite(expiresAt)
                )
                    return stop("error");
                if (expiresAt <= Date.now()) return stop("expired");
                timer = window.setTimeout(
                    () => stop("expired"),
                    expiresAt - Date.now()
                );
                const qr = await import("qrcode");
                const svg = await qr.default.toString(link.href, {
                    type: "svg",
                    margin: 4,
                    errorCorrectionLevel: "M",
                });
                if (!signal.aborted)
                    setPhase({
                        src: "data:image/svg+xml," + encodeURIComponent(svg),
                        screen,
                    });
            } catch {
                stop("error");
            }
        }
        async function start() {
            try {
                await request.current(controller, draw, signal, characterId);
                if (!signal.aborted) done.current();
            } catch (error) {
                stop(
                    error?.message === "declined" ||
                        error?.message === "expired"
                        ? error.message
                        : "error"
                );
            }
        }
        // Starting a request on the next tick avoids double issuance when
        // React mounts the same effect twice during development.
        void Promise.resolve().then(() => {
            if (!signal.aborted) void start();
        });
        return () => {
            window.clearTimeout(timer);
            cancel.abort();
        };
    }, [controller, attempt, characterId]);
    const retry =
        phase === "expired" || phase === "declined" || phase === "error";
    return (
        <>
            <div className="scan" role="status">
                {typeof phase === "object" ? (
                    <>
                        <img
                            alt={t("Scan to join this screen")}
                            src={phase.src}
                        />
                        {phase.screen && (
                            <strong>Oncyber #{phase.screen}</strong>
                        )}
                        <p>
                            {t("Scan with your phone and confirm on Oncyber.")}
                        </p>
                    </>
                ) : phase === "loading" ? (
                    t("Getting your code…")
                ) : phase === "expired" ? (
                    t("Code expired")
                ) : phase === "declined" ? (
                    t("Invite declined")
                ) : (
                    t("Couldn’t connect. Try again.")
                )}
            </div>
            {retry && (
                <ActionButton
                    $variant="white"
                    $shape="pill"
                    onClick={() => {
                        setPhase("loading");
                        setAttempt((a) => a + 1);
                    }}
                >
                    {t("Get a new code")}
                </ActionButton>
            )}
            <ActionButton $shape="pill" data-pair-back="" onClick={back}>
                {t("Back")}
            </ActionButton>
        </>
    );
}
