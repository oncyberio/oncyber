/** Summer on the game cards, with the shades cut out at icon size. */
export default function SummerIcon({ size }: { size?: number }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            aria-hidden="true"
            fill="currentColor"
        >
            <path
                fillRule="evenodd"
                d="M12 2.5C5.8 2.5 2 6.3 2 12S5.8 21.5 12 21.5 22 17.7 22 12 18.2 2.5 12 2.5ZM5 9q-1.1 0-.9 1.2l.5 2.6q.3 1.6 2.1 1.6H9q1.5 0 2-1.7l.4-1.4h1.2l.4 1.4q.5 1.7 2 1.7h2.3q1.8 0 2.1-1.6l.5-2.6q.2-1.2-.9-1.2Z"
            />
        </svg>
    );
}
