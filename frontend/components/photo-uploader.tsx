"use client";

import { useRef, useState } from "react";
import { ImagePlus, LoaderCircle, RotateCcw, Upload, X } from "lucide-react";

type UploadItem = {
  id: string;
  file: File;
  preview: string;
  progress: number;
  state: "ready" | "uploading" | "success" | "error";
  message?: string;
};

const maxFiles = 10;
const megabytes = 1024 * 1024;

function formatFileSize(bytes: number): string {
  return bytes >= megabytes
    ? `${(bytes / megabytes).toFixed(bytes % megabytes === 0 ? 0 : 1)} MiB`
    : `${Math.ceil(bytes / 1024)} KiB`;
}

function uploadFile(file: File, onProgress: (progress: number) => void): Promise<string | null> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/photos");
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    });
    request.addEventListener("load", () => {
      try {
        const body = JSON.parse(request.responseText) as {
          results?: Array<{ success: boolean; error?: string }>;
        };
        const result = body.results?.[0];
        resolve(request.status === 201 && result?.success ? null : result?.error ?? "Upload failed. Please retry.");
      } catch {
        resolve("Upload failed. Please retry.");
      }
    });
    request.addEventListener("error", () => resolve("Could not reach the upload service."));
    request.addEventListener("abort", () => resolve("Upload was interrupted. Please retry."));
    const formData = new FormData();
    formData.append("files", file);
    request.send(formData);
  });
}

export function PhotoUploader({ maxFileSizeBytes }: { maxFileSizeBytes: number }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState("");

  function addFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    const remaining = Math.max(maxFiles - items.length, 0);
    setNotice(
      files.length > remaining
        ? `Only ${remaining} additional ${remaining === 1 ? "photo can" : "photos can"} be added. The maximum is ${maxFiles}.`
        : "",
    );
    setItems((current) => {
      const available = Math.max(maxFiles - current.length, 0);
      const additions = files.slice(0, available).map((file) => ({
        id: crypto.randomUUID(),
        file,
        preview: URL.createObjectURL(file),
        progress: 0,
        state: "ready" as const,
        message:
          file.size > maxFileSizeBytes
            ? `Image exceeds the ${formatFileSize(maxFileSizeBytes)} size limit.`
            : !["image/jpeg", "image/png"].includes(file.type)
              ? "Choose a JPEG or PNG image."
              : undefined,
      }));
      return [...current, ...additions];
    });
  }

  function removeItem(id: string) {
    setItems((current) => {
      const target = current.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.preview);
      return current.filter((item) => item.id !== id);
    });
  }

  async function uploadItems(ids: string[]) {
    const selected = items.filter(
      (item) => ids.includes(item.id) && (item.state === "error" || !item.message),
    );
    let nextIndex = 0;
    async function uploadNext() {
      while (nextIndex < selected.length) {
        const item = selected[nextIndex++];
        setItems((current) =>
          current.map((entry) =>
            entry.id === item.id
              ? { ...entry, state: "uploading", progress: 0, message: undefined }
              : entry,
          ),
        );
        const error = await uploadFile(item.file, (progress) => {
          setItems((current) =>
            current.map((entry) => (entry.id === item.id ? { ...entry, progress } : entry)),
          );
        });
        setItems((current) =>
          current.map((entry) =>
            entry.id === item.id
              ? {
                  ...entry,
                  progress: error ? entry.progress : 100,
                  state: error ? "error" : "success",
                  message: error ?? "Uploaded successfully.",
                }
              : entry,
          ),
        );
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(2, selected.length) }, () => uploadNext()),
    );
  }

  const readyItems = items.filter((item) => item.state === "ready" && !item.message);
  const failedItems = items.filter((item) => item.state === "error");
  const busy = items.some((item) => item.state === "uploading");

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div
        className={`rounded-xl border-2 border-dashed p-8 text-center transition ${dragging ? "border-emerald-500 bg-emerald-50" : "border-slate-300 bg-slate-50"}`}
        onDragEnter={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          addFiles(event.dataTransfer.files);
        }}
      >
        <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
          <ImagePlus className="size-6" />
        </div>
        <p className="mt-4 font-medium">Drag and drop your photos here</p>
        <p className="mt-1 text-sm text-slate-500">
          JPEG or PNG, up to {formatFileSize(maxFileSizeBytes)} each; {maxFiles} files per batch.
        </p>
        <button
          className="mt-5 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-800"
          onClick={() => inputRef.current?.click()}
          type="button"
        >
          Choose photos
        </button>
        <input
          ref={inputRef}
          accept="image/jpeg,image/png,.jpg,.jpeg,.png"
          className="sr-only"
          multiple
          onChange={(event) => {
            if (event.target.files) addFiles(event.target.files);
            event.target.value = "";
          }}
          type="file"
        />
      </div>

      {items.length > 0 && (
        <div className="mt-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Selected photos ({items.length}/{maxFiles})</h2>
            <span className="text-xs text-slate-500">Images remain private to your account.</span>
          </div>
          <ul className="divide-y divide-slate-100">
            {items.map((item) => (
              <li className="flex items-center gap-3 py-3" key={item.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt="" className="size-14 rounded-lg border border-slate-200 object-cover" src={item.preview} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{item.file.name}</p>
                  <p aria-live="polite" className={`mt-1 text-xs ${item.state === "error" || item.message && item.state === "ready" ? "text-rose-700" : item.state === "success" ? "text-emerald-700" : "text-slate-500"}`}>
                    {item.message ?? (item.state === "uploading" ? `Uploading ${item.progress}%` : `${(item.file.size / 1024 / 1024).toFixed(2)} MiB`)}
                  </p>
                  {item.state === "uploading" && (
                    <progress aria-label={`Upload progress for ${item.file.name}`} className="mt-2 h-1.5 w-full accent-emerald-700" max={100} value={item.progress} />
                  )}
                </div>
                {item.state !== "uploading" && (
                  <button aria-label={`Remove ${item.file.name}`} className="rounded-md p-2 text-slate-500 hover:bg-slate-100" onClick={() => removeItem(item.id)} type="button">
                    <X className="size-4" />
                  </button>
                )}
                {item.state === "uploading" && <LoaderCircle aria-label="Uploading" className="size-4 animate-spin text-emerald-700" />}
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap gap-3">
            {readyItems.length > 0 && (
              <button
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                disabled={busy}
                onClick={() => void uploadItems(readyItems.map((item) => item.id))}
                type="button"
              >
                <Upload className="size-4" />
                Upload {readyItems.length} {readyItems.length === 1 ? "photo" : "photos"}
              </button>
            )}
            {failedItems.length > 0 && (
              <button
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                disabled={busy}
                onClick={() => void uploadItems(failedItems.map((item) => item.id))}
                type="button"
              >
                <RotateCcw className="size-4" />
                Retry failed ({failedItems.length})
              </button>
            )}
          </div>
        </div>
      )}
      {notice && <p aria-live="polite" className="mt-4 text-sm text-amber-800">{notice}</p>}
      <p className="mt-6 rounded-lg bg-sky-50 px-4 py-3 text-sm leading-6 text-sky-950">
        GPS is extracted only from image metadata. Photos without valid GPS are still uploaded and can be located in a later stage.
      </p>
    </section>
  );
}
