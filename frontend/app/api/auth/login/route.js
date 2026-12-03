import { NextResponse } from "next/server";
import { createSession, SESSION_COOKIE_NAME, SESSION_MAX_AGE_SECONDS } from "@/lib/auth";
import { clearAccountLoginAttempts, consumeLoginAttempt, getClientIp, } from "@/lib/login-rate-limit";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";
import { verifyPassword } from "@/lib/password";
import { normalizeEmail } from "@/lib/user-validation";
export async function POST(request) {
    if (!isSameOriginRequest(request)) {
        return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
    }
    let body;
    try {
        body = await request.json();
    }
    catch {
        return NextResponse.json({ error: "Enter a valid email and password." }, { status: 400 });
    }
    if (!body || typeof body !== "object") {
        return NextResponse.json({ error: "Enter a valid email and password." }, { status: 400 });
    }
    const input = body;
    const email = normalizeEmail(input.email);
    const password = input.password;
    if (!email ||
        typeof password !== "string" ||
        password.length > 72 ||
        Buffer.byteLength(password, "utf8") > 72) {
        return NextResponse.json({ error: "Enter a valid email and password." }, { status: 400 });
    }
    const rateLimit = consumeLoginAttempt(email, getClientIp(request));
    if (!rateLimit.allowed) {
        return NextResponse.json({ error: "Too many sign-in attempts. Try again later." }, {
            status: 429,
            headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        });
    }
    const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true, passwordHash: true, isActive: true },
    });
    const validPassword = await verifyPassword(password, user?.isActive ? user.passwordHash : undefined);
    if (!user || !user.isActive || !validPassword) {
        return NextResponse.json({ error: "Email or password is incorrect." }, { status: 401 });
    }
    clearAccountLoginAttempts(email);
    const session = await createSession(user.id);
    const response = NextResponse.json({ success: true });
    response.cookies.set(SESSION_COOKIE_NAME, session.token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        expires: session.expiresAt,
        maxAge: SESSION_MAX_AGE_SECONDS,
    });
    return response;
}
