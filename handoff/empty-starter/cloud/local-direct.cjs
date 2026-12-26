// Container-only. The Firebase command sends every request to HTTPS_PROXY and
// never reads NO_PROXY, so the calls it makes to its own emulators on
// 127.0.0.1 are refused. Give it undici's agent that does read NO_PROXY:
// everything else still goes through the proxy.
const Module = require("module");
const load = Module._load;
Module._load = function (request, parent, isMain) {
    const loaded = load.call(this, request, parent, isMain);
    if (request !== "undici" || !loaded.EnvHttpProxyAgent) return loaded;
    if (!/firebase-tools/.test(parent?.filename ?? "")) return loaded;
    class ProxyAgent extends loaded.EnvHttpProxyAgent {
        constructor() {
            super();
        }
    }
    return Object.create(loaded, { ProxyAgent: { value: ProxyAgent } });
};
