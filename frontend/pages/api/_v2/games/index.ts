import { api } from "@utils/rpc/server";
import { reportResult } from "./reportResult";
import { leaderboard } from "./leaderboard";
import { discover } from "./discover";

const GamesService = {
    // Same-origin only: the game page calls these, never a game's frame.
    cors: false,
    auth: false,

    reportResult,
    leaderboard,
    discover,
};

export default api(GamesService);
