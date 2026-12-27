import { useRouter } from "next/router";
import ExperienceShell from "./ExperienceShell";
import { spaceKind } from "./spaceKind";

/** A tour has its own controls. A world without WebGL has no engine at all.
 * Both still have the same way to open Start and leave as a walking visit. */
export default function VisitorMenu({
    exhibit,
    unavailable = false,
}: {
    exhibit?: {
        id?: string;
        info?: { headline?: string; room?: string; tags?: string[] };
    };
    unavailable?: boolean;
}) {
    const router = useRouter();
    return (
        <ExperienceShell
            title={exhibit?.info?.headline || "Untitled world"}
            spaceId={unavailable ? undefined : exhibit?.id}
            status={unavailable ? "3D unavailable" : "Guided tour"}
            dockAway
            soundKey={!unavailable}
            onExit={() => void router.push("/")}
            menu={{
                id: exhibit?.id,
                kind: spaceKind(exhibit?.info),
                sound: !unavailable,
            }}
        />
    );
}
