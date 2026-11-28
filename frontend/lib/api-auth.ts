import type { UserRole } from "@prisma/client";
import { getCurrentUser, type AuthenticatedUser } from "@/lib/auth";

type AuthorizationResult =
  | { user: AuthenticatedUser; response?: never }
  | { user?: never; response: Response };

export async function requireApiUser(
  requiredRole?: UserRole,
): Promise<AuthorizationResult> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      response: Response.json({ error: "Authentication required." }, { status: 401 }),
    };
  }
  if (
    requiredRole === "ADMIN" &&
    user.role !== "ADMIN"
  ) {
    return {
      response: Response.json({ error: "Administrator access required." }, { status: 403 }),
    };
  }
  return { user };
}
