// A person with the round head the Regulars have: glasses with soft corners,
// a beard, and hair or a crown. What one of them looks like, the outlines and
// the colours, is in a file of its own: rex.mjs, bramble.mjs.
import { SKIN, studio } from "./bake.mjs";
import { beardOf } from "./beard.mjs";
import { DEEP_SKIN, LIMB } from "./body.mjs";
import { buildCrown } from "./crown.mjs";
import { even } from "./fur.mjs";
import { buildGlasses } from "./glasses.mjs";
import {
    AHEAD,
    SKULL,
    downward,
    onSkull,
    round,
    skull,
    texel,
} from "./head.mjs";
import { mix, smooth } from "./maths.mjs";
import { mohawkOf } from "./mohawk.mjs";
import { sew } from "./sculpt.mjs";

const LIGHT = studio({
    base: 0.74,
    key: 0.34,
    edge: 0.24,
    up: 0.12,
    down: 0.26,
    sharp: 2.4,
});

export function person({ look, glasses, crown, ...own }) {
    const beard = beardOf(own.beard);
    const hair = own.hair && mohawkOf(own.hair);
    /** Plain skin, softly lit; the neck is darker where it meets the head. */
    const colourOf =
        (top) =>
        ({ p, n, open, limb = 0, dye }) =>
            dye(
                "skin",
                mix(SKIN(n), LIMB(n), limb) *
                    mix(1, open, DEEP_SKIN) *
                    (1 -
                        0.32 * smooth(0.05, 0, skull([p[0], top - p[1], p[2]])))
            );

    /** The skin of the head. */
    const paintSkin = ({ p, n, open, dye }) => {
        // A little shadow over the edge of the beard, and under the hair.
        const near = [beard.inside(p), hair ? hair.inside(p) : -1].map(
            (far, i) => 1 - [0.16, 0.22][i] * smooth(-0.022, 0, far)
        );
        // Right under the hair the shadow that was looked up is uneven.
        const light = hair
            ? mix(open, 1, smooth(-0.09, -0.03, hair.inside(p)))
            : open;
        return dye(
            "skin",
            even(LIGHT, n) * mix(0.5, 1, light) * near[0] * near[1]
        );
    };
    const blend = (a, b, much) => a.map((v, i) => mix(v, b[i], much));
    /** The same with the edges of beard and hair on it. */
    const paintSkull = (how) => {
        const soft = beard.soft(how.p);
        const much = Math.max(
            smooth(-soft, soft, beard.inside(how.p)),
            hair ? hair.on(how.p) : 0
        );
        const skin = paintSkin(how);
        return much ? blend(skin, how.dye("leaf", beard.fur(how)), much) : skin;
    };
    /** Hair, which fades into the skin at its edge as on the skull. */
    const paintHair = (how) => {
        const much = hair.on(onSkull(how.p));
        const dark = hair.painter(how);
        return much < 1 ? blend(paintSkin(how), dark, much) : dark;
    };

    function buildHead(mesh, { top }) {
        const place = ([x, t, z], [a, b, c], side, paint) =>
            mesh.vertex(
                [x * side, top - t, z],
                [a * side, -b, c],
                "head",
                paint
            );
        // The skull, but for what lies deep under the beard and the hair.
        const covered = (p) =>
            beard.inside(p) > 0.012 || (hair && hair.high(p) > 0.014);
        const ROWS = 18;
        for (const side of [1, -1]) {
            const start = mesh.tris.length;
            const hidden = {};
            const on = (down, angle) => {
                const n = [
                    Math.sin(down) * Math.sin(angle),
                    -Math.cos(down),
                    -Math.sin(down) * Math.cos(angle),
                ];
                const p = [
                    n[0] * SKULL,
                    SKULL + n[1] * SKULL,
                    AHEAD + n[2] * SKULL,
                ];
                const v = place(p, n, side, {
                    at: texel("skull", round(angle), downward(down)),
                });
                hidden[v] = covered(p);
                return v;
            };
            // A place on the very side in every row, for a round outline.
            const count = (i) =>
                2 *
                Math.max(1, Math.round(5.5 * Math.sin((i / ROWS) * Math.PI)));
            const rows = Array.from({ length: ROWS - 1 }, (_, i) =>
                Array.from({ length: count(i + 1) + 1 }, (_, k) =>
                    on(((i + 1) / ROWS) * Math.PI, (k / count(i + 1)) * Math.PI)
                )
            );
            rows.reduce((a, b) => (sew(mesh, a, b, "skull"), b));
            for (const [pole, near] of [
                [on(0, Math.PI / 2), rows[0]],
                [on(Math.PI, Math.PI / 2), rows[ROWS - 2]],
            ])
                for (let k = 0; k < near.length - 1; k++)
                    mesh.tri(pole, near[k], near[k + 1], "skull");
            for (let i = mesh.tris.length - 1; i >= start; i--)
                if (mesh.tris[i].every((v) => hidden[v])) {
                    mesh.tris.splice(i, 1);
                    mesh.parts.splice(i, 1);
                }
            mesh.face(start);
        }
        beard.build(mesh, place);
        if (hair) hair.build(mesh, place);
        buildGlasses(mesh, place, glasses);
        const goldwork = crown && buildCrown(mesh, place, top, crown);

        const painted = (paint) => {
            const f = ({ p, ...rest }) =>
                paint({ p: [Math.abs(p[0]), top - p[1], p[2]], ...rest });
            f.fine = true;
            return f;
        };
        return {
            painters: {
                ...goldwork,
                skull: painted(paintSkull),
                beard: painted(beard.painter),
                ...(hair && { hair: painted(paintHair) }),
            },
        };
    }
    return { look, colourOf, buildHead, loose: "head" };
}
