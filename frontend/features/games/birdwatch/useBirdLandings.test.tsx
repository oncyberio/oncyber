/** @jest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import {
    LUNA_BIRDS_RELEASE,
    LUNA_BIRDS_ROOM,
    LUNA_BIRDS_SAVES,
} from "../lunaBirdsRelease";
import type { GameFrame } from "../publish/gameRelease";
import type { GameRoom } from "../room/gameRoom";
import { useBirdLandings } from "./useBirdLandings";

jest.mock("../commerce/mainnet/origins.json", () => ({
    preview: "http://localhost",
    dev: "https://dev.test",
}));

const game: GameFrame = {
    source: "branch",
    src: "/api/luna-park/dpl_abcdefghij/" + LUNA_BIRDS_RELEASE + "/index.html",
    release: LUNA_BIRDS_RELEASE,
    branchRoom: LUNA_BIRDS_ROOM,
    savedNamespace: LUNA_BIRDS_SAVES,
    hostFeatures: ["commerce", "moments"],
};

it("sends only cells to the active park, on change and on a heartbeat, until navigation", () => {
    jest.useFakeTimers();
    const iframe = document.createElement("iframe");
    iframe.src = game.src;
    document.body.appendChild(iframe);
    const post = jest
        .spyOn(iframe.contentWindow, "postMessage")
        .mockImplementation(() => {});
    const root = createRoot(document.createElement("div"));
    const frame = { current: iframe };
    const landingCells = jest.fn().mockReturnValue([[3, 6]]);
    const room = { landingCells } as unknown as GameRoom;
    function Bridge({ selected }: { selected: GameFrame }) {
        useBirdLandings(true, selected, room, frame);
        return null;
    }
    const old = (globalThis as any).IS_REACT_ACT_ENVIRONMENT;
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    try {
        act(() => root.render(<Bridge selected={{ ...game, preview: 1 }} />));
        jest.advanceTimersByTime(3000);
        expect(landingCells).not.toHaveBeenCalled();
        act(() => root.render(<Bridge selected={game} />));
        expect(post).toHaveBeenCalledWith(
            { type: "oncyber:game:bird-landings", cells: [[3, 6]] },
            "*"
        );
        jest.advanceTimersByTime(2700);
        expect(post).toHaveBeenCalledTimes(1);
        jest.advanceTimersByTime(300);
        expect(post).toHaveBeenCalledTimes(2);
        landingCells.mockReturnValue([]);
        jest.advanceTimersByTime(300);
        expect(post).toHaveBeenLastCalledWith(
            { type: "oncyber:game:bird-landings", cells: [] },
            "*"
        );
        iframe.dispatchEvent(new Event("load"));
        jest.advanceTimersByTime(6000);
        expect(post).toHaveBeenCalledTimes(3);
    } finally {
        act(() => root.unmount());
        (globalThis as any).IS_REACT_ACT_ENVIRONMENT = old;
        post.mockRestore();
        iframe.remove();
        jest.useRealTimers();
    }
});
