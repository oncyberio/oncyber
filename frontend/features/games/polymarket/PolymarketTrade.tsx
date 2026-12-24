import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { watchTrades, type TradeReply, type TradeRequest } from "./host";
import { TradePanel } from "./TradePanel";

type Open = { ask: TradeRequest; reply: TradeReply; id: number };

/** The plaza's trading, on the page's side of the frame: docs/games/commerce.md. */
export function PolymarketTrade({
    frame,
    onBusyChange,
}: {
    frame: RefObject<HTMLIFrameElement>;
    onBusyChange: (busy: boolean) => void;
}) {
    const [open, setOpen] = useState<Open>();
    const count = useRef(0);
    const last = useRef<Open>();
    last.current = open;
    useEffect(() => {
        const world = frame.current;
        if (!world) return;
        const stop = watchTrades(world, (ask, reply) => {
            document.exitPointerLock?.();
            world.inert = true;
            onBusyChange(true);
            setOpen({ ask, reply, id: ++count.current });
        });
        return () => {
            stop();
            last.current?.reply.closed();
            world.inert = false;
            onBusyChange(false);
        };
    }, [frame, onBusyChange]);
    if (!open) return null;
    return createPortal(
        <TradePanel
            key={open.id}
            ask={open.ask}
            onPlaced={open.reply.placed}
            onClose={() => {
                const world = frame.current;
                setOpen(undefined);
                onBusyChange(false);
                if (world) {
                    world.inert = false;
                    if (!document.hidden) world.focus({ preventScroll: true });
                }
                open.reply.closed();
            }}
        />,
        document.body
    );
}
