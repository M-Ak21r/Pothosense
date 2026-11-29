"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
export function LogoutButton() {
    const router = useRouter();
    const [error, setError] = useState("");
    async function logout() {
        setError("");
        try {
            const response = await fetch("/api/auth/logout", { method: "POST" });
            if (!response.ok) {
                setError("Could not sign out. Please try again.");
                return;
            }
            router.replace("/login");
            router.refresh();
        }
        catch {
            setError("Could not reach the sign-out service.");
        }
    }
    return (<div className="text-right">
      <button className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50" onClick={logout} type="button">
        <LogOut className="size-4"/>
        Sign out
      </button>
      {error && <span aria-live="polite" className="mt-1 block text-xs text-rose-700">{error}</span>}
    </div>);
}
