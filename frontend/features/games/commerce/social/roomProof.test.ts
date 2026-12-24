/** @jest-environment node */
import { verifyRoomProof } from "./roomProof";

// Exercise the real arena writer across the deployment boundary.
const {
    sealRoomProof,
} = require("../../../../../multiplayer/src/identity/gameCommerce");
const now = 1_800_000_000_000;
const secret = "room-test".repeat(5);
const original = process.env.GAME_ROOM_PROOF_SECRET;
const visit = {
    game: "luna-luna-1987",
    room: "room1",
    session: "visit1",
    target: "visit2",
    account: "alice",
    recipient: "bob",
};
beforeEach(() => {
    process.env.GAME_ROOM_PROOF_SECRET = secret;
});
afterEach(() => {
    if (original === undefined) delete process.env.GAME_ROOM_PROOF_SECRET;
    else process.env.GAME_ROOM_PROOF_SECRET = original;
});

test("opaque proof binds both members, visits, room, exact game and current session lifetime", () => {
    const proof = sealRoomProof(
        secret,
        visit,
        { kind: "pair" },
        now,
        now + 10000
    );
    const check = (value: unknown, t = now) =>
        verifyRoomProof(value, "alice", visit.game, "pair", t);
    expect(check(proof)).toMatchObject({
        ...visit,
        kind: "pair",
        expiresAt: now + 10000,
    });
    expect(check(proof, now + 10000)).toBeNull();
    expect(check(proof, now - 5000)).toBeNull();
    expect(check("a".repeat(2049))).toBeNull();
    expect(check(proof + ".")).toBeNull();
    expect(
        check((proof.startsWith("A") ? "B" : "A") + proof.slice(1))
    ).toBeNull();
    expect(verifyRoomProof(proof, "bob", visit.game, "pair", now)).toBeNull();
    expect(verifyRoomProof(proof, "alice", "other", "pair", now)).toBeNull();
    expect(
        verifyRoomProof(proof, "alice", visit.game, "reward", now)
    ).toBeNull();
    for (const invalid of [
        { recipient: "alice" },
        { target: "visit1" },
        { recipient: "../bob" },
        { room: "" },
    ])
        expect(
            check(
                sealRoomProof(
                    secret,
                    { ...visit, ...invalid },
                    { kind: "pair" },
                    now,
                    now + 10000
                )
            )
        ).toBeNull();
    process.env.GAME_ROOM_PROOF_SECRET = "changed".repeat(6);
    expect(check(proof)).toBeNull();
    delete process.env.GAME_ROOM_PROOF_SECRET;
    expect(check(proof)).toBeNull();
});

test("only a qualifying, short-lived round for the current account can identify a reward", () => {
    const self = { ...visit, recipient: visit.account, target: visit.session };
    const grant = {
        kind: "reward",
        score: 4,
        activity: "targets-v1",
        id: "f".repeat(32),
    };
    const outcome = sealRoomProof(secret, self, grant, now, now + 1000000);
    const check = (value: string, t = now) =>
        verifyRoomProof(value, "alice", visit.game, "reward", t);
    expect(check(outcome)).toMatchObject({
        ...self,
        ...grant,
        expiresAt: now + 60000,
    });
    expect(check(outcome, now + 60000)).toBeNull();
    expect(
        verifyRoomProof(outcome, "alice", visit.game, "pair", now)
    ).toBeNull();
    for (const invalid of [{ score: 3 }, { score: 6 }, { activity: "other" }])
        expect(
            check(
                sealRoomProof(
                    secret,
                    self,
                    { ...grant, ...invalid },
                    now,
                    now + 10000
                )
            )
        ).toBeNull();
    expect(
        check(sealRoomProof(secret, visit, grant, now, now + 10000))
    ).toBeNull();
});

test.each(["dev", "dev-commerce"])(
    "room and API agree on visits in public and party %s park rooms",
    (branch) => {
        const {
            GameSocialHandler,
        } = require("../../../../../multiplayer/src/rooms/cyber/events/GameSocialHandler");
        const park = require("../../../../luna-park.files.json");
        const game =
            "luna-luna-1987--" + branch + "-" + park.release.slice(0, 16);
        const originalSessionKey = process.env.SECRET_JWT_KEY;
        const sessionKey = "test-session-key".repeat(3);
        process.env.SECRET_JWT_KEY = sessionKey;
        const account = "buyer",
            recipient = "friend";
        const ticket = (user: string) =>
            require("jsonwebtoken").sign({ user }, sessionKey, {
                expiresIn: "5m",
            });
        try {
            for (const suffix of ["-social-v1", "-party-dev-party-2-preview"]) {
                let receive;
                const room = {
                    roomId: "arena-room",
                    onMessage: (channel, handler) => {
                        expect(channel).toBe("game-social");
                        receive = handler;
                    },
                };
                const social = GameSocialHandler.for(
                    room,
                    "oncyber-" + game + suffix
                );
                const a = { sessionId: "visit-a", send: jest.fn() },
                    b = { sessionId: "visit-b", send: jest.fn() };
                social.join(a, { userId: account, proof: ticket(account) });
                social.join(b, { userId: recipient, proof: ticket(recipient) });
                receive(a, {
                    op: "pair",
                    target: b.sessionId,
                    request: "review",
                });
                const { proof } = a.send.mock.calls[0][1];
                expect(
                    verifyRoomProof(proof, account, game, "pair")
                ).toMatchObject({
                    game,
                    room: room.roomId,
                    session: a.sessionId,
                    target: b.sessionId,
                    account,
                    recipient,
                });
                expect(
                    verifyRoomProof(proof, account, "luna-luna-1987", "pair")
                ).toBeNull();
                expect(b.send).not.toHaveBeenCalled();
            }
        } finally {
            if (originalSessionKey === undefined)
                delete process.env.SECRET_JWT_KEY;
            else process.env.SECRET_JWT_KEY = originalSessionKey;
        }
    }
);
