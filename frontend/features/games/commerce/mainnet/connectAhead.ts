// The two hosts that every purchase talks to: the wallet and the network it
// pays on. Finding a host for the first time can take seconds on a slow
// connection, so it starts here instead of after the visitor has pressed.
const hosts = ["https://auth.privy.io", "https://rpc.tempo.xyz"];

export function connectAhead() {
    for (const href of hosts) {
        // An unused connection closes after a few seconds. Only a new
        // element asks the browser to open another.
        document.head
            .querySelector(`link[rel="preconnect"][href="${href}"]`)
            ?.remove();
        const link = document.createElement("link");
        link.rel = "preconnect";
        link.href = href;
        link.crossOrigin = "anonymous";
        document.head.append(link);
    }
}
