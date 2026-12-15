// Read only the game's source. Reuse the full check's validators without
// running game code or writing any release files or check reports.
import { declaredInput } from "../../games/runtime/src/bot.ts";
import { describeDevices } from "../../games/runtime/src/devices.ts";
import { checkBindings } from "../../games/runtime/src/keys.ts";
import { contractFindings } from "./contract-check.mjs";
import { checkListing } from "./listing.mjs";
import { networkStage } from "./networkCheck.mjs";
import { readGameFiles, staticFindings } from "./process.mjs";
import { savedStaticFindings } from "./saved-data.mjs";

export async function checkSource({ id, manifest, dir: source }) {
    const findings = [],
        warnings = [];
    const add = (topic, items, target = findings) => {
        for (const { code, message, path } of items) {
            const page =
                path?.split(".")[0] === "commerce"
                    ? "commerce"
                    : code.startsWith("BRIEF_")
                    ? "brief"
                    : code.startsWith("PARTY_")
                    ? "party"
                    : topic;
            target.push({
                code,
                message,
                topic: page,
                ...(path ? { path } : {}),
            });
        }
    };
    const contract = contractFindings({ id, manifest, source, listed: true });
    add("contract", contract.findings);
    add("contract", contract.warnings, warnings);
    if (manifest && typeof manifest === "object" && !Array.isArray(manifest)) {
        add("listing", checkListing(manifest).findings);
        add(
            "good-game",
            await staticFindings({ manifest, files: readGameFiles(source) })
        );
        add("keys-focus", checkBindings(declaredInput(manifest)));
        add("trust", networkStage(manifest).findings());
        add(
            "saved-data",
            await savedStaticFindings({ id, manifest, sync: false })
        );
        const steps = contract.scenario?.steps;
        const actions = Array.isArray(steps)
            ? steps
                  .filter((step) => step?.type === "action")
                  .map((step) => step.action)
            : [];
        add("devices", describeDevices(manifest, actions).findings, warnings);
    }
    return { findings, warnings };
}
