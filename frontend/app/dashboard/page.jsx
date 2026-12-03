import Link from "next/link";
import {
  ArrowUpRight,
  ClipboardList,
  ClipboardCheck,
  ImagePlus,
  Map,
  MapPinned,
  ShieldCheck,
} from "lucide-react";
import { LogoutButton } from "@/components/logout-button";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Dashboard" };
export const instant = false;

export default async function DashboardPage() {
  const user = await requireUser();
  const cards = [
    {
      href: "/photos",
      title: "Road photo detection",
      description: "Upload road photos, view detections, and retry failed processing.",
      icon: ImagePlus,
      iconClass: "bg-emerald-50 text-emerald-700",
    },
    {
      href: "/reports",
      title: "Pothole reports",
      description: user.role === "ADMIN"
        ? "Review AI detections, verified severity, and report history."
        : "Browse reports from your uploaded photographs.",
      icon: ClipboardList,
      iconClass: "bg-sky-50 text-sky-800",
    },
    {
      href: "/maintenance/tickets",
      title: "Maintenance tickets",
      description: user.role === "ADMIN"
        ? "Create and manage maintenance work from approved reports."
        : "View maintenance tickets for your reports.",
      icon: ClipboardCheck,
      iconClass: "bg-amber-50 text-amber-800",
    },
    {
      href: "/map",
      title: "GIS monitoring map",
      description: "Explore geotagged pothole reports, severity, review status, and maintenance activity.",
      icon: Map,
      iconClass: "bg-emerald-50 text-emerald-700",
    },
    ...(user.role === "ADMIN" ? [{
      href: "/admin/users",
      title: "User management",
      description: "Create staff accounts, manage roles, and control account access.",
      icon: ShieldCheck,
      iconClass: "bg-slate-900 text-emerald-300",
    }] : []),
  ];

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
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">
            Operations workspace
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Good day, {user.name}</h1>
          <p className="mt-2 text-slate-600">
            You are signed in as {user.role.toLowerCase()}. Your account is active and ready to use.
          </p>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          {cards.map(({ href, title, description, icon: Icon, iconClass }) => (
            <Link
              className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-emerald-300 hover:shadow-md"
              href={href}
              key={href}
            >
              <div className={`mb-5 flex size-11 items-center justify-center rounded-xl ${iconClass}`}>
                <Icon className="size-5" />
              </div>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">{title}</h2>
                <ArrowUpRight className="size-5 text-slate-400 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-emerald-700" />
              </div>
              <p className="mt-2 max-w-md text-sm leading-6 text-slate-600">{description}</p>
            </Link>
          ))}
        </div>
        <div className="mt-8 rounded-2xl border border-sky-200 bg-sky-50 px-5 py-4 text-sm leading-6 text-sky-950">
          Detection and visual severity estimates are advisory only. Authorized review is required before maintenance action.
        </div>
      </div>
    </main>
  );
}
