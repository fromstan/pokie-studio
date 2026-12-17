#!/usr/bin/env node
import http from "node:http";

// Tailscale Serve terminates TLS before forwarding to Studio. Studio intentionally rejects an Origin
// that is not its own local http:// listener, so an HTTPS preview URL is read-only. This small proxy
// sits between Serve and Studio, rewrites Host/Origin to Studio's loopback authority, and thereby
// lets the same tailnet-only preview run checks, saves and previews.
//
// It must stay bound to loopback and only be exposed through a private tailnet Serve handler. Anyone
// who can reach the proxy can drive Studio's local project/file API.
const listenHost = process.env.STUDIO_PROXY_HOST ?? "127.0.0.1";
const listenPort = Number(process.env.STUDIO_PROXY_PORT ?? "18083");
const targetHost = process.env.STUDIO_PROXY_TARGET_HOST ?? "127.0.0.1";
const targetPort = Number(process.env.STUDIO_PROXY_TARGET_PORT ?? "18082");
const targetAuthority = `${targetHost}:${targetPort}`;
const targetOrigin = `http://${targetAuthority}`;
const hopByHop = new Set([
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
]);

function outgoingHeaders(request) {
    const headers = {...request.headers};
    for (const name of hopByHop) delete headers[name];
    headers.host = targetAuthority;
    if (headers.origin !== undefined) headers.origin = targetOrigin;
    return headers;
}

const server = http.createServer((request, response) => {
    const upstream = http.request({
        host: targetHost,
        port: targetPort,
        method: request.method,
        path: request.url,
        headers: outgoingHeaders(request),
    }, (upstreamResponse) => {
        const headers = {...upstreamResponse.headers};
        for (const name of hopByHop) delete headers[name];
        response.writeHead(upstreamResponse.statusCode ?? 502, headers);
        upstreamResponse.pipe(response);
    });
    upstream.on("error", (error) => {
        if (response.headersSent) {
            response.destroy();
            return;
        }
        response.writeHead(502, {"content-type": "text/plain; charset=utf-8"});
        response.end(`Studio proxy could not reach ${targetAuthority}: ${error.message}`);
    });
    request.pipe(upstream);
});

server.listen(listenPort, listenHost, () => {
    console.log(`Studio origin proxy listening on http://${listenHost}:${listenPort} -> ${targetOrigin}`);
});

function shutdown() {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5_000).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
