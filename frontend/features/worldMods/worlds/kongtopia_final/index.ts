import type { Mesh } from "three/webgpu";
import type { WorldMod } from "../../types";
import { engineBoatHost } from "../../boat/engineBoatHost";
import { applyRoughnessFromColor } from "../../roomMaterials/roughnessFromColor";
import { BAY, hazeFogColor, setupHarbour } from "./harbour";
import { drawNeonSky } from "./neonSky";

/**
 * Kongtopia. Its room is a rebuilt file (roomFile.ts, made by
 * tasks/world-optimize) whose materials read their roughness from their
 * colour texture; its sky is drawn by a shader; and its bay is open water
 * with a swell, a city built in code on the far shore and a speedboat at
 * the dock to get there (harbour.ts).
 */
const kongtopia: WorldMod = {
    onBackground: ({ background }) => drawNeonSky(background),

    onRoom(context) {
        const { space, model, mobile, roomParameters } = context;
        // The rebuilt room dropped the roughness maps that only repeated the
        // colour; this puts the same roughness back from the colour itself.
        applyRoughnessFromColor(model);

        // The bay is far wider than the room: draw as far as its other
        // shore, and fade to the sky's own haze instead of the sky image
        // the coded sky replaced. The engine reads these after this hook.
        const fogBefore = roomParameters.fog;
        roomParameters.fog = { ...fogBefore, ...BAY.fog, enabled: true };
        space.fogColor = hazeFogColor();

        const undoHarbour = setupHarbour({
            host: engineBoatHost(),
            space,
            model,
            colliders: context.colliders,
            mixer: context.mixer,
            animations: context.animations,
            water: space.water as Mesh | null | undefined,
            waterLevel: roomParameters?.waterOptions?.position?.y ?? -2,
            mobile,
        });

        return () => {
            undoHarbour();
            roomParameters.fog = fogBefore;
            space.fogColor = null;
        };
    },
};

export default kongtopia;
