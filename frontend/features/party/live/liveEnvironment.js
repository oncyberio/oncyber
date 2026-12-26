const Node = require("jest-environment-node");

/** Node with the network of a browser, which this Jest leaves out. */
module.exports = class extends Node {
    async setup() {
        await super.setup();
        for (const name of [
            "fetch",
            "Headers",
            "Request",
            "Response",
            "WebSocket",
            "AbortController",
            "AbortSignal",
            "crypto",
            "performance",
            "TextEncoder",
            "TextDecoder",
            "ArrayBuffer",
            "Uint8Array",
        ])
            this.global[name] = globalThis[name];
    }
};
