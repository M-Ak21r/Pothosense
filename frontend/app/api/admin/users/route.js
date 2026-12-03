import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { hashPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";
import { isUserRole, isValidPassword, normalizeEmail, normalizeName, } from "@/lib/user-validation";
const publicUserFields = {
    id: true,
    name: true,
    email: true,
    role: true,
    isActive: true,
    createdAt: true,
};
export async function GET() {
    const authorization = await requireApiUser("ADMIN");
    if (authorization.response)
        return authorization.response;
    const users = await prisma.user.findMany({
        select: publicUserFields,
        orderBy: [{ createdAt: "desc" }, { email: "asc" }],
    });
    return NextResponse.json({ users });
}
export async function POST(request) {
    const authorization = await requireApiUser("ADMIN");
    if (authorization.response)
        return authorization.response;
    if (!isSameOriginRequest(request)) {
        return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
    }
    let body;
    try {
        body = await request.json();
    }
    catch {
        return NextResponse.json({ error: "Invalid user details." }, { status: 400 });
    }
    if (!body || typeof body !== "object") {
        return NextResponse.json({ error: "Invalid user details." }, { status: 400 });
    }
    const input = body;
    const name = normalizeName(input.name);
    const email = normalizeEmail(input.email);
    const role = input.role;
    if (!name || !email || !isValidPassword(input.password) || !isUserRole(role)) {
        return NextResponse.json({ error: "Provide a name, valid email, 12–72 byte password, and role." }, { status: 400 });
    }
    try {
        const user = await prisma.user.create({
            data: {
                name,
                email,
                role,
                passwordHash: await hashPassword(input.password),
            },
            select: publicUserFields,
        });
        return NextResponse.json({ user }, { status: 201 });
    }
    catch (error) {
        if (typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === "P2002") {
            return NextResponse.json({ error: "A user with this email already exists." }, { status: 409 });
        }
        throw error;
    }
}
