import { useCallback, useState } from "react";
import styled from "styled-components";

// Local copy of Oncyber's standard Summer portrait (finalsun_ipz0ru.png).
// The fallback must not depend on the profile's image host or IPFS gateway.
export const DEFAULT_PROFILE_PORTRAIT = "/images/summer-profile.png";

/** Decorative portrait; the surrounding account control owns its accessible name. */
export default function ProfilePortrait({
    src,
    className,
    deferFallback,
}: {
    src?: string;
    className?: string;
    /** Avoid fetching a second portrait behind the console's local avatar. */
    deferFallback?: boolean;
}) {
    const source = typeof src === "string" ? src.trim() : "";
    const [failed, setFailed] = useState<string>();
    const custom = source && source !== DEFAULT_PROFILE_PORTRAIT;
    return (
        <Frame
            className={className}
            aria-hidden="true"
            style={
                deferFallback && custom && failed !== source
                    ? { backgroundImage: "none" }
                    : undefined
            }
        >
            {custom && (
                <PortraitImage
                    key={source}
                    src={source}
                    onFailure={deferFallback ? setFailed : undefined}
                />
            )}
        </Frame>
    );
}

function PortraitImage({
    src,
    onFailure,
}: {
    src: string;
    onFailure?: (src: string) => void;
}) {
    const [loaded, setLoaded] = useState(false);
    const checkImage = useCallback(
        (image: HTMLImageElement | null) => {
            if (!image) return;
            setLoaded(image.complete && image.naturalWidth > 0);
            if (image.complete && !image.naturalWidth) onFailure?.(src);
        },
        [onFailure, src]
    );
    return (
        <img
            ref={checkImage}
            src={src}
            alt=""
            width={40}
            height={40}
            decoding="async"
            style={{ visibility: loaded ? "visible" : "hidden" }}
            onLoad={(event) => checkImage(event.currentTarget)}
            onError={() => {
                setLoaded(false);
                onFailure?.(src);
            }}
        />
    );
}

const Frame = styled.span`
    position: relative;
    display: inline-block;
    width: 40px;
    height: 40px;
    flex-shrink: 0;
    overflow: hidden;
    border-radius: 50%;
    background: #648694 url(${DEFAULT_PROFILE_PORTRAIT}) center / cover
        no-repeat;
    img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        background: var(--oc-surface, #14161b);
    }
`;
