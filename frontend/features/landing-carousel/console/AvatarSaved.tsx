import { useRef } from "react";
import styled, { keyframes } from "styled-components";
import { useIsoLayoutEffect } from "@components/hooks/useIsoLayoutEffect";
import { baseTokens as base } from "@styles/tokens";
import Icon from "../components/Icon";
import { nameTag } from "./AvatarStyles";
import { portraitStage } from "./display";

// The stage sets --center and --feet for the local player, including in a party.
export default function AvatarSaved({ message }: { message: string }) {
    const ref = useRef<HTMLDivElement>(null);
    useIsoLayoutEffect(() => {
        const badge = ref.current;
        const stage = badge?.parentElement;
        const title = stage?.parentElement?.querySelector(".hero h1");
        if (!badge || !stage || !title) return;
        // On phones the title can extend into the space below the player's
        // shoes. Leave the title where it is and tuck the badge below it.
        const place = () => {
            const bounds = title.getBoundingClientRect();
            const left = badge.getBoundingClientRect().left;
            const below =
                bounds.right + 6 > left
                    ? bounds.bottom - stage.getBoundingClientRect().top + 5
                    : 0;
            badge.style.setProperty("--below-title", below + "px");
        };
        place();
        if (typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver(place);
        observer.observe(title);
        observer.observe(stage);
        observer.observe(badge);
        return () => observer.disconnect();
    }, []);
    return (
        <Badge className="avatar-saved" role="status" ref={ref}>
            <Icon name="check" strokeWidth={2.5} aria-hidden="true" />
            {message}
        </Badge>
    );
}

// Let the avatar return from the editor before drawing the confirmation.
const appear = keyframes`
    0%, 11% { opacity: 0; transform: translateY(4px); }
    23%, 88% { opacity: 1; transform: none; }
    100% { opacity: 0; }
`;
const Badge = styled.div`
    ${nameTag}
    pointer-events: none;
    z-index: 3;
    left: min(var(--center), calc(100% - 5.6em - 8px));
    top: min(
        calc(var(--feet) + 3.25dvh),
        calc(100% - var(--bottom) - var(--foot) / 2 - 4.6em)
    );
    font-size: ${base.font.size.body}px;
    gap: 0.5em;
    padding: 0.55em 1em 0.55em 0.8em;
    letter-spacing: -0.018em;
    background: color-mix(in srgb, ${base.color.frame} 80%, transparent);
    backdrop-filter: blur(16px);
    -webkit-backdrop-filter: blur(16px);
    @media (max-height: 660px) {
        font-size: ${base.font.size.sm}px;
        padding-block: 0.4em;
    }
    /* The landscape phone dock sits just past the player's shoes. */
    @media (min-width: 540px) and (max-height: 510px) {
        top: calc(var(--feet) + clamp(4px, 22dvh - 79px, 14px));
        padding-block: 0.32em;
    }
    @media (min-width: 540px) and (max-height: 354px) {
        top: calc(var(--feet) + 0.7dvh);
        font-size: ${base.font.size.xs}px;
        padding-block: 0.12em;
    }
    @media ${portraitStage} {
        top: max(calc(var(--feet) + 2.4dvh), var(--below-title, 0px));
        font-size: ${base.font.size.md}px;
        padding-block: 0.48em;
    }
    @media (prefers-reduced-motion: no-preference) {
        animation: ${appear} 1900ms ${base.motion.ease} both;
        transition: left var(--avatar-travel), top var(--avatar-travel);
    }
`;
