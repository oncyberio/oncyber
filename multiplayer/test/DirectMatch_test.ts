import assert from "assert";
import { execFile } from "child_process";
import { existsSync } from "fs";
import { join } from "path";

// `npm test` runs here. (__dirname is missing when Node loads this file as a
// module, as it may.)
const root = process.cwd();

describe("matches from player to player, end to end", () => {
    // In a process of its own: it stands in for the browser's WebRTC and
    // runs the page's and the games runtime's code.
    it("goes by links, by a relay between strangers and by the room, in order each time", function (done) {
        // The multiplayer-only container omits the page's sources.
        if (!existsSync(join(root, "../frontend/features/games/room/gameMatch.ts"))) return this.skip();
        this.timeout(60_000);
        execFile(process.execPath, ["scripts/direct-check.cjs"], { cwd: root, timeout: 55_000 }, (error, stdout, stderr) => {
            try {
                assert.ok(!error, stdout + stderr);
                assert.ok(/^6 trials$/m.test(stdout), stdout);
                done();
            } catch (failure) {
                done(failure);
            }
        });
    });
});
