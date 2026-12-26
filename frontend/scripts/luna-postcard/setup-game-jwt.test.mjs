// Offline only. Run with node --test frontend/scripts/luna-postcard/setup-game-jwt.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
    createPrivateKey,
    createPublicKey,
    X509Certificate,
} from "node:crypto";
import { setupGameJwt } from "./setup-game-jwt.mjs";

const name = "PRIVY_GAME_JWT_PRIVATE_KEY";
const sessionKey = "PRIVY_GAME_SESSION_KEY";
const response = (envs) => ({ status: 0, stdout: JSON.stringify({ envs }) });

function checkCertificate(output, publicKey) {
    assert.match(output, /^-----BEGIN CERTIFICATE-----/);
    const cert = new X509Certificate(output);
    assert.ok(cert.verify(cert.publicKey));
    assert.equal(cert.ca, false);
    assert.equal(
        cert.publicKey.export({ type: "spki", format: "pem" }),
        publicKey
    );
    assert.doesNotMatch(output, /BEGIN PUBLIC KEY|PRIVATE KEY/);
}

test("help and unsupported options never invoke Vercel", () => {
    let calls = 0;
    const run = () => calls++;
    assert.match(setupGameJwt([], run), /--install/);
    assert.match(setupGameJwt(["--help"], run), /--install-session-key/);
    for (const extra of [
        ["--force"],
        ["--global-config"],
        ["--global-config", "--yes"],
        ["--project", "other"],
        ["--production", "--force"],
        ["--dev", "--production"],
        ["--dev", "--git-branch", "dev"],
        ["--production", "--production"],
        ["--production", "--git-branch", "dev-commerce"],
        ["--environment", "production"],
        ["--environment", "preview"],
        ["--install"],
        ["--install-session-key"],
        ["--global-config", "private dir", "--production"],
    ])
        for (const mode of ["--install", "--install-session-key"])
            assert.throws(() => setupGameJwt([mode, ...extra], run));
    assert.equal(calls, 0);
});

test("host session keys use separate random 32-byte secrets sent only on stdin", () => {
    const keys = new Set();
    for (const site of ["dev-commerce", "dev", "production"]) {
        const production = site === "production";
        const args = ["--install-session-key"];
        if (site === "dev") args.push("--dev");
        if (production) args.push("--production");
        args.push("--global-config", "private dir");
        let input,
            writes = 0;
        const output = setupGameJwt(args, (program, command, options) => {
            if (command[0] === "api")
                return response([
                    {
                        key: name,
                        target: ["preview"],
                        gitBranch: "dev-commerce",
                    },
                    ...(site !== "dev-commerce"
                        ? [
                              {
                                  key: sessionKey,
                                  target: ["preview"],
                                  gitBranch: "dev-commerce",
                              },
                          ]
                        : []),
                ]);
            writes++;
            assert.equal(program, "vercel");
            assert.deepEqual(command, [
                "env",
                "add",
                sessionKey,
                "--project",
                "oncyber",
                "--environment",
                ...(production
                    ? ["production"]
                    : ["preview", "--git-branch", site]),
                "--sensitive",
                "--yes",
                "--scope",
                "oncyber",
                "--non-interactive",
                "--global-config",
                "private dir",
            ]);
            assert.equal(options.shell, false);
            assert.deepEqual(options.stdio, ["pipe", "ignore", "ignore"]);
            input = options.input;
            assert.match(input.toString(), /^[0-9a-f]{64}$/);
            keys.add(input.toString());
            return { status: 0, stdout: input.toString(), stderr: "hidden" };
        });
        assert.equal(writes, 1);
        assert.ok(input.every((byte) => byte === 0));
        assert.match(output, /Installed PRIVY_GAME_SESSION_KEY/);
        assert.match(
            output,
            production ? /Production/ : new RegExp(`Preview → ${site}\\.`)
        );
        assert.doesNotMatch(
            output,
            /[0-9a-f]{64}|PRIVATE KEY|PUBLIC KEY|hidden/
        );
    }
    assert.equal(keys.size, 3);
});

test("host session key installation also fails closed on shared keys, collisions and unknown scopes", () => {
    for (const production of [false, true]) {
        const args = ["--install-session-key"];
        if (production) args.push("--production");
        for (const entry of [
            { target: ["preview"] },
            { target: ["preview", "production"] },
            { target: "preview" },
            production
                ? { target: ["production"] }
                : { target: ["preview"], gitBranch: "dev-commerce" },
        ]) {
            let calls = 0;
            assert.throws(
                () =>
                    setupGameJwt(args, () => {
                        calls++;
                        return response([{ key: sessionKey, ...entry }]);
                    }),
                /Couldn’t verify|already exists/
            );
            assert.equal(calls, 1);
        }
    }
});

test("one branch-only write sends the matching PKCS8 key on stdin and prints only its public half", () => {
    const calls = [];
    let publicKey, input;
    const output = setupGameJwt(
        ["--install", "--global-config", "private dir"],
        (program, args, options) => {
            calls.push({ program, args, shell: options.shell });
            if (args[0] === "api")
                return response([
                    {
                        key: name,
                        target: ["preview"],
                        gitBranch: "different-branch",
                    },
                ]);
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
    checkCertificate(output, publicKey);
    assert.doesNotMatch(output, /PRIVATE KEY|hidden/);
});

test("production stages a new independent key and preserves the existing preview key", () => {
    const preview = {
        key: name,
        target: ["preview"],
        gitBranch: "dev-commerce",
    };
    const keys = [];
    for (let i = 0; i < 2; i++) {
        const calls = [];
        let publicKey, input;
        const output = setupGameJwt(
            ["--install", "--production", "--global-config", "private dir"],
            (program, args, options) => {
                calls.push(args);
                if (args[0] === "api")
                    return response([
                        preview,
                        { key: "OTHER", target: ["preview", "production"] },
                    ]);
                assert.equal(program, "vercel");
                assert.equal(options.shell, false);
                input = options.input;
                const key = createPrivateKey(input);
                assert.equal(key.asymmetricKeyDetails.namedCurve, "prime256v1");
                publicKey = createPublicKey(key).export({
                    type: "spki",
                    format: "pem",
                });
                return { status: 0, stdout: "hidden", stderr: "hidden" };
            }
        );
        assert.equal(calls.length, 2);
        assert.deepEqual(calls[1], [
            "env",
            "add",
            name,
            "--project",
            "oncyber",
            "--environment",
            "production",
            "--sensitive",
            "--yes",
            "--scope",
            "oncyber",
            "--non-interactive",
            "--global-config",
            "private dir",
        ]);
        assert.ok(input.every((byte) => byte === 0));
        checkCertificate(output, publicKey);
        assert.doesNotMatch(output, /PRIVATE KEY|hidden/);
        assert.match(output, /replace the preview certificate/);
        assert.match(output, /stable sub/);
        assert.match(
            output,
            /PRIVY_GAME_SIGNING_ORIGIN to https:\/\/www\.oncyber\.com/
        );
        keys.push(publicKey);
    }
    assert.notEqual(keys[0], keys[1]);
});

test("unknown project state or an existing target or shared key prevents installation", () => {
    for (const listing of [
        { status: 1, stderr: "hidden" },
        { status: 0, stdout: "hidden" },
        { status: 0, stdout: "{}" },
        { status: 0, stdout: '{"envs":[],"pagination":{"next":42}}' },
        { status: 0, stdout: '{"envs":[],"pagination":"more"}' },
        response([{ value: "hidden" }]),
        response([{ key: name, target: ["preview"], gitBranch: [] }]),
        response([
            { key: name, target: ["production"], gitBranch: "dev-commerce" },
        ]),
        response([{ key: name, target: ["unknown"] }]),
        response([{ key: name, target: [] }]),
        response([{ key: name, target: "preview" }]),
        response([{ key: name, target: ["preview"], gitBranch: null }]),
        response([{ key: name, target: ["preview"] }]),
        response([{ key: name, target: ["production"] }]),
        response([{ key: name, target: ["preview", "production"] }]),
        response([{ key: name }]),
    ]) {
        for (const args of [["--install"], ["--install", "--production"]]) {
            let calls = 0;
            assert.throws(
                () =>
                    setupGameJwt(args, () => {
                        calls++;
                        return listing;
                    }),
                /Couldn’t verify|already exists/
            );
            assert.equal(calls, 1);
        }
    }
});

test("the default installer refuses an existing dev-commerce key", () => {
    let calls = 0;
    assert.throws(
        () =>
            setupGameJwt(["--install"], () => {
                calls++;
                return response([
                    {
                        key: name,
                        target: ["preview"],
                        gitBranch: "dev-commerce",
                    },
                ]);
            }),
        /already exists/
    );
    assert.equal(calls, 1);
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
