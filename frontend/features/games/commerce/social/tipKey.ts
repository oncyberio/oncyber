import { createHash } from "crypto";
export const canonicalAccount = (id: string) =>
    /^0x[0-9a-f]{40}$/i.test(id) ? id.toLowerCase() : id;
export const tipKey = (id: string) =>
    "tempo_" + createHash("sha256").update(canonicalAccount(id)).digest("hex");
