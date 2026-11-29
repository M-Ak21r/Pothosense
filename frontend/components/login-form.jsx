"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function LoginForm() {
    const router = useRouter();
    const [error, setError] = useState("");
    const [pending, setPending] = useState(false);
    async function submit(event) {
        event.preventDefault();
        setError("");
        setPending(true);
        const formData = new FormData(event.currentTarget);
        try {
            const response = await fetch("/api/auth/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    email: formData.get("email"),
                    password: formData.get("password"),
                }),
            });
            const result = (await response.json());
            if (!response.ok) {
                setError(result.error ?? "Unable to sign in. Try again.");
                return;
            }
            router.replace("/dashboard");
            router.refresh();
        }
        catch {
            setError("Unable to reach the sign-in service. Try again.");
        }
        finally {
            setPending(false);
        }
    }
    return (_jsxs("form", { className: "space-y-5", onSubmit: submit, children: [_jsxs("label", { className: "block space-y-2 text-sm font-medium text-slate-200", children: ["Email address", _jsx("input", { autoComplete: "email", className: "h-12 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-4 text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-400/10", name: "email", placeholder: "name@municipality.gov", required: true, type: "email" })] }), _jsxs("label", { className: "block space-y-2 text-sm font-medium text-slate-200", children: ["Password", _jsx("input", { autoComplete: "current-password", className: "h-12 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-4 text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-emerald-400 focus:ring-4 focus:ring-emerald-400/10", name: "password", required: true, type: "password" })] }), error && (_jsx("p", { "aria-live": "polite", className: "rounded-lg border border-rose-400/20 bg-rose-400/10 px-3 py-2 text-sm text-rose-200", children: error })), _jsx("button", { className: "h-12 w-full rounded-xl bg-emerald-400 px-4 font-semibold text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-60", disabled: pending, type: "submit", children: pending ? "Signing in..." : "Sign in" })] }));
}
