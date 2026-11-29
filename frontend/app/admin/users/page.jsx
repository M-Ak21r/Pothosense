import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import Link from "next/link";
import { ArrowLeft, MapPinned, ShieldCheck } from "lucide-react";
import { LogoutButton } from "@/components/logout-button";
import { UserManagement } from "@/components/user-management";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
export const metadata = { title: "User management" };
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
    return (_jsxs("main", { className: "min-h-screen bg-slate-50 text-slate-900", children: [_jsx("header", { className: "border-b border-slate-200 bg-white", children: _jsxs("div", { className: "mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8", children: [_jsxs(Link, { className: "flex items-center gap-3 font-semibold tracking-tight", href: "/dashboard", children: [_jsx("span", { className: "flex size-10 items-center justify-center rounded-xl bg-emerald-600 text-white", children: _jsx(MapPinned, { className: "size-5" }) }), "Pothosense"] }), _jsxs("div", { className: "flex items-center gap-4", children: [_jsxs("span", { className: "hidden items-center gap-2 text-sm text-slate-600 sm:flex", children: [_jsx(ShieldCheck, { className: "size-4 text-emerald-700" }), "Administrator"] }), _jsx(LogoutButton, {})] })] }) }), _jsxs("div", { className: "mx-auto max-w-7xl px-5 py-10 sm:px-8", children: [_jsxs(Link, { className: "inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950", href: "/dashboard", children: [_jsx(ArrowLeft, { className: "size-4" }), " Dashboard"] }), _jsxs("div", { className: "mb-8 mt-6", children: [_jsx("p", { className: "text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700", children: "Administration" }), _jsx("h1", { className: "mt-2 text-3xl font-semibold tracking-tight", children: "User management" }), _jsx("p", { className: "mt-2 text-slate-600", children: "Create accounts and manage staff access. Passwords are never displayed or retrievable." })] }), _jsx(UserManagement, { currentUserId: admin.id, initialUsers: users.map((user) => ({ ...user, createdAt: user.createdAt.toISOString() })) })] })] }));
}
