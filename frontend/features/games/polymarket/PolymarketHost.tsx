import { type RefObject, useEffect, useRef, useState } from "react";
import type { Market } from "./markets";
import type { TradingAccess } from "./regions";
import { TradePanel } from "./TradePanel";
import { watchPolymarket, type TradeResult } from "./host";

const REFRESH_MS = 30_000;

/**
 * Mounted by the game page for the Polymarket world: keeps the plaza's
 * markets live and opens the trade panel when the world names one.
 * Placing orders stays off until it is switched on for the site.
 */
export function PolymarketHost({
    frame,
    signedIn,
}: {
    frame: RefObject<HTMLIFrameElement>;
    signedIn: boolean;
}) {
    const markets = useRef<Market[]>([]);
    const [access, setAccess] = useState<TradingAccess | null>(null);
    const [open, setOpen] = useState<{
        market: Market;
        finish: (r: TradeResult) => void;
    } | null>(null);

    useEffect(() => {
        const element = frame.current;
        if (!element) return;
        const bridge = watchPolymarket(
            element,
            () => markets.current,
            (market, finish) => {
                setOpen({ market, finish });
                return () => setOpen(null);
            }
        );
        let stopped = false;
        let timer: ReturnType<typeof setTimeout>;
        const read = async () => {
            if (!document.hidden) {
                try {
                    const res = await fetch("/api/polymarket/markets");
                    const data = await res.json();
                    if (stopped) return;
                    if (data?.access) setAccess(data.access);
                    if (Array.isArray(data?.markets) && data.markets.length) {
                        markets.current = data.markets;
                        bridge.announce();
                    }
                } catch {
                    // Keep the last markets; the world shows its samples.
                }
            }
            if (!stopped) timer = setTimeout(read, REFRESH_MS);
        };
        void read();
        return () => {
            stopped = true;
            clearTimeout(timer);
            bridge.dispose();
        };
    }, [frame]);

    if (!open) return null;
    return (
        <TradePanel
            market={open.market}
            access={access}
            ordersOpen={false}
            signedIn={signedIn}
            onClose={() => open.finish("closed")}
        />
    );
}
