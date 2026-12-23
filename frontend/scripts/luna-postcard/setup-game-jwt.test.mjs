// Offline only. Run with node --test frontend/scripts/luna-postcard/setup-game-jwt.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createPrivateKey, createPublicKey } from "node:crypto";
import { setupGameJwt } from "./setup-game-jwt.mjs";

const name = "PRIVY_GAME_JWT_PRIVATE_KEY";
const response = (envs) => ({ status: 0, stdout: JSON.stringify({ envs }) });

test("help and unsupported options never invoke Vercel", () => {
    let calls = 0;
    const run = () => calls++;
    assert.match(setupGameJwt([], run), /--install/);
    assert.match(setupGameJwt(["--help"], run), /--install/);
    for (const extra of [
        ["--force"],
        ["--global-config"],
        ["--global-config", "--yes"],
        ["--project", "other"],
    ])
        assert.throws(() => setupGameJwt(["--install", ...extra], run));
    assert.equal(calls, 0);
});

test("one branch-only write sends the matching PKCS8 key on stdin and prints only its public half", () => {
    const calls = [];
    let publicKey, input;
    const output = setupGameJwt(
        ["--install", "--global-config", "private dir"],
        (program, args, options) => {
            calls.push({ program, args, shell: options.shell });
            if (args[0] === "api")
                return response([{ key: name, gitBranch: "different-branch" }]);
            input = options.input;
            const key = createPrivateKey(input);
            assert.equal(key.asymmetricKeyType, "ec");
            assert.equal(key.asymmetricKeyDetails.namedCurve, "prime256v1");
            assert.match(input.toString(), /^-----BEGIN PRIVATE KEY-----/);
            publicKey = createPublicKey(key).export({
                type: "spki",
                format: "pem",
            });
            return {
                status: 0,
                stdout: "hidden stdout",
                stderr: "hidden stderr",
            };
        }
    );
    const flags = [
        "--scope",
        "oncyber",
        "--non-interactive",
        "--global-config",
        "private dir",
    ];
    assert.deepEqual(calls, [
        {
            program: "vercel",
            args: [
                "api",
                "/v10/projects/oncyber/env",
                "--query",
                "decrypt=false",
                "--raw",
                ...flags,
            ],
            shell: false,
        },
        {
            program: "vercel",
            args: [
                "env",
                "add",
                name,
                "--project",
                "oncyber",
                "--environment",
                "preview",
                "--git-branch",
                "dev-commerce",
                "--sensitive",
                "--yes",
                ...flags,
            ],
            shell: false,
        },
    ]);
    assert.ok(input.every((byte) => byte === 0));
    assert.ok(output.startsWith(publicKey));
    assert.doesNotMatch(output, /PRIVATE KEY|hidden/);
});

test("unknown project state or an existing branch or shared key prevents installation", () => {
    for (const listing of [
        { status: 1, stderr: "hidden" },
        { status: 0, stdout: "hidden" },
        { status: 0, stdout: "{}" },
        { status: 0, stdout: '{"envs":[],"pagination":{"next":42}}' },
        response([{ value: "hidden" }]),
        response([{ key: name, gitBranch: [] }]),
        response([{ key: name, gitBranch: "dev-commerce" }]),
        response([{ key: name, gitBranch: null }]),
        response([{ key: name }]),
    ]) {
        let calls = 0;
        assert.throws(
            () =>
                setupGameJwt(["--install"], () => {
                    calls++;
                    return listing;
                }),
            /Couldn’t verify|already exists/
        );
        assert.equal(calls, 1);
    }
});

test("an ambiguous write never echoes subprocess errors or retries", () => {
    let calls = 0;
    let input;
    assert.throws(
        () =>
            setupGameJwt(["--install"], (_, args, options) => {
                calls++;
                if (args[0] === "api") return response([]);
                input = options.input;
                throw Error("hidden");
            }),
        {
            message:
                "Couldn’t confirm installation. Check Vercel Preview → dev-commerce before retrying.",
        }
    );
    assert.ok(input.every((byte) => byte === 0));
    assert.equal(calls, 2);
});
