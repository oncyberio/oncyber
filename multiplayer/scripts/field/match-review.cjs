// Compare the two #results JSON objects for a private trial. Retain
// incomplete observations as failures instead of silently filtering them.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

function review(host, guest) {
    assert.equal(host.role, "referee");
    assert.equal(guest.role, "guest");
    assert.ok(["baseline", "improved", "rolling"].includes(host.mode));
    assert.equal(guest.mode, host.mode);
    assert.equal(guest.seed, host.seed);
    const failures = [];
    const check = (ok, reason) => {
        if (!ok) failures.push(reason);
    };
    check(host.replayMatches === true, "serial replay");
    check(JSON.stringify(host.score) === JSON.stringify(guest.score), "score");
    for (const who of ["p0", "p1"]) {
        for (const key of ["shoot", "pass", "tackle", "through", "jump", "lob", "slide", "swap"]) {
            check(host.executed[who][key] === 3, who + " " + key);
        }
    }
    check(host.missed === 0 && host.duplicates === 0, "guest input totals");
    check(guest.dispatchMs.n === 24 && guest.ackMs.n === 24, "guest acknowledgements");
    check(guest.transport.compact > 0 === (host.mode !== "baseline"), "sender mode");
    const lost = {};
    for (const [p, q] of [
        [host, guest],
        [guest, host],
    ]) {
        const t = p.transport;
        check(p.taps === 24, p.role + " samples");
        check(Number.isFinite(p.motionTicks) && p.motionTicks <= 1, p.role + " onset");
        check(t.invalid === 0 && t.sdk.dropped === 0 && t.sdk.limited === 0, p.role + " rejects");
        lost[p.role] = t.sent - q.transport.received;
        check(t.sent > 0 && lost[p.role] === 0 && t.bytes === q.transport.receivedBytes, p.role + " delivery");
    }
    return {
        mode: host.mode,
        seed: host.seed,
        failures,
        lost,
        missed: host.missed,
        duplicates: host.duplicates,
        nonPlayTicks: host.nonPlayTicks,
        replayMatches: host.replayMatches,
        dispatchMs: guest.dispatchMs,
        ackMs: guest.ackMs,
        movementTicks: guest.motionTicks,
        guestBytes: guest.transport.bytes,
        refereeBytes: host.transport.bytes,
        replayTicks: host.replayTicks,
        refereeUpdateMs: host.updateMs,
        guestUpdateMs: guest.updateMs,
        route: host.route,
        endRoute: host.endRoute,
    };
}
module.exports = { review };
if (require.main === module) {
    const lines = readFileSync(process.argv[2], "utf8").trim().split("\n");
    for (const line of lines) {
        const { host, guest } = JSON.parse(line);
        const result = review(host, guest);
        console.log(JSON.stringify(result));
        if (result.failures.length) process.exitCode = 1;
    }
}
