import type { SVGProps } from "react";

/** The pairing guide's controller, simplified for Home's small controls. */
export default function ControllerGlyph({
    size = 24,
    ...props
}: SVGProps<SVGSVGElement> & { size?: number }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
            {...props}
        >
            <g
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path d="M8 5.5C4.8 5 3.25 6 2.5 9S1 15 1 17Q1 20 3 20C4.8 20 5.35 17.6 6.75 16Q7.5 16.5 9 16.5H15Q16.5 16.5 17.25 16C18.65 17.6 19.2 20 21 20Q23 20 23 17C23 15 22.25 12 21.5 9S19.2 5 16 5.5Q12 5 8 5.5Z" />
                <path d="M7 8.75v4M5 10.75h4" />
            </g>
            <circle cx="16" cy="11.75" r="1.1" />
            <circle cx="18.5" cy="9.25" r="1.1" />
        </svg>
    );
}
