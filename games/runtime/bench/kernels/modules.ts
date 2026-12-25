import { readFileSync } from "node:fs";
import type { Modules } from "./contacts.ts";

export function load(): Modules {
    const modules: Modules = {};
    for (const language of ["cpp", "rust"]) {
        for (const variant of ["base", "simd"]) {
            const key = language + "-" + variant;
            const url = new URL("./build/" + key + ".wasm", import.meta.url);
            modules[key] = new WebAssembly.Module(readFileSync(url));
        }
    }
    return modules;
}
