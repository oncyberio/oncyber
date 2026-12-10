// @ts-check

/**
 * Built scenes (tasks/highland): a whole outdoor place made in code, with
 * its light baked into the vertices, that any space can open in place of
 * its own room with ?scene=<slug>. The scene ships a scene.glb laid out
 * like any room (floor, collision, collision_invisible nodes) and a
 * scene.json with where visitors arrive, the fog and the sky colour.
 * Visitors keep their own avatar, chat and the rest of the space's page.
 */

const SAFE_SLUG = /^[a-z0-9-]{1,64}$/

/** Where built scenes are served from. */
export const SCENES_BASE = '/scenes'

/**
 * The built scene a visit asks for with ?scene=<slug>, or null.
 * @param { string } [search]
 */
export function sceneSlug(search = typeof location !== 'undefined' ? location.search : '') {
    const value = new URLSearchParams(search).get('scene')
    return value && SAFE_SLUG.test(value) ? value : null
}

/**
 * Fetches a built scene's description (scene.json).
 * @param { string } slug
 * @param { typeof fetch } [fetcher]
 */
export async function loadSceneInfo(slug, fetcher = fetch) {
    const base = `${SCENES_BASE}/${slug}`
    const response = await fetcher(`${base}/scene.json`, { cache: 'no-cache' })
    if (!response.ok) throw new Error(`scene ${slug}: ${response.status}`)
    return { ...(await response.json()), slug, base }
}

/**
 * The destination a space opens with when it borrows a built scene: the
 * scene's model, spawn, sky colour and fog, nothing of the space's own room.
 * @param { any } destination
 * @param { any } info the result of loadSceneInfo
 */
export function withSceneRoom(destination, info) {
    // Models are cached by address: a rebuilt scene carries a new version.
    const model = `${info.base}/scene.glb${info.version ? `?v=${info.version}` : ''}`
    const spawn = info.spawn || {}
    const fog = info.fog || {}
    return {
        ...destination,
        path: model,
        path_low: model,
        path_mid: model,
        path_high: model,
        paths: { high: model },
        skins: {},
        uPath: undefined,
        isFuture: false,
        type: undefined,
        version: 2,
        // The scene is built at the visitor's scale, so avatars keep the
        // size they have in every other space.
        avatarSize: undefined,
        user_height: 2.3,
        scale: 1,
        initialPlayerPosition: { x: spawn.x ?? 0, y: 0, z: spawn.z ?? 0 },
        initialPlayerRotation: { x: 0, y: spawn.yaw ?? 0, z: 0 },
        roomSpawnPosition: undefined,
        roomSpawnRotation: undefined,
        background: info.background || '#c4c9ca',
        background_type: 'color',
        enableSky: false,
        environnement_type: 'scene',
        enableReflector: false,
        enableWater: false,
        fog: fog.near != null && fog.far != null ? { enabled: true, near: fog.near, far: fog.far } : { enabled: false },
        far: info.far ?? 800,
        sceneRoom: info,
    }
}

/**
 * After the model loads: the painted far backdrop sits beyond the fog, so
 * the fog leaves it alone (it is already misty).
 * @param { import('three').Object3D } scene
 */
export function applySceneRoom(scene) {
    const backdrop = scene.getObjectByName('backdrop')
    backdrop?.traverse((node) => {
        const object = /** @type { any } */ (node)
        const material = object.material
        if (!material) return
        for (const m of Array.isArray(material) ? material : [material]) {
            m.fog = false
            m.needsUpdate = true
        }
        // Drawn first, behind everything else.
        object.renderOrder = -1
        object.frustumCulled = false
    })
}
