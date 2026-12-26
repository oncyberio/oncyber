import { useContext, useEffect, useState } from "react";
import * as THREE from "three";
import { UserContext } from "@components/context/UserContext";
import {
    resolveLobbyAvatar,
    type LobbyAvatarIdentity,
} from "@features/lobby/avatarSelection";
import { useProfilePhoto } from "@features/lobby/profilePhoto";
import type { LobbyAvatar } from "@features/lobby/webgpu/avatarAdapter";
import { shirts, type Outfit } from "./AvatarLooks";
import type { Body } from "./AvatarRenderer";

// The world builder uses classic WebGL shaders. Keep the lobby's actual rig,
// pose, maps and alpha modes, including profile screens that arrive later.
function webGLMaterials(root: THREE.Group) {
    const converted = new Map<THREE.Material, THREE.Material>();
    const convert = (material: THREE.Material) => {
        if (!(material as { isNodeMaterial?: boolean }).isNodeMaterial)
            return material;
        const existing = converted.get(material);
        if (existing) return existing;
        const surface =
            material.type === "MeshLambertNodeMaterial"
                ? new THREE.MeshLambertMaterial().copy(
                      material as THREE.MeshLambertMaterial
                  )
                : new THREE.MeshBasicMaterial().copy(
                      material as THREE.MeshBasicMaterial
                  );
        converted.set(material, surface);
        // The avatar owns both versions. Its disposal code deduplicates maps.
        (root.userData.lobbyRetiredMaterials ??= new Set()).add(material);
        return surface;
    };
    root.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.material = Array.isArray(mesh.material)
            ? mesh.material.map(convert)
            : convert(mesh.material);
    });
}

function ground(avatar: LobbyAvatar) {
    const size = 32;
    const rgba = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
        const x = ((i % size) + 0.5) / size - 0.5;
        const y = (Math.floor(i / size) + 0.5) / size - 0.5;
        rgba[4 * i + 3] = 180 * Math.max(0, 1 - 4 * (x * x + y * y)) ** 2;
    }
    const map = new THREE.DataTexture(rgba, size, size);
    map.magFilter = map.minFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    const width = (avatar.height * 0.61) / avatar.root.scale.x;
    const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(width, width * 0.7),
        new THREE.MeshBasicMaterial({
            map,
            transparent: true,
            depthWrite: false,
        })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.005 / avatar.root.scale.y;
    avatar.root.add(shadow);
}

/** The selected player, shared by the game brief and the Cloud viewport.
 * The caller places the root in its scene and steps the idle clip. */
export function usePreviewAvatar(outfit?: Outfit, enabled = true) {
    const { userData } = useContext(UserContext);
    const identity = userData as LobbyAvatarIdentity;
    const photo = useProfilePhoto(enabled && !outfit ? userData : undefined);
    const [avatar, setAvatar] = useState<LobbyAvatar>();
    const character = outfit?.character;
    const paint = shirts[outfit?.shirt]?.paint;
    useEffect(() => {
        setAvatar(undefined);
        if (!enabled) return;
        const request = new AbortController();
        const { signal } = request;
        let actor: LobbyAvatar;
        async function load() {
            const [source, { createAvatar }, regular] = await Promise.all([
                resolveLobbyAvatar(identity, character),
                import("@features/lobby/webgpu/avatarAdapter"),
                character ? import("./AvatarRenderer") : undefined,
            ]);
            if (signal.aborted) return;
            const model = await createAvatar(source.url, {
                signal,
                scale: source.scale,
                profilePhoto: character ? undefined : photo,
                onProfileReady() {
                    if (!actor || signal.aborted) return;
                    webGLMaterials(actor.root);
                    // Also redraw a paused or reduced-motion preview.
                    setAvatar({ ...actor });
                },
            });
            // The lobby may recover a failed download with its guest avatar.
            // Leave the grid clear until the chosen avatar itself is usable.
            if (signal.aborted || model.sourceUrl !== source.url)
                return model.dispose();
            actor = model;
            webGLMaterials(actor.root);
            if (regular) {
                const mesh = actor.root.getObjectByProperty(
                    "isSkinnedMesh",
                    true
                ) as Body;
                if (mesh?.material?.isMeshBasicMaterial)
                    regular.shade(
                        mesh,
                        character.id,
                        { value: new THREE.Color(paint || undefined) },
                        { value: Number(!!paint) }
                    );
            }
            ground(actor);
            actor.root.rotation.y = Math.PI + Math.PI / 4 - 0.39;
            actor.update(0, "IDLE");
            setAvatar(actor);
        }
        void load().catch(() => {
            actor?.dispose();
            actor = undefined;
        });
        return () => {
            request.abort();
            actor?.dispose();
        };
    }, [
        enabled,
        character,
        paint,
        photo,
        identity?.walletId,
        identity?.avatarContractAddress,
        identity?.settings?.vrm,
        identity?.settings?.avatar_size,
        identity?.vrmUrl,
        identity?.VRM,
    ]);
    return enabled ? avatar : undefined;
}
