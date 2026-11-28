import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, MapPinned } from "lucide-react";
import { LogoutButton } from "@/components/logout-button";
import { PhotoUploader } from "@/components/photo-uploader";
import { requireUser } from "@/lib/auth";
import { getMaxUploadFileSizeBytes } from "@/lib/photo-upload";

export const metadata: Metadata = { title: "Upload Photos" };
export const instant = false;

export default async function UploadPage() {
  const user = await requireUser();
  const maxFileSizeBytes = getMaxUploadFileSizeBytes();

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
      <div className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
        <Link className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-emerald-700" href="/dashboard">
          <ArrowLeft className="size-4" />
          Dashboard
        </Link>
        <div className="mb-8">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Inspector workspace</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Upload road photos</h1>
          <p className="mt-2 text-slate-600">
            Upload JPEG or PNG images. GPS coordinates are read from image metadata when available.
          </p>
        </div>
        <PhotoUploader maxFileSizeBytes={maxFileSizeBytes} />
      </div>
    </main>
  );
}
