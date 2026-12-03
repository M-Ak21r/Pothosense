import { getCurrentUser } from "@/lib/auth";
export async function requireApiUser(requiredRole) {
    const user = await getCurrentUser();
    if (!user) {
        return {
            response: Response.json({ error: "Authentication required." }, { status: 401 }),
        };
    }
    if (requiredRole === "ADMIN" &&
        user.role !== "ADMIN") {
        return {
            response: Response.json({ error: "Administrator access required." }, { status: 403 }),
        };
    }
    return { user };
}
