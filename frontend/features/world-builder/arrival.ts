import { type Plan, validatePlan } from "./plan";

/**
 * Exercise the same bundled SDK release in a sandbox before an upload.
 * Give it a visitor with no credentials, services or connected room. The
 * private plan travels in memory, never as a URL or a public draft.
 */
export async function checkArrival(raw: Plan): Promise<void> {
    const plan = validatePlan(raw);
    return new Promise((resolve, reject) => {
        const frame = document.createElement("iframe");
        frame.sandbox.add("allow-scripts");
        frame.title = "Testing world arrival";
        frame.tabIndex = -1;
        frame.setAttribute("aria-hidden", "true");
        frame.style.cssText =
            "position:fixed;inset:0;width:640px;height:360px;opacity:0;pointer-events:none";
        frame.referrerPolicy = "no-referrer";
        frame.src = "/world-builder/release/index.html";
        const finish = (error?: string) => {
            clearTimeout(timeout);
            window.removeEventListener("message", receive);
            frame.remove();
            if (error) reject(new Error(error));
            else resolve();
        };
        const timeout = setTimeout(
            () => finish("The world did not finish loading. Try again."),
            30000
        );
        let sent = false;
        let entered = false;
        const receive = (event: MessageEvent) => {
            if (event.origin !== "null" || event.source !== frame.contentWindow)
                return;
            // Opaque origins require "*". Only this private frame receives it.
            const reply = (type: string, fields = {}) =>
                frame.contentWindow?.postMessage({ type, ...fields }, "*");
            switch (event.data?.type) {
                case "oncyber:game:hello":
                    reply("oncyber:game:identity", { name: "Visitor" });
                    break;
                case "oncyber:builder:plan-request":
                    if (sent) return;
                    sent = true;
                    reply("oncyber:builder:plan", { plan });
                    break;
                case "oncyber:game:ready":
                    if (!sent || entered) return;
                    entered = true;
                    reply("oncyber:game:enter", {
                        arrival: { from: "lobby", view: null },
                    });
                    break;
                case "oncyber:game:arrival-ready":
                    if (entered) finish();
                    break;
                case "oncyber:game:error":
                    finish("The world failed its arrival check.");
            }
        };
        window.addEventListener("message", receive);
        document.body.append(frame);
    });
}
