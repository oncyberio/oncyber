import { edgeClock, WITHIN } from "./edgeClock";

const sockets: any[] = [];
class Socket {
    readyState = 0;
    sent: string[] = [];
    onmessage?: (event: any) => void;
    onclose?: () => void;
    constructor(public url: string) {
        sockets.push(this);
    }
    send(data: string) {
        this.sent.push(data);
    }
    close() {}
}
beforeEach(() => {
    sockets.length = 0;
    (globalThis as any).WebSocket = Socket;
});

it("answers through the edge once open, and leaves the rest to the room", () => {
    const clock = edgeClock("wss://clock.example/")!;
    const told = jest.fn();
    expect(clock.ask(1, told)).toBe(false);
    const [socket] = sockets;
    socket.readyState = 1;
    expect(clock.ask(2, told)).toBe(true);
    expect(socket.sent).toEqual(["2"]);
    socket.onmessage({ data: "2 1766690000000" });
    for (const data of ["x 5", "2", "", 7]) socket.onmessage({ data });
    expect(told.mock.calls).toEqual([
        [{ id: 2, at: 1766690000000.5, clock: "edge", within: WITHIN + 0.5 }],
    ]);
    // It went away: the room is asked, and the edge not tried again at once.
    socket.onclose();
    expect(clock.ask(3, told)).toBe(false);
    expect(sockets.length).toBe(1);
    clock.close();
    expect(clock.ask(4, told)).toBe(false);
});

it("takes only a secure address, or this computer's own", () => {
    expect(edgeClock(undefined)).toBeUndefined();
    expect(edgeClock("ws://clock.example/")).toBeUndefined();
    expect(edgeClock("ws://127.0.0.1:8787/")).toBeDefined();
});
