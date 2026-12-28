/**
 * What a game reports about avatars through `inspect()`, and the rule
 * `pnpm games:check` holds it to. Plain data: usable by a game that draws
 * avatars with its own code, and by the check script in Node.
 */

/**
 * @typedef {object} AvatarFacts
 * @property {"vrm" | "stand-in" | "none"} avatarSelf What the visitor's body is right now: an Oncyber avatar ("vrm"), a figure the game made ("stand-in", which no game should draw: see standInAdvice), or nothing yet.
 * @property {boolean} avatarSelfInFrame The visitor's body was drawn in the last frame, inside the camera's view.
 * @property {number} avatarOthers Other players the page announced.
 * @property {number} avatarOthersDrawn Of those, how many were drawn in the last frame.
 * @property {number} avatarOthersVrm Of those drawn, how many as their own Oncyber avatar (not a stand-in).
 * @property {"none" | "crouched" | "rising" | "standing"} avatarArrival
 * @property {boolean} avatarFacingCamera
 * @property {boolean} avatarHandsEmpty
 * @property {number} avatarTalking Players the page reports as speaking.
 * @property {number} [avatarVoiceWaves] Speakers with an active wave inside the name pill.
 * @property {string} [avatarPlaying] The dominant clip on the local body.
 * @property {string[]} [avatarClips] Locomotion clips available on the local body.
 * @property {string} avatarEmote The visitor's current emote, or "".
 * @property {number} avatarSelfChanges Times the visitor's avatar was swapped in place for another (the page's `avatar` message).
 * @property {"page" | "game" | "none"} avatarMotion Where the avatars' walk, run and jump clips came from: the page (the lobby's own), the game's stand-ins, or nowhere.
 * @property {number} [avatarSpeech] Chat lines the page draws in the place of a name tag in this frame (the kit's `speech`).
 * @property {boolean} [avatarSpeechSelf] The visitor's own body is one of them.
 */

/** @type {AvatarFacts} */
export const NO_AVATARS = {
    avatarSelf: "none",
    avatarSelfInFrame: false,
    avatarOthers: 0,
    avatarOthersDrawn: 0,
    avatarOthersVrm: 0,
    avatarArrival: "none",
    avatarFacingCamera: false,
    avatarHandsEmpty: false,
    avatarTalking: 0,
    avatarEmote: "",
    avatarSelfChanges: 0,
    avatarMotion: "none",
};

/**
 * The `avatars` block of game.json, with its defaults filled in. Other
 * people appear as their Oncyber avatar, and the visitor arrives in the
 * arrival pose, unless the game says why not:
 *
 *   "avatars": { "others": "other", "why": "<a sentence>" }
 *   "avatars": { "arrival": "none", "arrivalWhy": "<a sentence>" }
 *
 * A game that lets the visitor change avatar says so, and the check then
 * hands it another avatar and holds it to wearing it:
 *
 *   "avatars": { "change": true }
 *
 * An Oncyber avatar moves with the lobby's own clips, which the page hands
 * over, unless the game says why it moves another way:
 *
 *   "avatars": { "motion": "own", "motionWhy": "<a sentence>" }
 *
 * What someone writes in the chat stands over their avatar, as in the lobby:
 * a game that draws other people as avatars says where the speakers' name
 * tags are (docs/games/voice-chat.md), unless it says why no line stands
 * there:
 *
 *   "avatars": { "speech": "none", "speechWhy": "<a sentence>" }
 *
 * @returns {{ others: "avatar" | "other", why: string, arrival: "pose" | "none", arrivalWhy: string, change: boolean, motion: "lobby" | "own", motionWhy: string, speech: "lines" | "none", speechWhy: string, problems: string[] }}
 */
export function readAvatarRule(manifest) {
    const block = manifest?.avatars ?? {};
    const problems = [];
    const sentence = (value) =>
        typeof value === "string" && value.trim().length >= 20
            ? value.trim()
            : "";
    const rule = {
        others: "avatar",
        why: "",
        arrival: "pose",
        arrivalWhy: "",
        change: false,
        motion: "lobby",
        motionWhy: "",
        speech: "lines",
        speechWhy: "",
        problems,
    };
    if (typeof block !== "object" || Array.isArray(block)) {
        problems.push('game.json "avatars" must be an object');
        return rule;
    }
    if (
        block.others !== undefined &&
        !["avatar", "other"].includes(block.others)
    )
        problems.push('game.json "avatars.others" must be "avatar" or "other"');
    if (
        block.arrival !== undefined &&
        !["pose", "none"].includes(block.arrival)
    )
        problems.push('game.json "avatars.arrival" must be "pose" or "none"');
    if (block.change !== undefined && typeof block.change !== "boolean")
        problems.push('game.json "avatars.change" must be true or false');
    rule.change = block.change === true;
    if (block.motion !== undefined && !["lobby", "own"].includes(block.motion))
        problems.push('game.json "avatars.motion" must be "lobby" or "own"');
    if (block.motion === "own") {
        rule.motion = "own";
        rule.motionWhy = sentence(block.motionWhy);
        if (!rule.motionWhy)
            problems.push(
                'game.json "avatars.motionWhy" must say in a sentence why avatars do not move with the lobby\'s clips'
            );
    }
    if (block.speech !== undefined && !["lines", "none"].includes(block.speech))
        problems.push('game.json "avatars.speech" must be "lines" or "none"');
    if (block.speech === "none") {
        rule.speech = "none";
        rule.speechWhy = sentence(block.speechWhy);
        if (!rule.speechWhy)
            problems.push(
                'game.json "avatars.speechWhy" must say in a sentence why chat lines do not stand over the avatars'
            );
    }
    if (block.others === "other") {
        rule.others = "other";
        rule.why = sentence(block.why);
        if (!rule.why)
            problems.push(
                'game.json "avatars.why" must say in a sentence why other people are not drawn as their Oncyber avatar'
            );
    }
    if (block.arrival === "none") {
        rule.arrival = "none";
        rule.arrivalWhy = sentence(block.arrivalWhy);
        if (!rule.arrivalWhy)
            problems.push(
                'game.json "avatars.arrivalWhy" must say in a sentence why the visitor does not arrive in the arrival pose'
            );
    }
    return rule;
}

/**
 * Problems with the frame the lobby reveals: the visitor, crouched, facing the camera, hands empty.
 * @param {Partial<AvatarFacts> | null | undefined} facts
 * @returns {string[]}
 */
export function arrivalProblems(facts) {
    if (!facts || typeof facts !== "object")
        return ["the game reported no avatar facts"];
    const problems = [];
    if (facts.avatarSelf !== "vrm" && facts.avatarSelf !== "stand-in")
        problems.push("no avatar for the visitor");
    if (facts.avatarSelfInFrame !== true)
        problems.push("the visitor's avatar is not in the arrival frame");
    if (facts.avatarArrival !== "crouched")
        problems.push(
            `the avatar is ${facts.avatarArrival ?? "not staged"}, not crouched`
        );
    if (facts.avatarFacingCamera !== true)
        problems.push("the avatar does not face the camera");
    if (facts.avatarHandsEmpty !== true)
        problems.push("the avatar's hands are not empty");
    return problems;
}

/**
 * What to say of a game that draws a figure of its own for a visitor who has
 * no avatar. Advice, not a failure: builds from before this rule keep working.
 * @param {Partial<AvatarFacts> | null | undefined} facts
 * @returns {string[]}
 */
export function standInAdvice(facts) {
    return facts?.avatarSelf === "stand-in"
        ? [
              "a visitor with no avatar is drawn as a made-up figure; take the figure out and let the avatar kit dress them: loadSelf() puts Oncyber's guest avatar on whoever has none (docs/games/avatar-kit.md)",
          ]
        : [];
}

/**
 * Problems with how the other players in the room are drawn: `expected` of
 * them, `vouched` of whom have an avatar the page vouches for.
 * @param {Partial<AvatarFacts> | null | undefined} facts
 * @param {number} expected
 * @param {number} vouched
 * @param {number} [speakers] Peers the test page marks as speaking.
 * @returns {string[]}
 */
export function othersProblems(facts, expected, vouched, speakers = 0) {
    if (!facts || typeof facts !== "object")
        return ["the game reported no avatar facts"];
    const problems = [];
    if (!(Number(facts.avatarOthersDrawn) >= expected))
        problems.push(
            `${facts.avatarOthersDrawn ?? 0} of ${expected} other players drawn`
        );
    if (!(Number(facts.avatarOthersVrm) >= vouched))
        problems.push(
            `${
                facts.avatarOthersVrm ?? 0
            } of ${vouched} other players drawn as their Oncyber avatar`
        );
    // The check page sends a speaking peer. Older kits have no wave fact.
    if (
        facts.avatarVoiceWaves !== undefined &&
        speakers > 0 &&
        !(facts.avatarVoiceWaves >= speakers)
    )
        problems.push(
            "the speaking peer has no active wave inside the name tag"
        );
    return problems;
}

/** The places a page draws a chat line at: what `speech-at` may say. */
const drawable = (point) =>
    [point.x, point.y, point.scale].every(Number.isFinite) &&
    point.scale > 0 &&
    point.x >= -0.25 &&
    point.x <= 1.25 &&
    point.y >= -0.25 &&
    point.y <= 1.25;

/**
 * Problems with a game's answer to the page's `speech` (whose chat line is
 * on screen). `at` is the game's latest `speech-at` list, or null when none
 * came. `wanted` names who must have a place: the other player, who is
 * drawn, and the visitor when their own body is in the frame.
 * @param {unknown} at
 * @param {{ id: string, who: "other" | "self" }[]} wanted
 * @returns {string[]}
 */
export function speechProblems(at, wanted) {
    const how =
        "give the avatar kit `speech: connectSpeech()` from @oncyber/game-runtime/speech, or report the name tags yourself (docs/games/voice-chat.md#chat-lines-over-avatars)";
    if (!Array.isArray(at))
        return [
            `the page said whose chat line is on screen (\`speech\`) and the game never said where their name tags are (\`speech-at\`): ${how}`,
        ];
    const problems = [];
    for (const { id, who } of wanted) {
        const point = at.find((entry) => entry && entry.id === id);
        if (!point)
            problems.push(
                who === "self"
                    ? "no place for the visitor's own chat line, though their body is in the frame: tell the avatar kit the visitor's room id (`selfId: () => page.selfId`), or report their own name tag too"
                    : `no place for the other player's chat line, though they are drawn: ${how}`
            );
        else if (!drawable(point))
            problems.push(
                `the place given for ${
                    who === "self" ? "the visitor" : "the other player"
                } is not in the frame (x ${point.x}, y ${point.y}, scale ${
                    point.scale
                }): x and y are the tag's centre as fractions of the frame from the upper left, scale is CSS pixels per metre at the tag`
            );
    }
    return problems;
}

/**
 * After the page said `entered`: the visitor stands up.
 * @param {Partial<AvatarFacts> | null | undefined} facts
 * @returns {string[]}
 */
export function enteredProblems(facts) {
    return facts?.avatarArrival === "standing"
        ? []
        : [
              `the avatar is ${
                  facts?.avatarArrival ?? "not staged"
              } after entering, not standing`,
          ];
}

/**
 * The visitor's Oncyber avatar moves with the lobby's own clips, which the
 * page hands over. A visitor drawn as something else is not this rule's.
 * @param {Partial<AvatarFacts> | null | undefined} facts
 * @returns {string[]}
 */
export function motionProblems(facts) {
    if (!facts || typeof facts !== "object")
        return ["the game reported no avatar facts"];
    if (facts.avatarSelf !== "vrm" || facts.avatarMotion === "page") return [];
    return [
        `the visitor's avatar moves with ${
            facts.avatarMotion === "game"
                ? "the game's own clips"
                : "no clips the page handed over"
        }, not the lobby's; give the avatar kit the page's: \`services.motion\` = \`connectMotion({ offered }).clips\` (docs/games/avatar-kit.md)`,
    ];
}

/**
 * After the page said the visitor chose another avatar (`avatar`): the game
 * wears it in place. `before` is what the game reported before the message.
 * @param {Partial<AvatarFacts> | null | undefined} before
 * @param {Partial<AvatarFacts> | null | undefined} after
 * @returns {string[]}
 */
export function changeProblems(before, after) {
    if (!after || typeof after !== "object")
        return ["the game reported no avatar facts"];
    const problems = [];
    if (
        !(
            Number(after.avatarSelfChanges) >
            Number(before?.avatarSelfChanges ?? 0)
        )
    )
        problems.push(
            "the visitor's avatar did not change after the page's `avatar` message; wear it with kit.wear(avatar.url)"
        );
    if (after.avatarSelf !== "vrm")
        problems.push(
            `after changing avatar the visitor is ${
                after.avatarSelf ?? "nothing"
            }, not their avatar`
        );
    return problems;
}
