// Runs inside the wardrobe page (see export-kit.mjs). `R` holds the page's own
// functions, under the names its build gives them:
//   Ui(small)     part groups, each with one mesh per variant
//   $b(key, mesh) the full-detail ("Studio") mesh the page exports for a part
//   Nx(recipe)    a whole full-detail avatar (used here to make a uniform)
//   Cx(fabric)    the fabric panel a clothed vertex reads its folds from
//   D6(small)     the shared fabric sheet, 2 x 2 cells, one cell per cut
//   Ou(recipe)    the sixteen dyes of a recipe
//   Uc(name), Tb(role)  the named characters and Luna's three uniforms
//   S6(), R6(name)      the skeleton and the VRM description the page writes
(() => {
    const R = window.__regulars;
    const base64 = (view) => {
        const bytes = new Uint8Array(
            view.buffer,
            view.byteOffset,
            view.byteLength
        );
        let text = "";
        for (let i = 0; i < bytes.length; i += 0x8000)
            text += String.fromCharCode.apply(
                null,
                bytes.subarray(i, i + 0x8000)
            );
        return btoa(text);
    };
    const SHEET = [1024, 896];
    const parts = [];
    for (const group of R.Ui(false))
        group.variants.forEach((variant, index) =>
            parts.push({
                label: group.label,
                // The page numbers its slots -1 (worn by every recipe), 0 head,
                // 1 top, 2 bottom, 3 shoe. The kit calls the first one "body",
                // slot 0 with the one choice 0, and adds one to the others.
                slot: group.slot + 1,
                variant: group.slot < 0 ? 0 : variant,
                mesh: R.$b(group.label + index, group.meshes[index]),
            })
        );
    const roles = R.Lb.slice();
    const prints = {};
    roles.forEach((role, index) => {
        R.Nx(R.Tb(role));
        const mesh = R.ea.get(role);
        parts.push({ label: role, slot: 5, variant: index + 1, mesh });
        prints[role] = base64(mesh.print);
    });
    const vertexCount = parts.reduce((n, p) => n + p.mesh.vertices.length, 0);
    const indexCount = parts.reduce((n, p) => n + p.mesh.indices.length, 0);
    const position = new Float32Array(vertexCount * 3);
    const normal = new Float32Array(vertexCount * 3);
    const sheet = new Float32Array(vertexCount * 2);
    // Per vertex: bone A, bone B, weight of B (0..255), dye, fabric cell.
    const meta = new Uint8Array(vertexCount * 5);
    const indices = new Uint32Array(indexCount);
    const table = [];
    let v = 0;
    let i = 0;
    for (const part of parts) {
        const vertexStart = v;
        const indexStart = i;
        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];
        for (const vertex of part.mesh.vertices) {
            for (let axis = 0; axis < 3; axis++) {
                const value = Math.fround(vertex.p[axis] * 0.001);
                position[v * 3 + axis] = value;
                min[axis] = Math.min(min[axis], value);
                max[axis] = Math.max(max[axis], value);
                // As the page writes it: a component too small to matter is 0.
                normal[v * 3 + axis] =
                    Math.abs(vertex.n[axis]) < 1e-12 ? 0 : vertex.n[axis];
            }
            // Clothed vertices read a fabric panel; the rest read the shade
            // ramp, at the row of their dye. This is the page's own rule.
            sheet[v * 2] =
                (vertex.st?.[0] ?? 0.5 + (95 * vertex.shade) / 1.32) / SHEET[0];
            sheet[v * 2 + 1] =
                (vertex.st?.[1] ?? SHEET[1] - 64 + (vertex.slot + 0.5) * 4) /
                SHEET[1];
            let dye = vertex.slot;
            let cell = 0;
            if (vertex.st) {
                const panel = R.Cx(vertex.fabric);
                if (panel.cut !== part.variant || part.slot === 5)
                    throw Error("Fabric of another cut in " + part.label);
                dye = panel.slot;
                cell = panel.cut;
            }
            meta.set(
                [vertex.a, vertex.b, Math.round(255 * vertex.w), dye, cell],
                v * 5
            );
            v++;
        }
        for (const index of part.mesh.indices) indices[i++] = index;
        table.push({
            label: part.label,
            slot: part.slot,
            variant: part.variant,
            vertices: [vertexStart, v - vertexStart],
            indices: [indexStart, i - indexStart],
            min,
            max,
            panels: (part.mesh.tiles || []).map((tile) => ({
                key: tile.key,
                at: [tile.X, tile.Y, tile.w, tile.h],
                dye: tile.slot,
                cell: tile.cut,
            })),
        });
    }
    const fabric = R.D6(false);
    const recipes = {};
    for (const name of R.Ze) recipes[name] = R.Uc(name);
    for (const role of roles) recipes["Luna " + role] = R.Tb(role);
    const dyes = {};
    for (const [key, recipe] of Object.entries(recipes))
        dyes[key] = R.Ou(recipe).map((dye) => Array.from(dye));
    const skeleton = R.S6();
    return JSON.stringify({
        parts: table,
        recipes,
        dyes,
        names: {
            tops: R.U0,
            bottoms: R.k0,
            shoes: R.W0,
            characters: R.Ze,
            roles,
            dyes: R.ji,
        },
        skeleton: {
            nodes: skeleton.nodes,
            inverseBind: skeleton.matrices,
        },
        vrm: R.R6("Regulars kit"),
        fabric: {
            width: fabric.image.width,
            height: fabric.image.height,
            data: base64(fabric.image.data),
        },
        prints,
        position: base64(position),
        normal: base64(normal),
        sheet: base64(sheet),
        meta: base64(meta),
        indices: base64(indices),
    });
})();
