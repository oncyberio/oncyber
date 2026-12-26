// Turns LunaPhotos.sol into collection.json, the bytes the site sends when it
// creates the collection. Offline and repeatable: contract.test.mjs fails
// when the two no longer match.
//
//   node frontend/features/games/commerce/photos/compile.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { format } from "prettier";

// The compiler and OpenZeppelin are locked beside the wallet they came with.
const kit = new URL("../moments/sepolia/package.json", import.meta.url);
const require = createRequire(kit);
const solc = require("solc");
const name = "LunaPhotos.sol";

export function compile() {
    if (!solc.version().startsWith("0.8.34+"))
        throw Error("Check the compiler lock");
    const input = {
        language: "Solidity",
        sources: {
            [name]: {
                content: readFileSync(new URL(name, import.meta.url), "utf8"),
            },
        },
        settings: {
            evmVersion: "cancun",
            optimizer: { enabled: true, runs: 200 },
            outputSelection: {
                "*": { "*": ["evm.bytecode.object", "abi"] },
            },
        },
    };
    const output = JSON.parse(
        solc.compile(JSON.stringify(input), {
            import(path) {
                if (
                    !path.startsWith("@openzeppelin/contracts/") ||
                    path.includes("..")
                )
                    throw Error("Unexpected Solidity import");
                const contents = readFileSync(
                    new URL("node_modules/" + path, kit),
                    "utf8"
                );
                input.sources[path] = { content: contents };
                return { contents };
            },
        })
    );
    for (const e of output.errors ?? [])
        if (e.severity === "error") throw Error(e.formattedMessage);
    const { abi, evm } = output.contracts[name].LunaPhotos;
    return { abi, bytecode: "0x" + evm.bytecode.object, input };
}

/** What the site keeps. The explorer asks for the rest to verify the code. */
export const artifact = (compiled) => ({
    source: name,
    compiler: solc.version(),
    evmVersion: compiled.input.settings.evmVersion,
    optimizer: compiled.input.settings.optimizer,
    bytecode: compiled.bytecode,
});

if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(process.argv[1]).href
) {
    const compiled = compile();
    writeFileSync(
        new URL("collection.json", import.meta.url),
        await format(JSON.stringify(artifact(compiled)), {
            parser: "json",
            tabWidth: 4,
        })
    );
    // For the block explorer's "standard JSON input", when asked for.
    if (process.argv[2])
        writeFileSync(process.argv[2], JSON.stringify(compiled.input, null, 2));
    console.log("collection.json", compiled.bytecode.length / 2 - 1, "bytes");
}
