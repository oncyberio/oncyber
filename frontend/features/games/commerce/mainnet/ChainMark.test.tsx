/** @jest-environment node */
import { existsSync } from "fs";
import { resolve } from "path";
import { renderToStaticMarkup } from "react-dom/server";
import { ChainMark, type ChainName } from "./ChainMark";
import { relaySources } from "./relayFunding";

const marks: ChainName[] = [
    ...relaySources.map(({ name }) => name),
    "tempo",
    "metamask",
    "privy",
    "relay",
    "usdc",
];

test.each(marks)(
    "%s has local artwork and is decorative next to text",
    (name) => {
        const html = renderToStaticMarkup(<ChainMark name={name} />);
        const src = /src="(.*?)"/.exec(html)?.[1];
        expect(src).toMatch(
            /^\/(icons\/checkout|v2\/icons)\/[a-z]+\.(svg|png)$/
        );
        expect(
            existsSync(resolve(__dirname, "../../../../public", src.slice(1)))
        ).toBe(true);
        expect(html).toContain('alt=""');
    }
);

test("standalone icons identify the network and reserve space before load", () => {
    const html = renderToStaticMarkup(
        <ChainMark name="tempo" label="Tempo" size={20} />
    );
    expect(html).toContain('alt="Tempo"');
    expect(html).toContain('width="20"');
    expect(html).toContain('height="20"');
});
