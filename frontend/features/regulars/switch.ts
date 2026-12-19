/**
 * Whether the Regulars are drawn from their shared kit (all together, in
 * one draw) or each from its own avatar file, as before the kit.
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
