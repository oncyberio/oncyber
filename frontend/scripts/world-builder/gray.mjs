// Read only. No prompts, inference calls, payment instructions or secrets
// are sent to the terminal. Use the key scoped to this builder deployment.
import {
    availableMicros,
    grayGet,
    grayLimits,
    million,
} from "../../utils/worldBuilder/gray.ts";

function rate(model, name) {
    const perMillion = model.pricing_per_million?.[name];
    const n = perMillion ?? model.pricing?.[name];
    if (typeof n !== "number" && !(typeof n === "string" && n.trim()))
        return NaN;
    const price = Number(n) * (perMillion == null ? million : 1);
    return Number.isFinite(price) && price >= 0 ? price : NaN;
}

function candidate(model, limits) {
    const id = model?.id;
    if (typeof id !== "string" || !/^[\w./:-]+$/.test(id)) return;
    const protocols = [
        ...(model.endpoints ?? []).map((ep) => ep.protocol),
        ...(model.supported_protocols ?? []),
        ...(model.protocols ?? []),
    ];
    if (protocols.length && !protocols.includes("open_ai_chat")) return;
    const input = rate(model, "prompt"),
        output = rate(model, "completion");
    if (!(input <= limits.input / million && output <= limits.output / million))
        return;
    return {
        id,
        input: Number(input.toFixed(8)),
        output: Number(output.toFixed(8)),
        exampleUsd: Number(
            ((4000 * input + 500 * output) / million).toFixed(7)
        ),
    };
}

async function inspect() {
    const limits = grayLimits();
    if (!limits) throw new Error("Check the configured USD amounts.");
    const key = process.env.GRAY_API_KEY?.trim();
    const [account, catalog] = await Promise.all([
        grayGet("key", key),
        grayGet("models", key),
    ]);
    const available = availableMicros(account, limits.floor);
    console.log("Gray balance (USD)", Number(account.balance));
    console.log(
        "Available after reserve and key limit (USD)",
        available / million
    );
    if (account.limit == null)
        console.warn("This key has no reported spend limit.");
    const matches = catalog
        .map((m) => candidate(m, limits))
        .filter(Boolean)
        .sort((a, b) => a.exampleUsd - b.exampleUsd);
    console.log(
        "Input and output in USD per million tokens. Example uses 4,000 in and 500 out."
    );
    console.table(matches.slice(0, 12));
    const selected = process.env.WORLD_BUILDER_MODEL?.trim();
    if (
        !matches.length ||
        (selected && !matches.some((m) => m.id === selected))
    )
        throw new Error(
            "No matching model under the configured rates. Check the key scope and model ID."
        );
    if (!available)
        throw new Error("The credit reserve or key limit prevents spending.");
    console.log(
        "Confirm JSON output and trusted host support in Gray before enabling inference."
    );
}

inspect().catch((error) => {
    console.error("Unable to check Gray.", error.message);
    process.exitCode = 1;
});
