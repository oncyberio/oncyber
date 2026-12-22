// Loopback layout fixture only. The checkout uses plain numbers in memory.
// Never import the Tempo adapter, an injected provider or account services.
import { createRoot } from "react-dom/client";
import { CheckoutPanel } from "../../../../frontend/features/games/commerce/CheckoutPanel";
import { checkout } from "../../../../frontend/features/games/commerce/checkout";
import { showMoment } from "../../../../frontend/features/games/commerce/moments/panel";
import manifest from "../../../../frontend/features/games/commerce/lemonade.json";

const gate = "/game-builds/luna-luna-1987/gate.webp";
const root = createRoot(document.getElementById("panel")!);
const note = document.getElementById("demo-status")!;
const page = location.pathname;

async function sampleMoment() {
    const image = new Image();
    image.src = gate;
    await image.decode();
    const frame = await createImageBitmap(image, 238, 0, 1125, 900, {
        resizeWidth: 1000,
        resizeHeight: 800,
    });
    try {
        const close = showMoment(
            frame,
            { score: 870, cans: 23 },
            () => close(),
            gate
        );
    } finally {
        frame.close();
    }
}

async function sampleCheckout() {
    let balance = 100;
    let remaining = page === "/allowance" ? 8 : 0;
    const funds = async () => ({ balance, remaining });
    const shop = manifest.commerce;
    const visit = checkout(
        shop,
        (view) => {
            root.render(
                view.open ? (
                    <CheckoutPanel
                        title={manifest.name + " · Simulation"}
                        shop={shop}
                        cover="/game-media/lemonade.webp"
                        visit={visit}
                        view={view}
                    />
                ) : null
            );
        },
        async (_, external) => ({
            address: "0x" + "12".repeat(20),
            spender: "0x" + "34".repeat(20),
            external,
            read: funds,
            fund: async () => {
                balance += 100;
                return funds();
            },
            allow: async (cents) => {
                remaining = cents;
                return funds();
            },
            buyOnce: async () => {
                balance -= 2;
            },
            charge: async () => {
                balance -= 2;
                remaining -= 2;
            },
            dispose: () => {},
        }),
        () => true
    );
    if (page === "/allowance") {
        visit.manage();
        await visit.connect(false);
    } else {
        visit.request(
            {
                product: "lemonade",
                request: crypto.randomUUID(),
                reply(result) {
                    if (result === "paid")
                        note.textContent =
                            "Simulated purchase complete. No funds moved.";
                },
            },
            2
        );
        if (page !== "/wallet") await visit.connect(false);
    }
    window.addEventListener("pagehide", () => visit.dispose(), { once: true });
}

if (page === "/collect") void sampleMoment();
else void sampleCheckout();
