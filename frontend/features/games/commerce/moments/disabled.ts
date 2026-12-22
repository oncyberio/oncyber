import type { NextApiRequest, NextApiResponse } from "next";

// No dependencies, no login or provider calls on an unconfigured deployment.
export async function openGameWallet() {
    return undefined;
}
export async function prepareHost() {
    return undefined;
}
export function prepareGuest() {
    return undefined;
}
export default function unavailable(
    _req: NextApiRequest,
    res: NextApiResponse
) {
    res.setHeader("Cache-Control", "private, no-store");
    return res.status(404).end();
}
