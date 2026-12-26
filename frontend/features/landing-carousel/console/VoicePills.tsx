import { useEffect, useRef } from "react";
import styled from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import { useMediaQuery } from "@components/hooks/useMediaQuery";
import PersonPortrait from "@features/lobby/PersonPortrait";
import type { PartyPerson } from "@features/party/partyLine";
import { usePartyVoice } from "@features/party/partyVoice";
import { baseTokens as base, landingTokens } from "@styles/tokens";
import { AUDIO_LOW_BAR } from "@utils/voiceChat/levels";
import { faceOf } from "./AvatarLooks";

/** Each bar is a real sample, oldest first. No redraw of Home on audio ticks. */
function meter(pill: HTMLElement) {
    const wave = pill.querySelector<HTMLElement>("[role=img]");
    const bars = Array.from(wave.children) as HTMLElement[];
    const history = [0, 0, 0];
    // A reused row can still carry the previous call's last visual sample.
    let active = pill.hasAttribute("data-speaking");
    return (level: number) => {
        const amplitude = Math.min(1, Math.max(0, (level - AUDIO_LOW_BAR) * 3));
        if (active === !!amplitude && history.every((n) => n === amplitude))
            return;
        history.shift();
        history.push(amplitude);
        active = history.some(Boolean);
        pill.toggleAttribute("data-speaking", active);
        wave.setAttribute("aria-hidden", String(!active));
        bars.forEach((bar, i) => {
            bar.style.setProperty("--level", String(0.18 + 0.82 * history[i]));
        });
    };
}

export function VoicePills({
    members,
    portrait,
}: {
    members: readonly PartyPerson[];
    portrait: string;
}) {
    const { t } = useCyberTranslation();
    const row = useRef<HTMLUListElement>(null);
    const readLevels = usePartyVoice()?.readLevels;
    const limit = useMediaQuery("(max-width: 620px)") ? 2 : 4;
    // Keep your own meter visible even when you joined last. Everyone else
    // stays in join order, including when several people talk at once.
    const here = members
        .filter((person) => !person.away)
        .sort((a, b) => Number(b.self) - Number(a.self));
    const extra = here.slice(limit);
    useEffect(() => {
        if (!readLevels || !row.current) return;
        const pills = Array.from(row.current.children, (item, i) => {
            const show = meter(item as HTMLElement);
            if (i < limit) {
                const id = here[i].id;
                return (levels: Map<string, number>) =>
                    show(levels.get(id) ?? 0);
            }
            // Name the person behind +N when they speak. Keep that name
            // through short pauses instead of swapping it on each syllable.
            const name = item.querySelector("bdi");
            let speaker: PartyPerson | undefined;
            let quiet = 0;
            return (levels: Map<string, number>) => {
                const active = (p: PartyPerson) =>
                    levels.get(p.id) > AUDIO_LOW_BAR;
                if (!speaker || !active(speaker)) {
                    const next = extra.find(active);
                    if (next || ++quiet > 5) speaker = next;
                }
                if (speaker && active(speaker)) quiet = 0;
                const label = speaker?.name || "+" + extra.length;
                if (name.textContent !== label) name.textContent = label;
                show(speaker ? levels.get(speaker.id) ?? 0 : 0);
            };
        });
        const sample = () => {
            if (document.hidden) return;
            const levels = new Map<string, number>(readLevels());
            for (const update of pills) update(levels);
        };
        sample();
        const timer = window.setInterval(sample, 90);
        return () => window.clearInterval(timer);
    }, [readLevels, members, limit]);

    if (!readLevels || !here.length) return null;
    const wave = (
        <span role="img" aria-label={t("Speaking")} aria-hidden="true">
            <i />
            <i />
            <i />
        </span>
    );
    return (
        <Row ref={row} aria-label={t("Party voice")} data-voice-pills="">
            {here.slice(0, limit).map((member) => (
                <li key={member.id} data-voice-id={member.id}>
                    <PersonPortrait
                        name={member.name}
                        avatar={member.self ? portrait : faceOf(member)}
                        size={24}
                    />
                    <bdi>{member.name}</bdi>
                    {wave}
                </li>
            ))}
            {extra.length > 0 && (
                <li aria-label={extra.map(({ name }) => name).join(", ")}>
                    <bdi>+{extra.length}</bdi>
                    {wave}
                </li>
            )}
        </Row>
    );
}

const ui = landingTokens.console;
const Row = styled.ul`
    position: absolute;
    top: var(--head);
    left: var(--pad);
    z-index: 2;
    display: flex;
    gap: 7px;
    max-width: calc(100% - 2 * var(--pad));
    margin: 0;
    padding: 0;
    list-style: none;
    pointer-events: none;
    font-size: ${base.font.size.body}px;
    font-weight: ${base.font.weight.medium};
    li {
        display: flex;
        align-items: center;
        min-width: 0;
        gap: 7px;
        padding: 4px 11px 4px 4px;
        border-radius: 99px;
        background: ${ui.glass};
        backdrop-filter: blur(12px);
        border: 1px solid ${base.color.line.strong};
        &:not([data-voice-id]) {
            padding-left: 11px;
        }
    }
    bdi {
        max-width: 9em;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    [role="img"] {
        color: ${ui.secondary};
        display: flex;
        align-items: center;
        gap: 2px;
        i {
            width: 3px;
            height: 13px;
            border-radius: 99px;
            background: currentColor;
            transform: scaleY(var(--level, 0.18));
        }
        i:nth-child(2) {
            height: 18px;
        }
    }
    [data-speaking] {
        border-color: ${ui.active};
        [role="img"] {
            color: ${ui.active};
        }
    }
    @media (prefers-reduced-motion: no-preference) {
        li {
            transition: border-color var(--oc-standard);
        }
        i {
            transition: transform 95ms ease-out;
        }
    }
    @media (prefers-reduced-motion: reduce) {
        [data-speaking] i {
            transform: none;
        }
    }
    @media (max-width: 790px), (max-height: 660px) {
        gap: 5px;
        font-size: ${base.font.size.md}px;
        li {
            gap: 5px;
            padding: 2px 8px 2px 2px;
        }
    }
`;
