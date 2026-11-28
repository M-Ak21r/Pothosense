import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, ImagePlus, MapPinned, ShieldCheck } from "lucide-react";
import { LogoutButton } from "@/components/logout-button";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Dashboard" };
export const instant = false;

export default async function DashboardPage() {
  const user = await requireUser();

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
            <span className="hidden text-right sm:block">
              <span className="block text-sm font-medium">{user.name}</span>
              <span className="block text-xs text-slate-500">{user.role.toLowerCase()}</span>
            </span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8">
        <div className="mb-10">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Operations workspace</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Good day, {user.name}</h1>
          <p className="mt-2 text-slate-600">
            You are signed in as {user.role.toLowerCase()}. Your account is active and ready to use.
          </p>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          <Link
            className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-emerald-300 hover:shadow-md"
            href="/upload"
          >
            <div className="mb-5 flex size-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <ImagePlus className="size-5" />
            </div>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Upload photos</h2>
              <ArrowUpRight className="size-5 text-slate-400 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-emerald-700" />
            </div>
            <p className="mt-2 max-w-md text-sm leading-6 text-slate-600">
              Add road photographs with private storage and automatic GPS extraction from image metadata.
            </p>
          </Link>
          {user.role === "ADMIN" && (
            <Link
              className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-emerald-300 hover:shadow-md"
              href="/admin/users"
            >
              <div className="mb-5 flex size-11 items-center justify-center rounded-xl bg-slate-900 text-emerald-300">
                <ShieldCheck className="size-5" />
              </div>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">User management</h2>
                <ArrowUpRight className="size-5 text-slate-400 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-emerald-700" />
              </div>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Create staff accounts, manage roles, and control account access.
              </p>
            </Link>
          )}
        </div>
        <div className="mt-8 rounded-2xl border border-sky-200 bg-sky-50 px-5 py-4 text-sm leading-6 text-sky-950">
          Photos are stored privately and begin in the pending state. AI analysis and manual map placement are not available yet.
        </div>
      </div>
    </main>
  );
}
