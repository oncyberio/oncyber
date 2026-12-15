// `node --import <this file>`: lets the check tool load the SDK's
// TypeScript source from an installed package (ts-hook.mjs).
import { register } from "node:module";

register("./ts-hook.mjs", import.meta.url);
