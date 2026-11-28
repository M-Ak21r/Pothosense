"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus, Shield, UserRound, UserRoundCheck, UserRoundX } from "lucide-react";
import type { UserRole } from "@prisma/client";

type ManagedUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
};

type ApiResult = { error?: string; user?: ManagedUser };

export function UserManagement({
  currentUserId,
  initialUsers,
}: {
  currentUserId: string;
  initialUsers: ManagedUser[];
}) {
  const router = useRouter();
  const [users, setUsers] = useState(initialUsers);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");
  const [pending, setPending] = useState(false);
  const [rowError, setRowError] = useState("");

  async function createUser(event: FormEvent<HTMLFormElement>) {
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
      const result = (await response.json()) as ApiResult;
      if (!response.ok || !result.user) {
        setFormError(result.error ?? "Unable to create the account.");
        return;
      }
      setUsers((current) => [result.user!, ...current]);
      setFormSuccess(`Account created for ${result.user.email}.`);
      form.reset();
      router.refresh();
    } catch {
      setFormError("Unable to reach the account service. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function updateUser(id: string, changes: { role?: UserRole; isActive?: boolean }) {
    setRowError("");
    try {
      const response = await fetch(`/api/admin/users/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes),
      });
      const result = (await response.json()) as ApiResult;
      if (!response.ok || !result.user) {
        setRowError(result.error ?? "Unable to update account.");
        return;
      }
      setUsers((current) => current.map((user) => user.id === id ? result.user! : user));
      router.refresh();
    } catch {
      setRowError("Unable to reach the account service. Try again.");
    }
  }

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <Plus className="size-5" />
          </span>
          <div>
            <h2 className="font-semibold">Create a user account</h2>
            <p className="text-sm text-slate-500">Accounts are provisioned by administrators only.</p>
          </div>
        </div>
        <form className="grid gap-4 md:grid-cols-2 xl:grid-cols-5" onSubmit={createUser}>
          <label className="space-y-1.5 text-sm font-medium md:col-span-1">
            Name
            <input className="h-11 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" maxLength={100} name="name" required />
          </label>
          <label className="space-y-1.5 text-sm font-medium md:col-span-1">
            Email
            <input className="h-11 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" autoComplete="off" maxLength={254} name="email" required type="email" />
          </label>
          <label className="space-y-1.5 text-sm font-medium md:col-span-1">
            Temporary password
            <input className="h-11 w-full rounded-lg border border-slate-300 px-3 outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" autoComplete="new-password" minLength={12} name="password" required type="password" />
          </label>
          <label className="space-y-1.5 text-sm font-medium md:col-span-1">
            Role
            <select className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" defaultValue="INSPECTOR" name="role">
              <option value="INSPECTOR">Inspector</option>
              <option value="ADMIN">Administrator</option>
            </select>
          </label>
          <div className="flex items-end">
            <button className="h-11 w-full rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:opacity-60" disabled={pending} type="submit">
              {pending ? "Creating..." : "Create account"}
            </button>
          </div>
        </form>
        <p className="mt-3 text-xs text-slate-500">Passwords must be at least 12 characters and no more than 72 UTF-8 bytes.</p>
        {formError && <p aria-live="polite" className="mt-4 text-sm text-rose-700">{formError}</p>}
        {formSuccess && <p aria-live="polite" className="mt-4 text-sm text-emerald-800">{formSuccess}</p>}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">
          <div>
            <h2 className="font-semibold">Application users</h2>
            <p className="mt-1 text-sm text-slate-500">{users.length} account{users.length === 1 ? "" : "s"}</p>
          </div>
          <span className="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            <UserRound className="size-5" />
          </span>
        </div>
        {rowError && <p aria-live="polite" className="border-b border-rose-100 bg-rose-50 px-6 py-3 text-sm text-rose-800">{rowError}</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-6 py-3 font-semibold">User</th>
                <th className="px-6 py-3 font-semibold">Role</th>
                <th className="px-6 py-3 font-semibold">Created</th>
                <th className="px-6 py-3 font-semibold">Status</th>
                <th className="px-6 py-3 text-right font-semibold">Account access</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((user) => (
                <tr className="hover:bg-slate-50/70" key={user.id}>
                  <td className="px-6 py-4">
                    <p className="font-medium text-slate-900">{user.name}</p>
                    <p className="mt-1 text-slate-500">{user.email}</p>
                  </td>
                  <td className="px-6 py-4">
                    <label className="sr-only" htmlFor={`role-${user.id}`}>Role for {user.name}</label>
                    <select
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm outline-none focus:border-emerald-600"
                      disabled={user.id === currentUserId}
                      id={`role-${user.id}`}
                      onChange={(event) => void updateUser(user.id, { role: event.target.value as UserRole })}
                      value={user.role}
                    >
                      <option value="INSPECTOR">Inspector</option>
                      <option value="ADMIN">Administrator</option>
                    </select>
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                    {new Date(user.createdAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}
                  </td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${user.isActive ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
                      <span className={`size-1.5 rounded-full ${user.isActive ? "bg-emerald-500" : "bg-slate-400"}`} />
                      {user.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <button
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={user.id === currentUserId}
                      onClick={() => void updateUser(user.id, { isActive: !user.isActive })}
                      type="button"
                    >
                      {user.isActive ? <UserRoundX className="size-4" /> : <UserRoundCheck className="size-4" />}
                      {user.isActive ? "Deactivate" : "Reactivate"}
                    </button>
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr><td className="px-6 py-10 text-center text-slate-500" colSpan={5}><Shield className="mx-auto mb-2 size-5" />No users found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
