// A release always reads the plan from its own checked assets. Only the web
// editor's separate, static preview page asks its embedding site for a copy.
import { canWalk, radius, spawn, validatePlan } from "./plan.ts";
import { buildScene } from "./scene.ts";

export const SPAWN = spawn;

async function loadPlan(services, signal) {
    if (
        location.pathname !== "/world-builder/release/index.html" ||
        window.parent === window
    ) {
        const bytes = await services.asset("plan.json", signal);
        return JSON.parse(new TextDecoder().decode(bytes));
    }
    return new Promise((resolve, reject) => {
        const stop = () => {
            clearTimeout(timeout);
            window.removeEventListener("message", receive);
            signal.removeEventListener("abort", fail);
        };
        const fail = () => {
            stop();
            reject(new Error("The builder did not send a world."));
        };
        const receive = (event) => {
            if (
                event.source !== parent ||
                event.origin !== location.origin ||
                event.data?.type !== "oncyber:builder:plan"
            )
                return;
            stop();
            resolve(event.data.plan);
        };
        const timeout = setTimeout(fail, 15000);
        signal.addEventListener("abort", fail, { once: true });
        window.addEventListener("message", receive);
        parent.postMessage(
            { type: "oncyber:builder:plan-request" },
            location.origin
        );
    });
}

export async function preparePlace({ scene, services, signal, ui }) {
    const plan = validatePlan(await loadPlan(services, signal));
    const world = buildScene(scene, plan);
    ui.title(plan.title);
    const last = { ...spawn };
    const rides = plan.items.filter(
        ({ kind }) => kind === "wheel" || kind === "carousel"
    );
    let riding, startYaw;

    return {
        // Keep sliding along a blocked edge when one axis is still free.
        constrain(feet) {
            if (!canWalk(plan, feet.x, feet.z)) {
                if (canWalk(plan, feet.x, last.z)) feet.z = last.z;
                else if (canWalk(plan, last.x, feet.z)) feet.x = last.x;
                else Object.assign(feet, last);
            }
            last.x = feet.x;
            last.z = feet.z;
        },
        // Board only from reachable ground beside a ride. Use the same
        // seat transform as the editor. Walking resumes where it stopped.
        seat(feet, seconds, use, yaw) {
            const near =
                feet.floor &&
                rides.find(
                    (item) =>
                        Math.hypot(item.x - feet.x, item.z - feet.z) <=
                        radius[item.kind] + 2.5
                );
            if (use) {
                riding = riding ? null : near;
                startYaw = yaw;
            }
            ui.ride(
                riding
                    ? "Step off"
                    : near
                    ? near.kind === "wheel"
                        ? "Ride wheel"
                        : "Ride carousel"
                    : ""
            );
            if (!riding) return null;
            const seat = world.rideView(riding.id, seconds);
            // Wall time can put a carousel hundreds of millions of radians
            // into its turn. Keep the heading small for remote visitors.
            const angle = seat.yaw + yaw - startYaw;
            return {
                ...seat,
                yaw: Math.atan2(Math.sin(angle), Math.cos(angle)),
            };
        },
        update: world.update,
        dispose: world.dispose,
        inspect: () => ({
            worldReady: true,
            ride: riding?.id ?? "",
            items: plan.items.length,
            onPath: canWalk(plan, last.x, last.z),
        }),
    };
}
