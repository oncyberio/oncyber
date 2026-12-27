import { SVGProps } from "react";

export type IconName =
    | "people"
    | "wallet"
    | "edit"
    | "copy"
    | "refresh"
    | "signout"
    | "search"
    | "user"
    | "arrow"
    | "down"
    | "up"
    | "filter"
    | "grid"
    | "cylinder"
    | "close"
    | "shuffle"
    | "globe"
    | "chevron"
    | "check"
    | "back"
    | "forward"
    | "sound"
    | "muted"
    | "play"
    | "plus"
    | "portal"
    | "gallery"
    | "scan"
    | "game"
    | "folder"
    | "book"
    | "help"
    | "signin"
    | "mail"
    | "pin"
    | "pushpin"
    | "chat"
    | "language"
    | "invite"
    | "link"
    | "share"
    | "settings"
    | "more"
    | "controller"
    | "smile"
    | "lock"
    | "easel"
    | "wand";
const paths: Record<IconName, JSX.Element> = {
    people: (
        <>
            <circle cx="9" cy="8" r="3" />
            <path d="M3 21v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2" />
        </>
    ),
    edit: (
        <path d="m4 16 12-12a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20l-5 1 1-5Zm10-10 4 4" />
    ),
    copy: (
        <>
            <rect x="8" y="8" width="12" height="13" rx="2" />
            <path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v10a1 1 0 0 0 1 1h1" />
        </>
    ),
    refresh: (
        <path d="M20 5v5h-5M4 19v-5h5m10.75-4A8 8 0 0 0 5 8m-.75 6A8 8 0 0 0 19 16" />
    ),
    wallet: (
        <>
            <path d="M20 8V5H6a3 3 0 0 0 0 6h14v9H6a3 3 0 0 1-3-3V8M20 11h-5v5h5" />
            <circle cx="16.5" cy="13.5" r=".5" />
        </>
    ),
    signout: (
        <>
            <path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5M10 12h11m-4-4 4 4-4 4" />
        </>
    ),
    user: (
        <>
            <circle cx="12" cy="7" r="3.5" />
            <path d="M5 21v-2a7 7 0 0 1 14 0v2" />
        </>
    ),
    search: (
        <>
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m16 16 4 4" />
        </>
    ),
    arrow: (
        <>
            <path d="M5 19 19 5M5 5h14v14" />
        </>
    ),
    down: <path d="M12 4v16m-6-6 6 6 6-6" />,
    up: <path d="M12 20V4m-6 6 6-6 6 6" />,
    filter: (
        <>
            <path d="M4 7h7m4 0h5M4 17h3m4 0h9" />
            <circle cx="13" cy="7" r="2" />
            <circle cx="9" cy="17" r="2" />
        </>
    ),
    grid: (
        <>
            <rect x="4" y="4" width="6" height="6" rx="1" />
            <rect x="14" y="4" width="6" height="6" rx="1" />
            <rect x="4" y="14" width="6" height="6" rx="1" />
            <rect x="14" y="14" width="6" height="6" rx="1" />
        </>
    ),
    cylinder: (
        <>
            <ellipse cx="12" cy="5" rx="8" ry="3" />
            <path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0M12 8v14" />
        </>
    ),
    close: <path d="m6 6 12 12M6 18 18 6" />,
    shuffle: (
        <>
            <path d="M3 6h3c5 0 7 12 12 12h3m-4-4 4 4-4 4M3 18h3c2 0 3-2 4-4m4-4c1-2 2-4 4-4h3m-4-4 4 4-4 4" />
        </>
    ),
    globe: (
        <>
            <circle cx="12" cy="12" r="9" />
            <ellipse cx="12" cy="12" rx="4" ry="9" />
            <path d="M3 12h18" />
        </>
    ),
    plus: <path d="M12 5v14M5 12h14" />,
    portal: (
        <>
            <ellipse cx="12" cy="12" rx="6" ry="9" />
            <path d="M12 3c-2 3-2 15 0 18" />
        </>
    ),
    gallery: (
        <>
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="m3 16 5-5 4 4 3-3 6 6" />
        </>
    ),
    scan: (
        <>
            <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" />
            <circle cx="12" cy="12" r="3" />
        </>
    ),
    game: (
        <>
            <rect x="3" y="7" width="18" height="11" rx="4" />
            <path d="M8 10.5v4M6 12.5h4" />
            <circle cx="15.5" cy="12" r=".6" />
            <circle cx="17.5" cy="14" r=".6" />
        </>
    ),
    folder: (
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
    ),
    book: (
        <>
            <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3Z" />
            <path d="M5 17a3 3 0 0 1 3-3h11" />
        </>
    ),
    help: (
        <>
            <circle cx="12" cy="12" r="9" />
            <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6" />
            <circle cx="12" cy="17" r=".6" />
        </>
    ),
    signin: (
        <>
            <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
            <path d="M3 12h11m-4-4 4 4-4 4" />
        </>
    ),
    mail: (
        <>
            <rect x="3" y="5" width="18" height="14" rx="2.5" />
            <path d="m4 7.5 8 6 8-6" />
        </>
    ),
    pin: (
        <>
            <path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11Z" />
            <circle cx="12" cy="10" r="2" />
        </>
    ),
    pushpin: (
        <path d="M8 3.5h8M9.5 3.5v5.2L6.5 12v2.5h11V12l-3-3.3V3.5M12 14.5v6" />
    ),
    chat: (
        <path d="M7 4h10a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-7l-5 3v-3.5A4 4 0 0 1 3 14V8a4 4 0 0 1 4-4zM8 11h.1M12 11h.1M16 11h.1" />
    ),
    language: (
        <path d="M3 6h11M8.5 3.5V6M12 6c-1 3.8-3.8 6.6-8 8M6 9.5c1.3 2.1 3 3.5 5.3 4.3M12.5 20.5l4.2-10 4.3 10M14 17.2h5.6" />
    ),
    invite: (
        <>
            <circle cx="8.5" cy="7" r="3.5" />
            <path d="M2 20v-1a6.5 6.5 0 0 1 13 0v1M15.5 11.5h6m-3-3v6" />
        </>
    ),
    link: (
        <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" />
    ),
    share: (
        <path d="M12 15V3.5M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    ),
    chevron: <path d="m6 9 6 6 6-6" />,
    check: <path d="m5 12 4 4L19 6" />,
    forward: <path d="M4 12h16m-6-6 6 6-6 6" />,
    sound: (
        <path d="M3 9v6h4l5 4V5L7 9zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14" />
    ),
    muted: <path d="M3 9v6h4l5 4V5L7 9zM16 9l6 6m-6 0 6-6" />,
    play: <path d="m7 4 13 8-13 8Z" />,
    back: <path d="M20 12H4m6-6-6 6 6 6" />,
    settings: (
        <>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-2.82 1.18V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0-1.18-2.82H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 10 3.17V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 2.82 1.18l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 20.83 10H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </>
    ),
    more: <path d="M5 12h.1M12 12h.1M19 12h.1" strokeWidth="2.6" />,
    controller: (
        <>
            <path d="M7.5 7C5 7 4 8.2 3.3 10.6 2.7 12.8 2 14.6 2 16.2 2 18 2.9 19 4.2 19c1.6 0 2.2-1.6 3.3-3h9c1.1 1.4 1.7 3 3.3 3 1.3 0 2.2-1 2.2-2.8 0-1.6-.7-3.4-1.3-5.6C20 8.2 19 7 16.5 7Z" />
            <path d="M8 9.8v3.4M6.3 11.5h3.4" />
            <circle cx="15" cy="12.6" r=".6" />
            <circle cx="17.2" cy="10.4" r=".6" />
        </>
    ),
    smile: (
        <>
            <circle cx="12" cy="12" r="9" />
            <path d="M8 14a4.6 4.6 0 0 0 8 0M9 9.4h.1M15 9.4h.1" />
        </>
    ),
    lock: (
        <>
            <rect x="5" y="11" width="14" height="10" rx="2.5" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </>
    ),
    easel: <path d="M4 5h16v10H4Zm8-2.5V5m-3 10-2.5 6M15 15l2.5 6M12 15v3" />,
    wand: (
        <path d="m4 20 11-11m-1.5-1.5 3 3M18 3v4m-2-2h4M8 4v3M6.5 5.5h3M19 13v3m-1.5-1.5h3" />
    ),
};
export const isIcon = (name: string): name is IconName =>
    Object.hasOwn(paths, name);
export default function Icon({
    name,
    size = 18,
    ...props
}: SVGProps<SVGSVGElement> & { name: IconName; size?: number }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            {...props}
        >
            {paths[name]}
        </svg>
    );
}
