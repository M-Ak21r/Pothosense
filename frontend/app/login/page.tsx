import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LockKeyhole, MapPinned } from "lucide-react";
import { LoginForm } from "@/components/login-form";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in" };
export const instant = false;

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/dashboard");

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 py-12 text-slate-100">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-white/10 bg-slate-900 shadow-2xl shadow-black/30 md:grid-cols-[1.05fr_0.95fr]">
        <section className="relative hidden min-h-[580px] flex-col justify-between overflow-hidden bg-gradient-to-br from-emerald-500 via-teal-700 to-slate-900 p-10 md:flex">
          <div className="absolute inset-0 opacity-20 [background-image:linear-gradient(135deg,transparent_45%,rgba(255,255,255,.35)_46%,transparent_47%),linear-gradient(45deg,transparent_45%,rgba(255,255,255,.2)_46%,transparent_47%)] [background-size:64px_64px]" />
          <div className="relative flex items-center gap-3 text-sm font-semibold tracking-wide">
            <span className="flex size-10 items-center justify-center rounded-xl bg-white/15">
              <MapPinned className="size-5" />
            </span>
            CITY OPERATIONS
          </div>
          <div className="relative max-w-sm">
            <p className="mb-3 text-xs font-semibold tracking-[0.2em] text-emerald-100">POTHOSENSE PLATFORM</p>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight">A clearer view of every road.</h1>
            <p className="mt-4 leading-7 text-emerald-50/80">
              Secure access for municipal administrators and field inspectors.
            </p>
          </div>
          <p className="relative text-xs text-emerald-50/65">Municipal road-monitoring workspace</p>
        </section>
        <section className="flex min-h-[580px] flex-col justify-center px-7 py-12 sm:px-12">
          <div className="mb-8 flex size-12 items-center justify-center rounded-2xl bg-emerald-400/10 text-emerald-300 md:hidden">
            <MapPinned className="size-6" />
          </div>
          <div className="mb-8">
            <div className="mb-4 flex size-11 items-center justify-center rounded-xl bg-emerald-400/10 text-emerald-300">
              <LockKeyhole className="size-5" />
            </div>
            <p className="text-sm font-medium text-emerald-300">Welcome back</p>
            <h2 className="mt-1 text-3xl font-semibold tracking-tight">Sign in to Pothosense</h2>
            <p className="mt-2 text-sm leading-6 text-slate-400">
              Use the account provided by your municipal administrator.
            </p>
          </div>
          <LoginForm />
          <p className="mt-8 border-t border-white/10 pt-5 text-xs leading-5 text-slate-500">
            Access is restricted to authorized staff. Contact your administrator if you need an account.
          </p>
        </section>
      </div>
    </main>
  );
}
