// Oncyber's guest avatar on a game's development server. On the site, whoever
// has no avatar wears it (games/runtime/src/avatar.ts); a game opened by
// itself has no site behind it, so its own server answers the same address
// and the person in it is a real avatar there too. Never part of a build.
import { readFileSync } from "node:fs";
import { SDK } from "./paths.mjs";

/** The site's address for it: `GUEST_AVATAR_PATH` in the runtime. */
export const GUEST_AVATAR_PATH = "/models/regulars/summer.vrm";
const FILE = `${SDK}/games/kits/avatar/models/summer.vrm`;

export function guestAvatar() {
    const serve = ({ middlewares }) => {
        middlewares.use(GUEST_AVATAR_PATH, (request, response) => {
            response.setHeader("content-type", "model/gltf-binary");
            // The site frames this server sandboxed, with an opaque origin,
            // and this answers before Vite's own `cors` setting.
            response.setHeader("access-control-allow-origin", "null");
            response.end(readFileSync(FILE));
        });
    };
    return {
        name: "oncyber:guest-avatar",
        configureServer: serve,
        configurePreviewServer: serve,
    };
}
