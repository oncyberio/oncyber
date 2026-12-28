// A clock at Cloudflare's edge, near every player. A question is a whole
// number; the answer is that number and the time. Nothing is kept, logged or
// passed on. NOT DEPLOYED: see docs/games/direct.md. Date.now() moves on with
// each message that arrives, so it is the time of arrival.
const MOST = 400; // questions on one connection, over an hour's worth

export default {
    fetch(request, env) {
        if (request.headers.get("Upgrade") !== "websocket") return new Response(null, { status: 426 });
        const allowed = (env.ORIGINS ?? "").split(" ");
        if (!allowed.includes(request.headers.get("Origin") ?? "")) return new Response(null, { status: 403 });
        const [client, server] = Object.values(new WebSocketPair());
        let left = MOST;
        server.accept();
        server.addEventListener("message", ({ data }) => {
            const at = Date.now();
            if (typeof data !== "string" || !/^[1-9]\d{0,14}$/.test(data) || !left--) return server.close(1008);
            server.send(data + " " + at);
        });
        return new Response(null, { status: 101, webSocket: client });
    },
};
