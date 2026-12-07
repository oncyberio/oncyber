// What both tools share: reading the built data and the list of people,
// and turning a person's entry into shape weights.
import fs from "node:fs";
import path from "node:path";
import { loadPerson } from "../../../frontend/features/human-avatar/person";
import type { PersonData } from "../../../frontend/features/human-avatar/person";
import type { Spec } from "./shape";

export async function readData(dataDir: string): Promise<PersonData> {
    return loadPerson(async (name) => {
        const bytes = fs.readFileSync(path.join(dataDir, name));
        return bytes.buffer.slice(
            bytes.byteOffset,
            bytes.byteOffset + bytes.byteLength
        ) as ArrayBuffer;
    });
}

export function readPeople(listFile: string, only: string): Spec[] {
    const specs: Spec[] = JSON.parse(fs.readFileSync(listFile, "utf8"));
    const chosen = specs.filter((spec) => !only || spec.name === only);
    if (!chosen.length) throw new Error(`nobody named ${only} in ${listFile}`);
    return chosen;
}

export { shapeOf } from "./shape";
export type { Spec } from "./shape";
