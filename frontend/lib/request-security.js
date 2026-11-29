export function isSameOriginRequest(request) {
    const origin = request.headers.get("origin");
    if (!origin)
        return false;
    try {
        const requestUrl = new URL(request.url);
        const forwardedHost = request.headers
            .get("x-forwarded-host")
            ?.split(",", 1)[0]
            .trim();
        const host = forwardedHost || request.headers.get("host");
        const forwardedProtocol = request.headers
            .get("x-forwarded-proto")
            ?.split(",", 1)[0]
            .trim();
        const protocol = forwardedProtocol || requestUrl.protocol.slice(0, -1);
        const expectedOrigin = host
            ? new URL(`${protocol}://${host}`).origin
            : requestUrl.origin;
        return new URL(origin).origin === expectedOrigin;
    }
    catch {
        return false;
    }
}
