import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, MapPinned, ShieldCheck } from "lucide-react";
import { LogoutButton } from "@/components/logout-button";
import { UserManagement } from "@/components/user-management";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "User management" };
export const instant = false;

export default async function UserManagementPage() {
  const admin = await requireRole("ADMIN");
  const users = await prisma.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: "desc" }, { email: "asc" }],
  });

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <Link className="flex items-center gap-3 font-semibold tracking-tight" href="/dashboard">
            <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <MapPinned className="size-5" />
            </span>
            Pothosense
          </Link>
          <div className="flex items-center gap-4">
            <span className="hidden items-center gap-2 text-sm text-slate-600 sm:flex">
              <ShieldCheck className="size-4 text-emerald-700" />
              Administrator
            </span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
        <Link className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950" href="/dashboard">
          <ArrowLeft className="size-4" /> Dashboard
        </Link>
        <div className="mb-8 mt-6">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Administration</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">User management</h1>
          <p className="mt-2 text-slate-600">
            Create accounts and manage staff access. Passwords are never displayed or retrievable.
          </p>
        </div>
        <UserManagement
          currentUserId={admin.id}
          initialUsers={users.map((user) => ({ ...user, createdAt: user.createdAt.toISOString() }))}
        />
      </div>
    </main>
  );
}
