import { MeshBasicMaterial } from 'three';

// PFP rigs use Standard materials. The park's probe lighting and direct
// shadows wash out the printed face. Keep their original colors and maps.
const profiles = new Set([
    'QmX7XfjWmKPXYe6eX9Kr719JtgiGMJe8iNt1YEJDdpTMhG',
    'QmUqwn7P2KLw531Mr7ecBrRwyBRLhGxMiDZvomQh4TP2Vk',
    'QmYrwgJc2iqZyJ76azoqSDt7t3V28FxyeoVKNihiTWB6NM',
    'QmRTxg16a2WNWXNUTbuDu6bbfXhLVs521tuJ466JUyzSgz',
]);
export const profileMeshes = new WeakSet();
export function unlitProfile(ref, scene) {
    const path = typeof ref === 'string' ? ref.split(/[?#]/)[0] : '';
    if (!profiles.has(path.split('/ipfs/').pop()) &&
        !path.endsWith('/models/pfp.vrm')) return;
    const materials = new Map();
    function flat(paint) {
        if (paint.isMeshBasicMaterial) return paint;
        if (materials.has(paint)) return materials.get(paint);
        const next = new MeshBasicMaterial({
            name: paint.name,
            color: paint.color ?? 0xffffff,
            map: paint.map ?? null,
            vertexColors: paint.vertexColors,
            transparent: paint.transparent,
            opacity: paint.opacity,
            alphaMap: paint.alphaMap ?? null,
            alphaTest: paint.alphaTest,
            depthWrite: paint.depthWrite,
            side: paint.side,
            toneMapped: false,
        });
        materials.set(paint,next);
        return next;
    }
    scene.traverse((mesh) => {
        if (!mesh.isMesh) return;
        profileMeshes.add(mesh);
        mesh.receiveShadow = false;
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(flat) : flat(mesh.material);
    });
    // MeshBasicMaterial now owns the original textures. Release the old
    // material once per rig, even when several meshes share it.
    for (const material of materials.keys()) material.dispose();
}
