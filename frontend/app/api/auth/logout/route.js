import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { revokeSession, SESSION_COOKIE_NAME } from "@/lib/auth";
import { isSameOriginRequest } from "@/lib/request-security";
export async function POST(request) {
    if (!isSameOriginRequest(request)) {
        return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
    }
    const cookieStore = await cookies();
    await revokeSession(cookieStore.get(SESSION_COOKIE_NAME)?.value);
    const response = NextResponse.json({ success: true });
    response.cookies.set(SESSION_COOKIE_NAME, "", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 0,
    });
    return response;
}
