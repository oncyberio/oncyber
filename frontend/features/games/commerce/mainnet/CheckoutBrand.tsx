import { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { scrollLogoPose } from "@features/landing-carousel/components/cyberloopMorph";
import { baseTokens as base } from "@styles/tokens";

const Brand = styled.div`
    display: flex;
    align-items: center;
    gap: ${base.radius.inset}px;
    color: ${base.color.white};
    img {
        display: block;
    }
`;

// Use the landing page's three ribbons. Only the symbol changes, and only
// while the host is waiting on the wallet or a receipt.
export function CheckoutBrand({ busy }: { busy: boolean }) {
    const [progress, setProgress] = useState(0);
    const current = useRef(0);
    useEffect(() => {
        const target = busy ? 1 : 0;
        const from = current.current;
        if (target === from) return;
        if (
            !window.matchMedia ||
            window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
            current.current = target;
            setProgress(target);
            return;
        }
        const start = performance.now();
        const duration = base.motion.enter * 2 * Math.abs(target - from);
        let frame: number;
        function step(time: number) {
            const t = Math.max(0, Math.min(1, (time - start) / duration));
            current.current = from + (target - from) * t;
            setProgress(current.current);
            if (t < 1) frame = requestAnimationFrame(step);
        }
        frame = requestAnimationFrame(step);
        return () => cancelAnimationFrame(frame);
    }, [busy]);
    return (
        <Brand data-checkout-brand>
            <OncyberMark progress={progress} />
            <img
                src="/brand/oncyber-wordmark-white.png"
                width="90"
                alt="Oncyber"
            />
        </Brand>
    );
}

export function OncyberMark({ size = 28, progress = 0 }) {
    const pose = scrollLogoPose(progress);
    return (
        <svg
            width={size}
            height={size}
            viewBox="-180 -180 360 360"
            aria-hidden="true"
            data-cyberloop-form={pose.form}
        >
            <g transform={`rotate(${pose.angle})`}>
                {pose.paths.map((path, index) => (
                    <path key={index} d={path} fill="currentColor" />
                ))}
            </g>
        </svg>
    );
}
