// What both tools share: reading the built data and the list of people,
// and turning a person's entry into shape weights.
import fs from "node:fs";
import path from "node:path";
import {
    loadPerson,
    randomWeights,
    sampleBody,
    sampleHead,
} from "../../../frontend/features/human-avatar/person";
import type { PersonData } from "../../../frontend/features/human-avatar/person";

export interface Spec {
    name: string;
    kind?: {
        gender: "female" | "male";
        ancestry: "middleEastern" | "asian" | "white" | "black";
    };
    head?: number;
    headSpread?: number;
    body?: number;
    /** -1 lean to 1 heavy, 0 soft to 1 muscular, height against the average. */
    weight?: number;
    muscle?: number;
    stature?: number;
    /** Shape weights added by hand to the made-up ones. */
    headShape?: number[];
    bodyShape?: number[];
    skin?: Record<string, unknown>;
    eyes?: "brown" | "blue" | "green";
    freckles?: number;
    hair?: string;
    outfit?: string;
    size?: number;
}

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

/** A person's head and body weights from their entry. */
export function shapeOf(data: PersonData, spec: Spec) {
    const head = Array.from(
        spec.kind
            ? sampleHead(data, {
                  ...spec.kind,
                  seed: spec.head ?? 1,
                  spread: spec.headSpread ?? 1,
                  weight: spec.weight,
              })
            : randomWeights(
                  spec.head ?? 0,
                  spec.head ? data.headModes : 0,
                  spec.headSpread ?? 0.9
              )
    );
    (spec.headShape ?? []).forEach((w, k) => (head[k] = (head[k] ?? 0) + w));
    const body = Array.from(
        sampleBody({
            gender: spec.kind?.gender ?? "female",
            weight: spec.weight,
            muscle: spec.muscle,
            seed: spec.body,
        })
    );
    (spec.bodyShape ?? []).forEach((w, k) => (body[k] = (body[k] ?? 0) + w));
    return { head, body };
}
