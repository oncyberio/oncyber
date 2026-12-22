const art = {
    day: (
        <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5" />
        </>
    ),
    sunset: (
        <path d="M2 16h20M5 20h14M7 16a5 5 0 1 1 10 0M12 4v3M4 8l2 2m14-2-2 2" />
    ),
    night: <path d="M20.8 14.3A9 9 0 0 1 9.7 3.2 9 9 0 1 0 20.8 14.3Z" />,
    orbit: (
        <>
            <path d="m12 2 9 5v10l-9 5-9-5V7l9-5Zm0 20V12m9-5-9 5-9-5" />
        </>
    ),
    undo: <path d="m8 5-5 5 5 5M3 10h11a6 6 0 0 1 6 6v2" />,
    save: <path d="M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5" />,
    edit: <path d="M15 5l4 4M4 20l5-1L21 7l-4-4L5 15l-1 5Z" />,
    spark: (
        <path d="M10 3c1.1 7.6 1.8 8.3 8 10-6.2 1.4-6.9 2.4-8 9-1.2-6.6-2-7.6-8-9 6-1.7 6.8-2.4 8-10ZM19 2v6m-3-3h6" />
    ),
    rotate: <path d="M20 9a8.5 8.5 0 1 0 .2 6M20 3v6h-6" />,
};
export function Glyph({ name }: { name: keyof typeof art }) {
    return (
        <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
        >
            {art[name]}
        </svg>
    );
}
