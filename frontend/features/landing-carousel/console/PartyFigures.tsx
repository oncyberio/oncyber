import { useEffect, useRef, type CSSProperties } from "react";
import { useIsoLayoutEffect } from "@components/hooks/useIsoLayoutEffect";
import type { Player } from "@features/local-players/LocalPlayers";
import {
    avatarStill,
    initialOutfit,
    localCharacter,
    partyCharacter,
    type Character,
} from "./AvatarLooks";
import { Lineup } from "./AvatarStyles";
import type { createPartyRenderer } from "./PartyRenderer";

export type PartyMember = {
    id: string;
    name: string;
    vrmUrl?: string;
    avatar?: string;
};

export default function PartyFigures({
    members,
    local,
    host,
    still,
    paused,
}: {
    members: readonly PartyMember[];
    local: readonly Player[];
    host: Character;
    still: boolean;
    paused: boolean;
}) {
    const figures = [
        ...members.map(({ id, name, vrmUrl, avatar }) => ({
            avatar,
            id: "online-" + id,
            name,
            model: partyCharacter(id, vrmUrl),
        })),
        ...local.map(({ controller, name, characterId }, i) => ({
            id: "local-" + controller,
            name,
            model: localCharacter(host, i, characterId),
        })),
    ];
    const columns = figures.length;
    const canvas = useRef<HTMLCanvasElement>(null);
    const renderer = useRef<ReturnType<typeof createPartyRenderer>>();
    const current = useRef({ figures, paused });

    // Membership and names change independently of the 3D context. Keep the
    // existing rigs and their idle phases when a friend joins or leaves.
    useIsoLayoutEffect(() => {
        current.current = { figures, paused };
        renderer.current?.update(figures, paused);
    });
    useEffect(() => {
        if (still) return;
        let cancelled = false;
        void import("./PartyRenderer")
            .then(({ createPartyRenderer }) => {
                if (cancelled) return;
                const preview = createPartyRenderer(canvas.current);
                renderer.current = preview;
                preview?.update(
                    current.current.figures,
                    current.current.paused
                );
            })
            .catch(() => {
                // The matching full-body portraits remain visible without WebGL.
            });
        return () => {
            cancelled = true;
            renderer.current?.dispose();
            renderer.current = undefined;
        };
    }, [still]);

    return (
        <Lineup
            data-compact={columns >= 3 || undefined}
            data-crowded={columns >= 6 || undefined}
            style={{ "--columns": columns } as CSSProperties}
        >
            {figures.map(({ id, name, model }) => (
                <div key={id} data-party-id={id} data-party-model={model.id}>
                    <div className="shadow" />
                    <img
                        src={avatarStill(
                            model.id.startsWith("regulars-")
                                ? model
                                : initialOutfit.character
                        )}
                        alt=""
                    />
                    <bdi dir="auto" data-short={name.match(/#\d+$/)?.[0]}>
                        {name}
                    </bdi>
                </div>
            ))}
            <canvas ref={canvas} aria-hidden="true" />
        </Lineup>
    );
}
