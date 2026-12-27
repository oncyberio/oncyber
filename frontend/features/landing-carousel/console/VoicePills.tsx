import { useEffect, useRef, type ReactNode } from "react";
import styled from "styled-components";
import { useCyberTranslation } from "@components/context/I18nContext";
import PersonPortrait from "@features/lobby/PersonPortrait";
import type { PartyPerson } from "@features/party/partyLine";
import { usePartyVoice } from "@features/party/partyVoice";
import { baseTokens as base, landingTokens } from "@styles/tokens";
import { AUDIO_LOW_BAR } from "@utils/voiceChat/levels";
import { faceOf } from "./AvatarLooks";
import type { Place } from "./partyStage";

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

type Meters = Map<string, (level: number) => void>;

/** One clock for the entire call. Local controller seats have no private mic. */
export function useVoicePills(visible: boolean) {
    const readLevels = usePartyVoice()?.readLevels;
    const meters = useRef<Meters>(new Map()).current;
    useEffect(() => {
        if (!visible || !readLevels) return;
        const sample = () => {
            if (document.hidden || !meters.size) return;
            const levels = new Map<string, number>(readLevels());
            meters.forEach((show, id) => show(levels.get(id) ?? 0));
        };
        sample();
        const timer = window.setInterval(sample, 90);
        return () => window.clearInterval(timer);
    }, [readLevels, visible, meters]);
    return visible && readLevels ? meters : null;
}

/** Name tags share the same moving anchor as the person. On small screens
 * use alternating heights, then shrink to portraits with live meters. */
export function pillPlaces(
    people: Place[],
    { width, height }: { width: number; height: number }
) {
    // The ready action sits under the tabs in portrait. A short landscape
    // screen leaves only one line of labels between the header and heads.
    const above =
        width <= 740 && height > 510 ? (height > 740 ? 168 : 144) : 56;
    const stagger =
        people.length > 1 &&
        people.every((p) => p.hit.top >= above + 67) &&
        people.some((p) => p.hit.width < 104);
    const stride = stagger ? 2 : 1;
    return people.map(({ x, hit }, i) => {
        const raised = stagger && i % 2 === 0;
        const left = people[i + stride],
            right = people[i - stride];
        const room =
            Math.min(
                184,
                2 * x,
                2 * (width - x),
                left ? x - left.x : Infinity,
                right ? right.x - x : Infinity
            ) - 6;
        // Stay above both immediate neighbours even on the curve of the stage.
        const lift = raised
            ? Math.max(
                  0,
                  34 +
                      hit.top -
                      Math.min(
                          people[i - 1]?.hit.top ?? Infinity,
                          people[i + 1]?.hit.top ?? Infinity
                      )
              )
            : 0;
        return { room, lift, short: hit.top < 96 };
    });
}

export function VoicePill({
    meters,
    member,
    portrait,
    slot,
    children,
}: {
    meters: Meters;
    member: PartyPerson;
    portrait?: string;
    slot: ReturnType<typeof pillPlaces>[number];
    children?: ReactNode;
}) {
    const { t } = useCyberTranslation();
    const ref = useRef<HTMLSpanElement>(null);
    useEffect(() => {
        meters.set(member.id, meter(ref.current));
        return () => {
            meters.delete(member.id);
        };
    }, [meters, member.id]);
    const { room, lift, short } = slot;
    const compact = short || room < (children ? 112 : 92);
    const tiny = short || room < (children ? 86 : 74);
    return (
        <Pill
            className="tag"
            ref={ref}
            data-voice-id={member.id}
            data-compact={compact || undefined}
            data-short={short || undefined}
            data-tiny={tiny || undefined}
            aria-label={member.name}
            style={{
                maxWidth: room,
                bottom: `calc(${member.self ? "93%" : "100%"} + ${
                    lift + (short ? 0 : 6)
                }px)`,
            }}
        >
            {(!compact || (tiny && room >= (children ? 54 : 38))) && (
                <PersonPortrait
                    name={member.name}
                    avatar={portrait || faceOf(member)}
                    size={short ? 14 : compact ? 16 : 21}
                />
            )}
            {!tiny && <bdi>{member.name}</bdi>}
            {(!tiny || room >= 35) && children}
            <span role="img" aria-label={t("Speaking")} aria-hidden="true">
                <i />
                <i />
                <i />
            </span>
        </Pill>
    );
}

const ui = landingTokens.console;
const Pill = styled.span`
    &&& {
        position: absolute;
        left: 50%;
        translate: -50% 0;
        display: flex;
        align-items: center;
        width: max-content;
        box-sizing: border-box;
        gap: 6px;
        padding: 4px 9px 4px 4px;
        border-radius: 99px;
        background: ${ui.glass};
        backdrop-filter: blur(12px);
        box-shadow: inset 0 0 0 1px ${base.color.line.strong};
        color: ${base.color.white};
        font-size: clamp(12px, 0.95vw, 15px);
        font-weight: ${base.font.weight.medium};
        line-height: 1.2;
        white-space: nowrap;
        letter-spacing: normal;
        transition: box-shadow var(--oc-standard), bottom var(--avatar-travel);

        &[data-compact] {
            padding: 4px 7px;
            font-size: 11px;
            gap: 4px;
        }
        &[data-tiny] {
            padding: 3px 6px 3px 3px;
            gap: 3px;
        }
        &[data-short] {
            padding-block: 1px;
        }
    }
    bdi {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    svg {
        flex: none;
        width: 1.1em;
        height: 1.1em;
        color: ${ui.active};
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
            height: 17px;
        }
    }
    &[data-compact] [role="img"] i {
        width: 2px;
    }
    button:is(:focus-visible, :hover) &&&,
    [data-pad] button:focus &&& {
        background: ${base.color.white};
        color: ${base.color.frame};
        [role="img"],
        svg {
            color: inherit;
        }
    }
    &&&[data-speaking] {
        box-shadow: inset 0 0 0 1px ${ui.active};
        [role="img"] {
            color: ${ui.active};
        }
    }
    @media (prefers-reduced-motion: no-preference) {
        i {
            transition: transform var(--oc-fast) ease-out;
        }
    }
`;
