import {
    useEffect,
    useState,
    useSyncExternalStore,
    type ReactNode,
} from "react";
import styled from "styled-components";
import { baseTokens as base, lobbyTokens as lobby } from "@styles/tokens";
import {
    currentFamily,
    lastDevice,
    onDeviceChange,
    type PadFamily,
} from "../../../games/runtime/src/pad";
import { padGlyph } from "../../../games/runtime/src/padGlyphs";

const inHand = () => lastDevice() === "gamepad";
const never = () => false;

/** The controller in the visitor's hands, or null while they use anything else. */
export function usePadInHand(): PadFamily | null {
    const held = useSyncExternalStore(onDeviceChange, inHand, never);
    const [family, setFamily] = useState<PadFamily>("generic");
    useEffect(() => {
        const read = () => setFamily(currentFamily());
        if (held) read();
        window.addEventListener("gamepadconnected", read);
        return () => window.removeEventListener("gamepadconnected", read);
    }, [held]);
    return held ? family : null;
}

/** A button's own picture: Cross on a PlayStation pad, A on an Xbox one. */
export function PadGlyph({
    name,
    family,
    exact = false,
}: {
    name: string;
    family: PadFamily;
    exact?: boolean;
}) {
    return (
        <span
            className="pad-glyph"
            // Drawn by our own padGlyph; nothing of the visitor's goes in.
            dangerouslySetInnerHTML={{
                __html: padGlyph(name, family, { exact }),
            }}
        />
    );
}

/**
 * A control's icon, or the button that does the same while a controller is in
 * the visitor's hands: `menu-back` on a cross or an arrow back, `menu-select`
 * on what a press would do.
 */
export function PadOr({
    name,
    children,
}: {
    name: string;
    children?: ReactNode;
}) {
    const family = usePadInHand();
    return family ? <PadGlyph name={name} family={family} /> : <>{children}</>;
}

export type PadHint = [label: string, ...buttons: string[]];

/** The buttons that work here, in one quiet line. */
export function PadHintLine({
    hints,
    family,
    className,
}: {
    hints: PadHint[];
    family: PadFamily;
    className?: string;
}) {
    return (
        <Line role="note" className={className} data-pad-hints="">
            {hints.map(([label, ...buttons]) => (
                <span key={label}>
                    {buttons.map((name) => (
                        <PadGlyph key={name} name={name} family={family} />
                    ))}
                    {label}
                </span>
            ))}
        </Line>
    );
}

const Line = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 20px;
    color: ${lobby.color.secondary};
    font-family: ${base.font.sans};
    font-size: ${base.font.size.sm}px;
    line-height: 20px;
    white-space: nowrap;
    > span {
        display: inline-flex;
        align-items: center;
        gap: 6px;
    }
    .pad-glyph {
        display: inline-flex;
        font-size: 20px;
        color: ${lobby.color.ink};
    }
`;
