/** @jest-environment jsdom */
import { watchGameStartup } from "./watchGameStartup";

beforeEach(() => {
    jest.useFakeTimers();
});
afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
});
function visit(direct = true) {
    const frame = document.createElement("iframe");
    frame.src = "/api/games/releases/ace/current/index.html";
    const reload = jest.spyOn(frame, "src", "set");
    const stalled = jest.fn();
    const watcher = watchGameStartup(frame, direct, stalled);
    const load = () => frame.dispatchEvent(new Event("load"));
    return { watcher, load, reload, stalled };
}
test("only retry once after the iframe loads without its script", () => {
    const { load, reload, stalled } = visit();
    jest.advanceTimersByTime(12000);
    expect(reload).not.toHaveBeenCalled();
    load();
    jest.advanceTimersByTime(5000);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(reload.mock.calls[0][0]).toMatch(/\/ace\/current\/index.html$/);
    load();
    jest.advanceTimersByTime(121000);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(stalled).toHaveBeenCalledTimes(1);
});
test("activity before or after load prevents a restart, advancing progress renews the timer", () => {
    for (const alreadyHeard of [true, false]) {
        const { watcher, load, reload, stalled } = visit();
        if (alreadyHeard) watcher.activity();
        load();
        watcher.activity();
        jest.advanceTimersByTime(20000);
        watcher.activity(0.7);
        jest.advanceTimersByTime(20000);
        expect(stalled).not.toHaveBeenCalled();
        watcher.activity(0.7);
        jest.advanceTimersByTime(5000);
        expect(stalled).toHaveBeenCalledTimes(1);
        expect(reload).not.toHaveBeenCalled();
    }
});
test("hidden tabs cannot time out, a ready frame stays mounted", () => {
    const hidden = jest.spyOn(document, "hidden", "get").mockReturnValue(false);
    const { watcher, load, reload, stalled } = visit();
    load();
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    jest.advanceTimersByTime(180000);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    watcher.stop();
    load();
    jest.advanceTimersByTime(180000);
    expect(stalled).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
});
test("an active lobby trip keeps its original deadline and never reloads", () => {
    const { load, reload, stalled } = visit(false);
    load();
    jest.advanceTimersByTime(120000);
    expect(reload).not.toHaveBeenCalled();
    expect(stalled).toHaveBeenCalledTimes(1);
});
