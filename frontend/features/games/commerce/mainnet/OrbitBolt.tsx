import { useId } from "react";

export function OrbitBolt({ size = 30 }: { size?: number }) {
    const mask = "orbit-" + useId().replace(/:/g, "");
    const ring = "M27.5 16C35.5 16 27.2 21.5 16.3 24.35S-4 26.6 5.7 21.1";
    return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
            <defs>
                <mask id={mask}>
                    <rect width="32" height="32" fill="white" />
                    <path
                        d={ring}
                        stroke="black"
                        strokeWidth="4.5"
                        fill="none"
                    />
                </mask>
            </defs>
            <path
                fill="currentColor"
                mask={"url(#" + mask + ")"}
                d="M20 1.8c.75-.86 2.1-.1 1.72.95L18.1 12h6.05c1 0 1.48 1.15.82 1.9L10.3 30.3c-.7.8-2.02.13-1.68-.9L13 18.1H7.35c-1.02 0-1.5-1.18-.85-1.94Z"
            />
            <path
                d={ring}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.85"
                strokeLinecap="round"
            />
        </svg>
    );
}
