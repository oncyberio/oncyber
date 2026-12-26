import { PartyVoiceSignaling } from "./PartyVoiceSignaling";
test("only the active party can negotiate voice, even as people arrive or leave", () => {
    let receive: (event: unknown) => void;
    const stop = jest.fn();
    const room = {
        sessionId: "1",
        send: jest.fn(),
        onMessage: (type: string, fn: typeof receive) => {
            expect(type).toBe("party-rtc");
            receive = fn;
            return stop;
        },
    };
    const wire = new PartyVoiceSignaling(room as any, "friends");
    const handler = {
        onPeerJoin: jest.fn(),
        onPeerLeave: jest.fn(),
        onSignal: jest.fn(),
    };
    wire.replace(["1", "2"]);
    expect(wire.initialPeers()).toEqual(["2"]);
    wire.start(handler);
    expect(room.send).toHaveBeenCalledWith("party-rtc", {
        groupId: "friends",
        to: "2",
        payload: { kind: "ready" },
    });
    const offer = { from: "2", groupId: "friends", payload: { kind: "offer" } };
    receive({ ...offer, from: "3" });
    receive({ ...offer, groupId: "other" });
    receive({ ...offer, payload: { kind: "garbage" } });
    expect(handler.onSignal).not.toHaveBeenCalled();
    receive(offer);
    expect(handler.onSignal).toHaveBeenCalledWith("2", offer.payload);
    wire.replace(["3"]);
    expect(handler.onPeerLeave).toHaveBeenCalledWith("2");
    expect(handler.onPeerJoin).toHaveBeenCalledWith("3");
    receive(offer);
    wire.send("2", { kind: "candidate" });
    expect(room.send).toHaveBeenCalledTimes(2);
    wire.dispose();
    wire.dispose();
    expect(stop).toHaveBeenCalledTimes(1);
    receive({ ...offer, from: "3" });
    expect(handler.onSignal).toHaveBeenCalledTimes(1);
});
