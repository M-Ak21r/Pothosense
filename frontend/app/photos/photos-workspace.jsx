"use client";

import { useCallback, useEffect, useState } from "react";

const statusLabels = {
  PENDING: "Waiting to process",
  PROCESSING: "Processing",
  COMPLETED: "Processed",
  FAILED: "Processing failed",
};

export default function PhotosPage() {
  const [photos, setPhotos] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refreshPhotos = useCallback(async () => {
    const response = await fetch("/api/photos", { cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Could not load photos.");
    setPhotos(body.photos);
  }, []);

  useEffect(() => {
    let active = true;
    async function loadPhotos() {
      try {
        const response = await fetch("/api/photos", { cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not load photos.");
        if (active) setPhotos(body.photos);
      } catch (loadError) {
        if (active) setError(loadError.message);
      }
    }
    loadPhotos();
    return () => {
      active = false;
    };
  }, []);

  async function processPhoto(photoId) {
    const response = await fetch(`/api/photos/${photoId}/process`, { method: "POST" });
    const body = await response.json();
    await refreshPhotos();
    if (!response.ok) throw new Error(body.error || "Photo processing failed.");
  }

  async function uploadPhoto(event) {
    event.preventDefault();
    if (!selectedFile) return;
    const formElement = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("file", selectedFile);
      const response = await fetch("/api/photos", { method: "POST", body: form });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Photo upload failed.");
      setSelectedFile(null);
      formElement.reset();
      await refreshPhotos();
      await processPhoto(body.photo.id);
    } catch (uploadError) {
      setError(uploadError.message);
    } finally {
      setBusy(false);
    }
  }

  async function retryPhoto(photoId) {
    setBusy(true);
    setError("");
    try {
      await processPhoto(photoId);
    } catch (retryError) {
      setError(retryError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-12 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-4xl">
        <a className="text-sm font-medium text-emerald-700 hover:underline" href="/dashboard">
          Back to dashboard
        </a>
        <h1 className="mt-5 text-3xl font-semibold tracking-tight">Road photo detection</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          Upload a JPEG, PNG, or WebP road photo. Files are stored privately and sent from the
          server to the configured detection service.
        </p>

        <form onSubmit={uploadPhoto} className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <label htmlFor="road-photo" className="block text-sm font-medium">
            Road image (maximum 10 MB)
          </label>
          <input
            id="road-photo"
            className="mt-3 block w-full text-sm file:mr-4 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-4 file:py-2 file:font-semibold file:text-emerald-800"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => setSelectedFile(event.target.files?.[0] || null)}
            required
          />
          <button
            className="mt-5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
            type="submit"
            disabled={busy || !selectedFile}
          >
            {busy ? "Working…" : "Upload and detect"}
          </button>
        </form>

        {error && (
          <p role="alert" className="mt-5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            {error}
          </p>
        )}

        <section className="mt-10">
          <h2 className="text-xl font-semibold">Your photos</h2>
          {photos.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600">No uploaded photos yet.</p>
          ) : (
            <ul className="mt-4 space-y-4">
              {photos.map((photo) => (
                <li key={photo.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{statusLabels[photo.processingStatus]}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        Uploaded {new Date(photo.uploadedAt).toLocaleString()}
                      </p>
                      {photo.modelVersion && (
                        <p className="mt-1 text-xs text-slate-500">Model {photo.modelVersion}</p>
                      )}
                    </div>
                    {photo.processingStatus === "FAILED" && (
                      <button
                        className="rounded-lg border border-emerald-700 px-3 py-1.5 text-sm font-medium text-emerald-800 disabled:opacity-60"
                        type="button"
                        onClick={() => retryPhoto(photo.id)}
                        disabled={busy}
                      >
                        Retry
                      </button>
                    )}
                  </div>
                  {photo.processingError && (
                    <p className="mt-3 text-sm text-rose-800">{photo.processingError}</p>
                  )}
                  {photo.processingStatus === "COMPLETED" && (
                    <div className="mt-4">
                      <p className="text-sm font-medium">
                        {photo.reports.length} pothole {photo.reports.length === 1 ? "detection" : "detections"}
                      </p>
                      {photo.reports.length > 0 && (
                        <ul className="mt-2 space-y-1 text-sm text-slate-600">
                          {photo.reports.map((report, index) => (
                            <li key={report.id}>
                              Detection {index + 1}: {(report.confidence * 100).toFixed(1)}% confidence;
                              provisional {report.severity.toLowerCase()} severity
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="mt-8 text-xs leading-5 text-slate-500">
          Severity is an approximate visual estimate from the box area in one image. An authorized
          reviewer must assess every result before maintenance action.
        </p>
      </div>
    </main>
  );
}
