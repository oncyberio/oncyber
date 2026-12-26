import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import list from "../../../../games/runtime/messages.json";

// games/runtime/messages.json is the one list of what a game and its page
// say to each other. This test holds the page's side to it: every listed
// kind is still handled by the file the list names, and the page sends and
// hears no kind the list leaves out. The game's side is held by
// games/runtime/test/messages.test.mjs.
//
// The list names a page file by its path under frontend/features/games
// (`contract/gameInput.ts`).
const here = join(__dirname, "..");
// The page's files: this feature's folders, and the frame helpers it shares
// with worlds (features/frame).
const pageFiles = (dir: string, prefix = ""): string[] =>
    readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.name !== "node_modules")
        .flatMap((entry) =>
            entry.isDirectory()
                ? pageFiles(join(dir, entry.name), `${prefix}${entry.name}/`)
                : [`${prefix}${entry.name}`]
        );
const kinds = Object.entries(
    list.kinds as Record<
        string,
        { from: string; page: string | null; check?: boolean }
    >
);
/** `kind` written as a message kind: quoted, or after a prefix or its colon. */
const mentions = (text: string, kind: string) =>
    new RegExp(`(["\`:}])${kind}(?![a-z-])`).test(text);

test("every listed kind is handled by the page file the list names", () => {
    for (const [kind, { page, check }] of kinds) {
        // A kind only the check uses has no handler on the site's page.
        if (check) continue;
        expect(`${kind}: ${page && existsSync(join(here, page))}`).toBe(
            `${kind}: true`
        );
        expect(
            mentions(readFileSync(join(here, page), "utf8"), kind)
                ? kind
                : `${page} no longer handles "${kind}"`
        ).toBe(kind);
    }
});

// Exempt only the comparison inside each known account declaration.
// If its context changes or occurs twice, require review instead of guessing.
const identity = "commerce/moments/sepolia/identity.ts";
const tempo = "commerce/tempo.ts";
const accountChecks = new Map([
    [
        identity,
        `
    const wallets = verified.filter(
        (l) => l.type === "wallet" && l.chain_type === "ethereum"
    );`,
    ],
    [
        tempo,
        `
    const connected =
        login?.type === "ethereum" &&
        expected &&
        login.walletId?.toLowerCase() === expected.toLowerCase()
            ? login.eth
            : null;`,
    ],
]);

function pageKinds(file: string, source: string) {
    const text = storedRows(file, source.replace(/\r\n/g, "\n"));
    const account = accountChecks.get(file);
    const start = account ? text.indexOf(account) : -1;
    const exempt =
        start >= 0 && start === text.lastIndexOf(account)
            ? start + account.indexOf("type ===")
            : -1;

    // How the page's files spell a kind where one is sent or matched.
    const spellings = [
        /\bpost(?:Game\.current)?\("([a-z][a-z-]*)"/g,
        /\b(?:kind|type) [!=]== "([a-z][a-z-]*)"/g,
        /\$\{(?:game|GAME|options\.game)\}:([a-z][a-z-]*)/g,
        /\$\{(?:options\.)?prefix\}([a-z][a-z-]*)/g,
        /\$\{GAME_MESSAGE_PREFIX\}([a-z][a-z-]*)/g,
    ];
    const notMessages = new Set([
        // `typeof type !== "string"`.
        "string",
        // Between the page and the lobby around it, not the game.
        "lobby-identity",
        "identity-request",
        // The room's roster reaches the game inside `party`, not by itself.
        "roster",
        // What a `health` message carries, and what the page records of it.
        "frames",
        "stage",
        "stage-failed",
        "load-failed",
        // What a visit used, as the page records it (usageSummary.ts).
        "downloads",
        // Ledger inventory classes and authenticated private room proofs.
        // None of these are game-frame messages.
        "consumable",
        "collectible",
        "pair",
        "reward",
        // Who a result's player is.
        "cpu",
        // What a game's setting is (gameSettings.ts).
        "toggle",
        "choice",
        "range",
    ]);
    const found: string[] = [];
    for (const spelling of spellings)
        for (const match of text.matchAll(spelling)) {
            const kind = match[1];
            if (!notMessages.has(kind) && match.index !== exempt)
                found.push(kind);
        }
    return found;
}

test.each([
    ["health/gameHealthSummary.ts", "multiplayer", 'post("multiplayer")'],
    [
        "health/gameHealthSummary.ts",
        "multiplayer",
        'message.kind === "multiplayer"',
    ],
    ["health/gameHealthSummary.ts", "transport", 'post("transport")'],
    [
        "health/gameHealthSummary.ts",
        "transport",
        'message.kind === "transport"',
    ],
    ["health/transportHealth.ts", "transport", 'message.kind === "transport"'],
    ["health/transportHealth.ts", "candidate-pair", 'post("candidate-pair")'],
    [
        "health/transportHealth.ts",
        "inbound-rtp",
        'message.type === "inbound-rtp"',
    ],
    [identity, "wallet", 'messages.some((l) => l.type === "wallet")'],
    [identity, "wallet", 'verified.filter((l) => l.type === "wallet")'],
    [identity, "wallet", 'message.type === "wallet"'],
    [identity, "wallet", 'post("wallet")'],
    [tempo, "ethereum", 'incoming.relogin?.type === "ethereum"'],
    [tempo, "ethereum", 'message.login?.type === "ethereum"'],
    [tempo, "ethereum", 'login?.type === "ethereum"'],
    [tempo, "ethereum", 'message.type === "ethereum"'],
    [tempo, "ethereum", 'postGame.current("ethereum")'],
])("%s detects %s in %s", (file, kind, probe) => {
    const source = readFileSync(join(here, file), "utf8");
    expect(pageKinds(file, source)).not.toContain(kind);
    expect(pageKinds(file, source + "\n" + probe)).toContain(kind);
});

// Stored field-health rows and browser RTCStats report types are not
// frame messages. Only exempt each exact, uniquely occurring guard in its
// own file; never exempt a message kind across the codebase.
function storedRows(file: string, text: string) {
    const guards: Record<string, string[]> = {
        "health/gameHealthSummary.ts": [
            '    if (value.kind === "multiplayer") {',
            '            } else if (event.kind === "multiplayer") {',
            '    if (value.kind === "transport") {',
            '        if (event.kind === "transport") continue;',
            '            } else if (event.kind === "transport") {',
        ],
        "health/transportHealth.ts": [
            '                    r.type === "transport" &&',
            '                r.type === "candidate-pair" &&',
            '            r.type !== "candidate-pair" ||',
            '                r.type === "inbound-rtp" &&',
        ],
    };
    for (const line of guards[file] ?? []) {
        const guard = "\n" + line + "\n";
        if (text.indexOf(guard) === text.lastIndexOf(guard))
            text = text.replace(guard, "\n");
    }
    return text;
}

test("stored multiplayer rows leave message checks intact", () => {
    const file = "health/gameHealthSummary.ts";
    const text = readFileSync(join(here, file), "utf8").replace(/\r\n/g, "\n");
    const handler = 'if (message.kind === "multiplayer") post("multiplayer");';
    expect(storedRows(file, text + handler)).toContain(handler);
    expect(storedRows(file, text + text)).toBe(text + text);
    expect(storedRows("other.ts", text)).toBe(text);
});

test("RTCStats guards leave frame-message checks intact", () => {
    const file = "health/transportHealth.ts";
    const text = readFileSync(join(here, file), "utf8").replace(/\r\n/g, "\n");
    const handler =
        'if (message.type === "candidate-pair") post("candidate-pair");';
    expect(storedRows(file, text + handler)).toContain(handler);
    expect(storedRows(file, text + text)).toBe(text + text);
    expect(storedRows("other.ts", text)).toBe(text);
});

test("the page sends and hears no kind the list leaves out", () => {
    const used = new Map<string, string>();
    for (const file of [
        ...pageFiles(here),
        ...pageFiles(join(here, "../frame"), "../frame/"),
    ]) {
        if (!/\.tsx?$/.test(file) || /\.(test|jest)\./.test(file)) continue;
        const text = readFileSync(join(here, file), "utf8");
        for (const kind of pageKinds(file, text)) used.set(kind, file);
    }
    expect(used.size).toBeGreaterThan(25);
    const unlisted = [...used]
        .filter(([kind]) => !Object.hasOwn(list.kinds, kind))
        .map(
            ([kind, file]) =>
                `${file} uses "${kind}", which games/runtime/messages.json does not list`
        );
    expect(unlisted).toEqual([]);
});
