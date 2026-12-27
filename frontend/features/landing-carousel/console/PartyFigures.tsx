import {
    useEffect,
    useRef,
    useState,
    type CSSProperties,
    type ReactNode,
} from "react";
import { useIsoLayoutEffect } from "@components/hooks/useIsoLayoutEffect";
import { useCyberTranslation } from "@components/context/I18nContext";
import type { Player } from "@features/local-players/LocalPlayers";
import type { PartyPerson } from "@features/party/partyLine";
import Icon from "../components/Icon";
import {
    avatarStill,
    initialOutfit,
    localCharacter,
    partyCharacter,
    type Character,
} from "./AvatarLooks";
import { VoicePill, type useVoicePills, type pillPlaces } from "./VoicePills";
import { Lineup, Places } from "./AvatarStyles";
import { inviteCaptionWidth, type Marker, type Place } from "./partyStage";
import type { createPartyRenderer } from "./PartyRenderer";

/** Someone beside the visitor: a friend in the party, or a player here. */
export interface StageFigure {
    id: string;
    name: string;
    avatar?: string;
    member?: PartyPerson;
    model: Character;
    ready?: boolean;
    playing?: boolean;
    away?: boolean;
}
export interface StageSize {
    width: number;
    height: number;
}
/** What the floor invite offers, and how many people it could bring. */
export interface StageInvite {
    count?: number;
    /** The key that does the same, for the device in use. */
    hint?: ReactNode;
    open(): void;
}

/**
 * Everyone beside the visitor, from the nearest to the farthest. Players on
 * this screen come first, then friends in the order in which they joined, so
 * the newest stands where the + was and nobody else changes places.
 */
export function stageFigures(
    friends: readonly PartyPerson[],
    local: readonly Player[],
    host: Character
): StageFigure[] {
    return [
        ...local.map(({ controller, name, characterId }, seat) => ({
            id: "local-" + controller,
            name,
            model: localCharacter(host, seat, characterId),
            // Their controller went quiet. The seat stays theirs.
            away: controller < 0,
        })),
        ...friends.map((member) => ({
            id: "online-" + member.id,
            name: member.name,
            avatar: member.avatar,
            model: partyCharacter(member.id, member.vrmUrl),
            ready: member.ready,
            playing: member.playing,
            away: member.away,
            member,
        })),
    ];
}

const hasStill = ({ id }: Character) => id.startsWith("regulars-");
const share = (value: number, of: number) => (value / of) * 100 + "%";
/** In parts of the stage, so that a resized window doesn't lag behind. */
export function placed(
    { x, feet, body }: Pick<Place, "x" | "feet" | "body">,
    { width, height }: StageSize
) {
    return {
        left: share(x, width),
        top: share(feet, height),
        height: share(body, height),
    };
}

type Standing = { figure: StageFigure; place: Place };

/** People who have just left, for as long as it takes them to fade. */
function useDeparted(standing: readonly Standing[]) {
    const [gone, setGone] = useState<readonly Standing[]>([]);
    const before = useRef(standing);
    const ids = standing.map(({ figure }) => figure.id).join(" ");
    useEffect(() => {
        const left = before.current.filter(
            ({ figure }) =>
                hasStill(figure.model) &&
                !standing.some((other) => other.figure.id === figure.id)
        );
        before.current = standing;
        if (
            !left.length ||
            window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
        )
            return;
        setGone(left);
        const timer = setTimeout(() => setGone([]), 500);
        return () => {
            clearTimeout(timer);
            setGone([]);
        };
    }, [ids]);
    useEffect(() => {
        before.current = standing;
    });
    return gone;
}

/** The bodies: a still for everyone, and one canvas over them for those
 * who move. PartyPlaces has the names and the buttons. */
export default function PartyFigures({
    figures,
    places,
    size,
    marker,
    live,
    paused,
}: {
    figures: readonly StageFigure[];
    places: readonly Place[];
    size: StageSize;
    marker?: Marker;
    /** How many of them may move. The rest stand as stills. */
    live: number;
    paused: boolean;
}) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const renderer = useRef<ReturnType<typeof createPartyRenderer>>();
    const current = useRef({ figures, paused, live });
    const moving = live > 0 && figures.length > 0;

    // Membership and names change independently of the 3D context. Keep the
    // existing rigs and their idle phases when a friend joins or leaves.
    useIsoLayoutEffect(() => {
        current.current = { figures, paused, live };
        renderer.current?.update(figures, paused, live);
    });
    useEffect(() => {
        if (!moving) return;
        let cancelled = false;
        void import("./PartyRenderer")
            .then(({ createPartyRenderer }) => {
                if (cancelled) return;
                const preview = createPartyRenderer(canvas.current);
                renderer.current = preview;
                const { figures, paused, live } = current.current;
                preview?.update(figures, paused, live);
            })
            .catch(() => {
                // The matching full-body portraits remain visible without WebGL.
            });
        return () => {
            cancelled = true;
            renderer.current?.dispose();
            renderer.current = undefined;
        };
    }, [moving]);

    // Whoever joins comes from where the invite was a moment ago.
    const plus = useRef<Marker>();
    const known = useRef(
        new Map<string, { from: CSSProperties; new: boolean }>()
    ).current;
    figures.forEach(({ id }, index) => {
        if (known.has(id)) return;
        const { x, feet } = plus.current ?? places[index];
        const from = {
            "--from-left": share(x, size.width),
            "--from-top": share(feet, size.height),
        } as CSSProperties;
        known.set(id, { from, new: !!plus.current });
    });
    useEffect(() => {
        plus.current = marker;
        for (const id of [...known.keys()])
            if (!figures.some((figure) => figure.id === id)) known.delete(id);
    });
    /** Whoever is nearer covers whoever is behind. */
    const depth = ({ feet }: Place) =>
        places.filter((other) => other.feet < feet).length;

    const standing = figures.map((figure, index) => ({
        figure,
        place: places[index],
    }));
    const gone = useDeparted(standing);
    return (
        <Lineup aria-hidden="true">
            {standing.map(({ figure, place }) => (
                <div
                    key={figure.id}
                    className="body"
                    data-party-id={figure.id}
                    data-party-present={!figure.away || undefined}
                    data-party-model={figure.model.id}
                    data-arriving={known.get(figure.id).new || undefined}
                    data-away={figure.away || undefined}
                    style={{
                        ...known.get(figure.id).from,
                        ...placed(place, size),
                        zIndex: depth(place),
                    }}
                >
                    <Still model={figure.model} />
                </div>
            ))}
            {gone.map(({ figure, place }) => (
                <div
                    key={"left-" + figure.id}
                    className="body"
                    data-leaving=""
                    style={placed(place, size)}
                >
                    <Still model={figure.model} />
                </div>
            ))}
            {figures.length > 0 && (
                <canvas data-party-figures="" ref={canvas} />
            )}
        </Lineup>
    );
}

function Still({ model }: { model: Character }) {
    const src = avatarStill(hasStill(model) ? model : initialOutfit.character);
    return (
        <>
            <div className="shadow" />
            <img src={src} alt="" />
            {/* The feet hardly move, so the still's mirror image on the
                floor serves the live figure as well. */}
            {hasStill(model) && <img className="mirror" src={src} alt="" />}
        </>
    );
}

/** The names over everyone's head, and what a press on each person does. */
export function PartyPlaces({
    meters,
    slots,
    figures,
    places,
    size,
    marker,
    invite,
    select,
}: {
    figures: readonly StageFigure[];
    places: readonly Place[];
    size: StageSize;
    marker?: Marker;
    invite?: StageInvite;
    select?(id: string): void;
    meters?: ReturnType<typeof useVoicePills>;
    slots?: ReturnType<typeof pillPlaces>;
}) {
    const { t } = useCyberTranslation();
    const count = invite?.count;
    const words = t("Invite friends");
    const room = marker?.label.room;
    const compact = room < 120;
    return (
        <Places>
            {figures.map(
                ({ id, name, ready, playing, away, member }, index) => {
                    const { hit, room, raised } = places[index];
                    const state = away
                        ? t("Away")
                        : playing
                        ? t("Playing")
                        : ready
                        ? t("Ready")
                        : undefined;
                    const icon =
                        !away && playing ? (
                            <Icon name="game" />
                        ) : !away && ready ? (
                            <Icon name="check" />
                        ) : null;
                    return (
                        <button
                            key={id}
                            type="button"
                            className="person"
                            data-stage-spot=""
                            data-console-person={id}
                            data-away={away || undefined}
                            data-raised={raised || undefined}
                            aria-haspopup="dialog"
                            aria-label={state ? `${name}, ${state}` : name}
                            style={box(hit, size)}
                            onClick={() => select?.(id)}
                        >
                            {meters && member && !away ? (
                                <VoicePill
                                    member={member}
                                    meters={meters}
                                    slot={slots[index]}
                                >
                                    {icon}
                                </VoicePill>
                            ) : (
                                <span
                                    className="tag"
                                    style={
                                        slots
                                            ? {
                                                  maxWidth: slots[index].room,
                                                  bottom: `calc(100% + ${
                                                      slots[index].lift + 6
                                                  }px)`,
                                              }
                                            : { maxWidth: room }
                                    }
                                >
                                    {icon}
                                    <bdi>{name}</bdi>
                                </span>
                            )}
                        </button>
                    );
                }
            )}
            {marker && invite && (
                <button
                    type="button"
                    className="plus"
                    data-stage-spot=""
                    data-console-invite=""
                    data-pad-plain=""
                    aria-haspopup="dialog"
                    aria-label={
                        count
                            ? t("Invite friends · {count} in the lobby", {
                                  count,
                              })
                            : words
                    }
                    style={box(marker.hit, size)}
                    onClick={invite.open}
                >
                    <span className="ring" aria-hidden="true">
                        {/* A shallow bevel under the front edges of the plus. */}
                        <svg viewBox="0 0 100 54" fill="currentColor">
                            <path
                                opacity=".32"
                                d="M6 28h33v3H5zM61 28h33l1 3H61zM38 44h24l1 3H37z"
                            />
                            <path d="M41 4h18l1 14h31l3 10H61l1 16H38l1-16H6l3-10h31z" />
                        </svg>
                    </span>
                    {room > inviteCaptionWidth && (
                        <span
                            className="words"
                            data-compact={compact || undefined}
                            style={{ maxWidth: room }}
                        >
                            <span>
                                {compact && marker.hit.width < 86
                                    ? count || t("Invite")
                                    : count
                                    ? `${words} · ${count}`
                                    : words}
                            </span>
                            {room >= 190 && invite.hint}
                        </span>
                    )}
                </button>
            )}
        </Places>
    );
}

const box = (
    { left, top, width, height }: Place["hit"],
    size: StageSize
): CSSProperties => ({
    left: share(left, size.width),
    top: share(top, size.height),
    width: share(width, size.width),
    height: share(height, size.height),
});
