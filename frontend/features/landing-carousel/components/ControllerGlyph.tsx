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
                <path
                    d="M9 5.4 9.4 8.25Q9.5 9 10.25 9h3.5q.75 0 .85-.75L15 5.4"
                    strokeWidth="1.3"
                />
                <path d="M6.25 8.25v3.5M4.5 10H8" />
            </g>
            <circle cx="17.75" cy="8.25" r=".85" />
            <circle cx="16" cy="10" r=".85" />
            <circle cx="19.5" cy="10" r=".85" />
            <circle cx="17.75" cy="11.75" r=".85" />
            <circle cx="9" cy="13.5" r="1.5" />
            <circle cx="15" cy="13.5" r="1.5" />
        </svg>
    );
}
