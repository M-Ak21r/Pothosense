import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { requireApiUser } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";
import { isUserRole } from "@/lib/user-validation";
const publicUserFields = {
    id: true,
    name: true,
    email: true,
    role: true,
    isActive: true,
    createdAt: true,
};
class LastActiveAdminError extends Error {
}
export async function PATCH(request, context) {
    const authorization = await requireApiUser("ADMIN");
    if (authorization.response)
        return authorization.response;
    if (!isSameOriginRequest(request)) {
        return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
    }
    const { id } = await context.params;
    let body;
    try {
        body = await request.json();
    }
    catch {
        return NextResponse.json({ error: "Invalid account update." }, { status: 400 });
    }
    if (!body || typeof body !== "object") {
        return NextResponse.json({ error: "Invalid account update." }, { status: 400 });
    }
    const input = body;
    const hasRole = Object.hasOwn(input, "role");
    const hasActive = Object.hasOwn(input, "isActive");
    let requestedRole;
    let requestedActive;
    if (hasRole) {
        if (!isUserRole(input.role)) {
            return NextResponse.json({ error: "Invalid account update." }, { status: 400 });
        }
        requestedRole = input.role;
    }
    if (hasActive) {
        if (typeof input.isActive !== "boolean") {
            return NextResponse.json({ error: "Invalid account update." }, { status: 400 });
        }
        requestedActive = input.isActive;
    }
    if (!hasRole && !hasActive) {
        return NextResponse.json({ error: "Invalid account update." }, { status: 400 });
    }
    try {
        const updatedUser = await prisma.$transaction(async (transaction) => {
            const existing = await transaction.user.findUnique({
                where: { id },
                select: { id: true, role: true, isActive: true },
            });
            if (!existing)
                return null;
            const role = requestedRole ?? existing.role;
            const isActive = requestedActive ?? existing.isActive;
            if (existing.id === authorization.user.id &&
                ((role !== existing.role) || (existing.isActive && isActive === false))) {
                throw new Error("You cannot change your own administrator access.");
            }
            const removingActiveAdmin = existing.role === "ADMIN" &&
                existing.isActive &&
                (role !== "ADMIN" || isActive === false);
            if (removingActiveAdmin) {
                const activeAdminCount = await transaction.user.count({
                    where: { role: "ADMIN", isActive: true },
                });
                if (activeAdminCount <= 1)
                    throw new LastActiveAdminError();
            }
            const user = await transaction.user.update({
                where: { id },
                data: { role, isActive },
                select: publicUserFields,
            });
            if (role !== existing.role || isActive !== existing.isActive) {
                await transaction.session.deleteMany({ where: { userId: id } });
            }
            return user;
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
        if (!updatedUser)
            return NextResponse.json({ error: "User not found." }, { status: 404 });
        return NextResponse.json({ user: updatedUser });
    }
    catch (error) {
        if (error instanceof LastActiveAdminError) {
            return NextResponse.json({ error: "The last active administrator cannot be demoted or deactivated." }, { status: 409 });
        }
        if (error instanceof Error && error.message === "You cannot change your own administrator access.") {
            return NextResponse.json({ error: error.message }, { status: 400 });
        }
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
            return NextResponse.json({ error: "Another account change conflicted; please retry." }, { status: 409 });
        }
        throw error;
    }
}
