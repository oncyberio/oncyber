/** @jest-environment jsdom */
import { connectAhead } from "./connectAhead";

test("asks the browser for each host again, and never piles up", () => {
    const hints = () => [
        ...document.head.querySelectorAll<HTMLLinkElement>("link"),
    ];
    connectAhead();
    const first = hints();
    expect(first.map((link) => [link.rel, link.href])).toEqual([
        ["preconnect", "https://auth.privy.io/"],
        ["preconnect", "https://rpc.tempo.xyz/"],
    ]);
    connectAhead();
    expect(hints()).toHaveLength(2);
    for (const link of hints()) expect(first).not.toContain(link);
});
