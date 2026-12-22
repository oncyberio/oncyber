import { type Plan, validatePlan } from "./plan";

/** The only creator input is JSON. Keep it out of JavaScript, HTML,
 * command arguments and archive paths, even for hand-edited imports. */
export function projectFiles(
    template: Record<string, string>,
    raw: Plan,
    id: string
) {
    const plan = validatePlan(raw);
    if (!/^[a-z][a-z0-9-]{2,31}$/.test(id) || /--|-$|-party(-|$)/.test(id))
        throw new Error("Choose a valid Oncyber project id.");
    const files = { ...template };
    const json = (value: unknown) => JSON.stringify(value, null, 4) + "\n";
    const pkg = JSON.parse(files["package.json"]);
    pkg.name = pkg.oncyber.id = id;
    files["package.json"] = json(pkg);
    const manifest = JSON.parse(files["game.json"]);
    manifest.name = plan.title;
    files["game.json"] = json(manifest);
    files["public/plan.json"] = json(plan);
    return files;
}

export async function downloadProject(
    plan: Plan,
    id = "world-" + crypto.randomUUID().slice(0, 8)
): Promise<void> {
    const [{ strToU8, zipSync }, template, sdk] = await Promise.all([
        import("three/examples/jsm/libs/fflate.module.js"),
        fetch("/world-builder/template.json"),
        fetch("/world-builder/oncyber-sdk.tgz"),
    ]);
    if (!template.ok || !sdk.ok)
        throw new Error("Could not load the project files. Try again.");
    const files = projectFiles(await template.json(), plan, id);
    const archive = Object.fromEntries(
        Object.entries(files).map(([file, text]) => {
            if (
                file
                    .split("/")
                    .some(
                        (part) => !part || part === ".." || /[\\:]/.test(part)
                    )
            )
                throw new Error("Invalid project file path.");
            return [id + "/" + file, strToU8(text)];
        })
    );
    archive[id + "/oncyber-sdk.tgz"] = new Uint8Array(await sdk.arrayBuffer());
    const url = URL.createObjectURL(
        new Blob([zipSync(archive, { level: 0 })], {
            type: "application/zip",
        })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = id + ".zip";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}
