import { useEffect, useRef, useState } from "react";
import items from "../commerce/checkoutItems.json";
import type { Sighting } from "./birds";

// ParticipationToken.uri((sanctuary - 1) * 100 + bird) identifies this
// scene. Only substitute validated IDs into the host's two pinned URLs.
export function ObservationArt({ sighting }: { sighting: Sighting }) {
    const { name, place, bird, sanctuary } = sighting;
    const video = useRef<HTMLVideoElement>(null);
    const [fallback, showFallback] = useState(false);
    const [animate, motion] = useState(false);
    const [started, start] = useState(false);
    const [paused, pause] = useState(false);
    useEffect(() => {
        const connection = (
            navigator as Navigator & {
                connection?: { saveData?: boolean };
            }
        ).connection;
        if (connection?.saveData || !window.matchMedia) return;
        const preference = window.matchMedia(
            "(prefers-reduced-motion: reduce)"
        );
        const update = () => motion(!preference.matches);
        update();
        preference.addEventListener?.("change", update);
        return () => preference.removeEventListener?.("change", update);
    }, []);

    if (
        !Number.isSafeInteger(sanctuary) ||
        sanctuary < 1 ||
        sanctuary > 10 ||
        !Number.isSafeInteger(bird) ||
        !items.birds[bird]
    )
        return null;

    const url = (path: string) =>
        path
            .replace("{sanctuary}", String(sanctuary))
            .replace("{bird}", String(bird));
    const image = fallback
        ? "/" + items.birds[bird].image
        : url(items.observation.image);
    return (
        <span className="bird-art">
            <img
                src={image}
                alt={
                    fallback ? name + " · Bird #" + bird : name + " · " + place
                }
                data-fallback={fallback || undefined}
                crossOrigin="anonymous"
                referrerPolicy="no-referrer"
                onError={() => showFallback(true)}
            />
            {animate && (
                <>
                    <video
                        ref={video}
                        src={url(items.observation.animation_url)}
                        autoPlay
                        loop
                        muted
                        playsInline
                        disablePictureInPicture
                        aria-hidden="true"
                        crossOrigin="anonymous"
                        data-playing={started || undefined}
                        onPlaying={() => {
                            start(true);
                            pause(false);
                        }}
                        onPause={() => pause(true)}
                        onError={() => motion(false)}
                    />
                    {started && (
                        <button
                            type="button"
                            aria-label={
                                paused ? "Play bird video" : "Pause bird video"
                            }
                            onClick={() => {
                                const el = video.current;
                                if (!el) return;
                                if (el.paused)
                                    void el.play().catch(() => motion(false));
                                else el.pause();
                            }}
                        >
                            <svg
                                viewBox="0 0 16 16"
                                width="16"
                                height="16"
                                aria-hidden="true"
                            >
                                <path
                                    fill="currentColor"
                                    d={
                                        paused
                                            ? "M4 2L14 8 4 14Z"
                                            : "M3 2h3.5v12H3zM9.5 2H13v12H9.5z"
                                    }
                                />
                            </svg>
                        </button>
                    )}
                </>
            )}
        </span>
    );
}
