/**
 * Whether the Regulars are drawn from their shared kit or each from its own
 * avatar file, as before the kit.
 *
 * The kit is the default. `?regulars=files` on any page that draws them
 * puts the files back, to compare the two or to rule the kit out when
 * something looks wrong.
 */
export function regularsFromKit(
    search: string | undefined = typeof window === "undefined"
        ? undefined
        : window.location?.search
): boolean {
    if (!search) return true;
    try {
        return new URLSearchParams(search).get("regulars") !== "files";
    } catch {
        return true;
    }
}

/**
 * How the kit draws a crowd of Regulars.
 *
 * - `looks`: one draw for each set of parts on screen, holding those parts
 *   and nothing else (`wear.ts`). A visitor costs the triangles it shows,
 *   and thirteen Regulars and Pip are at most fourteen draws.
 * - `one`: every Regular on a page in one draw. Each visitor then submits
 *   the whole kit, and the vertex stage folds away what its look does not
 *   wear: about six times the triangles a visitor shows.
 *
 * Either way the Regulars are one source model, one set of sheets and one
 * baked animation between them.
 */
export type RegularsDraw = "one" | "looks";

/**
 * What a page gets when it does not say: a draw for each look, so that a
 * crowd costs the triangles it shows.
 */
export const REGULARS_DRAW: RegularsDraw = "looks";

/**
 * `?regulars=one` or `?regulars=looks` on any page that draws the Regulars
 * chooses for that page, to compare the two.
 */
export function regularsDraw(
    search: string | undefined = typeof window === "undefined"
        ? undefined
        : window.location?.search
): RegularsDraw {
    if (!search) return REGULARS_DRAW;
    try {
        const asked = new URLSearchParams(search).get("regulars");
        return asked === "looks" || asked === "one" ? asked : REGULARS_DRAW;
    } catch {
        return REGULARS_DRAW;
    }
}
