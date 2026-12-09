// Small steps the command line shares.
import { readGlb, writeGlb } from "./glb.mjs";
import { toKtx2 } from "./compress.mjs";

/** Writes `<name>.ktx2.glb` beside a GLB and returns its path. */
export async function compress(path, { size = 2048 } = {}) {
    const doc = await readGlb(path);
    await toKtx2(doc, { size });
    const out = path.replace(/\.glb$/, ".ktx2.glb");
    await writeGlb(doc, out);
    return out;
}
