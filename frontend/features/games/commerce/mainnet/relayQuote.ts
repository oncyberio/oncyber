import { routeBody, type RouteRequest } from "./relayRoutes";
import { validateRelayQuote } from "./relayOrder";
import { ORIGIN } from "./terms";
import origins from "./origins.json";
import { withScreenDeadline } from "./screen";

const authenticated = process.env.NEXT_PUBLIC_GAME_RELAY_V3 === "1";

// The hosted inbound bridge is separate. An outbound payment never opens
// an iframe, executes quote steps or forwards Oncyber cookies to Relay.
export async function getRelayQuote(intent: RouteRequest, signal: AbortSignal) {
    if (
        window !== window.top ||
        location.origin !== ORIGIN ||
        ORIGIN !== origins.preview
    )
        throw Error("route");
    const { owner, recipient, destination, output } = intent;
    const expected = Object.freeze({ owner, recipient, destination, output });
    const body = routeBody(expected);
    const response = await withScreenDeadline(
        12000,
        async (abort) => {
            const res = await fetch(
                authenticated
                    ? "/api/commerce/relay"
                    : "https://api.relay.link/quote/v2",
                {
                    method: "POST",
                    credentials: authenticated ? "same-origin" : "omit",
                    mode: authenticated ? "same-origin" : "cors",
                    cache: "no-store",
                    redirect: "error",
                    referrerPolicy: authenticated
                        ? "strict-origin"
                        : "no-referrer",
                    headers: authenticated
                        ? {
                              "Content-Type": "application/json",
                              "X-OC-Relay": "1",
                          }
                        : { "Content-Type": "application/json" },
                    body: JSON.stringify(
                        authenticated
                            ? {
                                  owner: expected.owner,
                                  recipient: expected.recipient,
                                  destination: expected.destination,
                                  output: expected.output.toString(),
                              }
                            : body
                    ),
                    signal: abort,
                }
            );
            if (res.status === 429) throw Error("relay-busy");
            if (!res.ok) throw Error("route");
            return res.json();
        },
        signal
    );
    if (signal.aborted) throw Error("stopped");
    const quote = await validateRelayQuote(response, expected);
    if (signal.aborted) throw Error("stopped");
    return quote;
}
