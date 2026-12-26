// A clock that can be held: rAF, timers, performance.now, Date.now and CSS/WAAPI
// motion then move only when __step(ms) is called.
(() => {
    const real = {
        now: performance.now.bind(performance),
        date: Date.now.bind(Date),
        raf: window.requestAnimationFrame.bind(window),
        st: window.setTimeout.bind(window),
        ct: window.clearTimeout.bind(window),
    };
    const epoch = real.date() - real.now();
    let held = false,
        t = 0,
        offset = 0,
        id = 1,
        pumping = false;
    const now = () => (held ? t : real.now() + offset);
    performance.now = now;
    Date.now = () => Math.round(epoch + now());
    // frames
    let frames = new Map();
    const runFrames = () => {
        const list = frames;
        frames = new Map();
        const at = now();
        for (const [key, cb] of list) {
            if (list.has(key))
                try {
                    cb(at);
                } catch (e) {
                    console.error(e);
                }
        }
    };
    const pump = () => {
        pumping = false;
        if (held) return;
        runFrames();
        if (frames.size) ask();
    };
    const ask = () => {
        if (!pumping && !held) {
            pumping = true;
            real.raf(pump);
        }
    };
    window.requestAnimationFrame = (cb) => {
        frames.set(++id, cb);
        ask();
        return id;
    };
    window.cancelAnimationFrame = (key) => {
        frames.delete(key);
    };
    // timers
    const timers = new Map();
    const fire = (key) => {
        const timer = timers.get(key);
        if (!timer || held) return;
        run(key, timer);
    };
    const run = (key, timer) => {
        if (timer.every == null) timers.delete(key);
        else {
            timer.due = Math.max(timer.due + timer.every, now());
            if (!held) real.st(() => fire(key), timer.every);
        }
        try {
            typeof timer.cb === "function"
                ? timer.cb(...timer.args)
                : (0, eval)(timer.cb);
        } catch (e) {
            console.error(e);
        }
    };
    const add = (cb, ms, args, every) => {
        const key = ++id;
        ms = Math.max(0, +ms || 0);
        timers.set(key, {
            cb,
            args,
            due: now() + ms,
            every: every ? Math.max(1, ms) : null,
        });
        if (!held) real.st(() => fire(key), ms);
        return key;
    };
    window.setTimeout = (cb, ms, ...args) => add(cb, ms, args, false);
    window.setInterval = (cb, ms, ...args) => add(cb, ms, args, true);
    window.clearTimeout = window.clearInterval = (key) => {
        timers.delete(key);
    };
    // CSS and WAAPI motion
    const seen = new WeakMap();
    const advance = (dt) => {
        for (const a of document.getAnimations()) {
            if (!seen.has(a)) {
                // New since the last step: it starts here.
                const at =
                    a.playState === "running" || a.pending ? 0 : a.currentTime;
                seen.set(a, 1);
                if (a.playState === "finished") continue;
                a.pause();
                a.currentTime = at ?? 0;
                continue;
            }
            if (a.playState !== "paused") continue;
            const end = a.effect?.getComputedTiming().endTime ?? 0;
            const next =
                (Number(a.currentTime) || 0) + dt * (a.playbackRate || 1);
            if (next >= end) a.finish();
            else a.currentTime = next;
        }
    };
    window.__hold = () => {
        t = now();
        held = true;
        for (const a of document.getAnimations()) {
            seen.set(a, 1);
            if (a.playState === "running") a.pause();
        }
        return t;
    };
    const settle = () => new Promise((done) => real.raf(() => real.raf(done)));
    window.__settle = settle;
    window.__step = (dt) =>
        new Promise((done) =>
            real.raf(async () => {
                t += dt;
                // timers that are due, oldest first
                for (let guard = 0; guard < 200; guard++) {
                    const due = [...timers]
                        .filter(([, x]) => x.due <= t)
                        .sort((a, b) => a[1].due - b[1].due)[0];
                    if (!due) break;
                    run(due[0], due[1]);
                }
                advance(dt);
                runFrames();
                // React work queued by the callbacks, and what it starts, belongs to this frame.
                await new Promise((ok) => {
                    const c = new MessageChannel();
                    c.port1.onmessage = ok;
                    c.port2.postMessage(0);
                });
                await settle();
                advance(0);
                done(t);
            })
        );
    window.__clock = () => ({
        t,
        held,
        frames: frames.size,
        timers: timers.size,
    });
})();
