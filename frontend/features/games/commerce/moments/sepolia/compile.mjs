// Offline, deterministic compiler. No RPC client, signing key or deploy command.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import solc from "solc";

export const name = "LunaMoments.sol";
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
                "*": {
                    "": ["ast"],
                    "*": ["evm.bytecode.object", "evm.deployedBytecode", "abi"],
                },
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
                    new URL("node_modules/" + path, import.meta.url),
                    "utf8"
                );
                input.sources[path] = { content: contents };
                return { contents };
            },
        })
    );
    for (const e of output.errors ?? [])
        if (e.severity === "error") throw Error(e.formattedMessage);
    const compiled = output.contracts[name].LunaMoments;
    return { compiled, output, input };
}
if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(process.argv[1]).href
) {
    if (process.argv.length !== 3) throw Error("Pass a new JSON output path");
    const { compiled, input } = compile();
    writeFileSync(
        process.argv[2],
        JSON.stringify(
            {
                contract: name + ":LunaMoments",
                network: "eip155:11155111",
                compiler: solc.version(),
                constructor: "address authorizer",
                abi: compiled.abi,
                bytecode: "0x" + compiled.evm.bytecode.object,
                compilerInput: input,
            },
            null,
            2
        ) + "\n",
        { flag: "wx" }
    );
    console.log(
        "Compiled Sepolia contract. No address or deployment transaction created."
    );
}
