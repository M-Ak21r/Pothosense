"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Shield, UserRound, UserRoundCheck, UserRoundX } from "lucide-react";
export function UserManagement({ currentUserId, initialUsers, }) {
    const router = useRouter();
    const [users, setUsers] = useState(initialUsers);
    const [formError, setFormError] = useState("");
    const [formSuccess, setFormSuccess] = useState("");
    const [pending, setPending] = useState(false);
    const [rowError, setRowError] = useState("");
    async function createUser(event) {
        event.preventDefault();
        setFormError("");
        setFormSuccess("");
        setPending(true);
        const form = event.currentTarget;
        const data = new FormData(form);
        try {
            const response = await fetch("/api/admin/users", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name: data.get("name"),
                    email: data.get("email"),
                    password: data.get("password"),
                    role: data.get("role"),
                }),
            });
            const result = (await response.json());
            if (!response.ok || !result.user) {
                setFormError(result.error ?? "Unable to create the account.");
                return;
            }
            setUsers((current) => [result.user, ...current]);
            setFormSuccess(`Account created for ${result.user.email}.`);
            form.reset();
            router.refresh();
        }
        catch {
            setFormError("Unable to reach the account service. Try again.");
        }
        finally {
            setPending(false);
        }
    }
    async function updateUser(id, changes) {
        setRowError("");
        try {
            const response = await fetch(`/api/admin/users/${encodeURIComponent(id)}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(changes),
            });
            const result = (await response.json());
            if (!response.ok || !result.user) {
                setRowError(result.error ?? "Unable to update account.");
                return;
            }
            setUsers((current) => current.map((user) => user.id === id ? result.user : user));
            router.refresh();
        }
        catch {
            setRowError("Unable to reach the account service. Try again.");
        }
    }
    return (_jsxs("div", { className: "space-y-8", children: [_jsxs("section", { className: "rounded-2xl border border-slate-200 bg-white p-6 shadow-sm", children: [_jsxs("div", { className: "mb-5 flex items-center gap-3", children: [_jsx("span", { className: "flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700", children: _jsx(Plus, { className: "size-5" }) }), _jsxs("div", { children: [_jsx("h2", { className: "font-semibold", children: "Create a user account" }), _jsx("p", { className: "text-sm text-slate-500", children: "Accounts are provisioned by administrators only." })] })] }), _jsxs("form", { className: "grid gap-4 md:grid-cols-2 xl:grid-cols-5", onSubmit: createUser, children: [_jsxs("label", { className: "space-y-1.5 text-sm font-medium md:col-span-1", children: ["Name", _jsx("input", { className: "h-11 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100", maxLength: 100, name: "name", required: true })] }), _jsxs("label", { className: "space-y-1.5 text-sm font-medium md:col-span-1", children: ["Email", _jsx("input", { className: "h-11 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100", autoComplete: "off", maxLength: 254, name: "email", required: true, type: "email" })] }), _jsxs("label", { className: "space-y-1.5 text-sm font-medium md:col-span-1", children: ["Temporary password", _jsx("input", { className: "h-11 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100", autoComplete: "new-password", minLength: 12, name: "password", required: true, type: "password" })] }), _jsxs("label", { className: "space-y-1.5 text-sm font-medium md:col-span-1", children: ["Role", _jsxs("select", { className: "h-11 w-full rounded-lg border border-slate-300 bg-white px-3 outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100", defaultValue: "INSPECTOR", name: "role", children: [_jsx("option", { value: "INSPECTOR", children: "Inspector" }), _jsx("option", { value: "ADMIN", children: "Administrator" })] })] }), _jsx("div", { className: "flex items-end", children: _jsx("button", { className: "h-11 w-full rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:opacity-60", disabled: pending, type: "submit", children: pending ? "Creating..." : "Create account" }) })] }), _jsx("p", { className: "mt-3 text-xs text-slate-500", children: "Passwords must be at least 12 characters and no more than 72 UTF-8 bytes." }), formError && _jsx("p", { "aria-live": "polite", className: "mt-4 text-sm text-rose-700", children: formError }), formSuccess && _jsx("p", { "aria-live": "polite", className: "mt-4 text-sm text-emerald-800", children: formSuccess })] }), _jsxs("section", { className: "overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm", children: [_jsxs("div", { className: "flex items-center justify-between border-b border-slate-200 px-6 py-5", children: [_jsxs("div", { children: [_jsx("h2", { className: "font-semibold", children: "Application users" }), _jsxs("p", { className: "mt-1 text-sm text-slate-500", children: [users.length, " account", users.length === 1 ? "" : "s"] })] }), _jsx("span", { className: "flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600", children: _jsx(UserRound, { className: "size-5" }) })] }), rowError && _jsx("p", { "aria-live": "polite", className: "border-b border-rose-100 bg-rose-50 px-6 py-3 text-sm text-rose-800", children: rowError }), _jsx("div", { className: "overflow-x-auto", children: _jsxs("table", { className: "w-full min-w-[780px] text-left text-sm", children: [_jsx("thead", { className: "bg-slate-50 text-xs uppercase tracking-wide text-slate-500", children: _jsxs("tr", { children: [_jsx("th", { className: "px-6 py-3 font-semibold", children: "User" }), _jsx("th", { className: "px-6 py-3 font-semibold", children: "Role" }), _jsx("th", { className: "px-6 py-3 font-semibold", children: "Created" }), _jsx("th", { className: "px-6 py-3 font-semibold", children: "Status" }), _jsx("th", { className: "px-6 py-3 text-right font-semibold", children: "Account access" })] }) }), _jsxs("tbody", { className: "divide-y divide-slate-100", children: [users.map((user) => (_jsxs("tr", { className: "hover:bg-slate-50/70", children: [_jsxs("td", { className: "px-6 py-4", children: [_jsx("p", { className: "font-medium text-slate-900", children: user.name }), _jsx("p", { className: "mt-1 text-slate-500", children: user.email })] }), _jsxs("td", { className: "px-6 py-4", children: [_jsxs("label", { className: "sr-only", htmlFor: `role-${user.id}`, children: ["Role for ", user.name] }), _jsxs("select", { className: "rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm outline-none focus:border-emerald-600", disabled: user.id === currentUserId, id: `role-${user.id}`, onChange: (event) => void updateUser(user.id, { role: event.target.value }), value: user.role, children: [_jsx("option", { value: "INSPECTOR", children: "Inspector" }), _jsx("option", { value: "ADMIN", children: "Administrator" })] })] }), _jsx("td", { className: "whitespace-nowrap px-6 py-4 text-slate-600", children: new Date(user.createdAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) }), _jsx("td", { className: "px-6 py-4", children: _jsxs("span", { className: `inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${user.isActive ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`, children: [_jsx("span", { className: `size-1.5 rounded-full ${user.isActive ? "bg-emerald-500" : "bg-slate-400"}` }), user.isActive ? "Active" : "Inactive"] }) }), _jsx("td", { className: "px-6 py-4 text-right", children: _jsxs("button", { className: "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-white disabled:cursor-not-allowed disabled:opacity-50", disabled: user.id === currentUserId, onClick: () => void updateUser(user.id, { isActive: !user.isActive }), type: "button", children: [user.isActive ? _jsx(UserRoundX, { className: "size-4" }) : _jsx(UserRoundCheck, { className: "size-4" }), user.isActive ? "Deactivate" : "Reactivate"] }) })] }, user.id))), users.length === 0 && (_jsx("tr", { children: _jsxs("td", { className: "px-6 py-10 text-center text-slate-500", colSpan: 5, children: [_jsx(Shield, { className: "mx-auto mb-2 size-5" }), "No users found."] }) }))] })] }) })] })] }));
}
