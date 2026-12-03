"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";

const severities = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

function severityColor(severity) {
  return {
    LOW: "#22c55e",
    MEDIUM: "#f59e0b",
    HIGH: "#f97316",
    CRITICAL: "#ef4444",
  }[severity] || "#64748b";
}

function DetectionHistory({ entries }) {
  if (!entries.length) return <p className="mt-3 text-sm text-slate-500">No review actions recorded.</p>;
  return (
    <ol className="mt-3 space-y-3">
      {entries.map((entry) => (
        <li className="border-l-2 border-emerald-200 pl-3 text-sm" key={entry.id}>
          <p className="font-medium">{entry.reviewStatus} {entry.verifiedSeverity && `· ${entry.verifiedSeverity}`}</p>
          <p className="text-xs text-slate-500">
            {entry.reviewer.name} · {new Date(entry.createdAt).toLocaleString()}
          </p>
          {entry.notes && <p className="mt-1 whitespace-pre-wrap text-slate-700">{entry.notes}</p>}
        </li>
      ))}
    </ol>
  );
}

export default function ReportDetails({ initialReport, isAdmin, reportId }) {
  const [report, setReport] = useState(initialReport);
  const [selectedId, setSelectedId] = useState(reportId);
  const [reviewValues, setReviewValues] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadReport() {
    const response = await fetch(`/api/reports/${reportId}`, { cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Could not load report.");
    setReport(body.report);
  }

  const detections = report?.photo.reports || [];
  const selected = detections.find((detection) => detection.id === selectedId) || report;
  const selectedReview = selected ? reviewValues[selected.id] || {} : {};
  const reviewStatus = selectedReview.reviewStatus ||
    (selected?.reviewStatus === "REJECTED" ? "REJECTED" : "APPROVED");
  const verifiedSeverity = selectedReview.verifiedSeverity ??
    selected?.verifiedSeverity ?? selected?.severity ?? "";
  const notes = selectedReview.notes ?? selected?.reviewNotes ?? "";
  const location = report?.photo;
  const hasLocation = Number.isFinite(location?.latitude) &&
    Number.isFinite(location?.longitude) &&
    location.latitude >= -90 && location.latitude <= 90 &&
    location.longitude >= -180 && location.longitude <= 180;
  const mapUrl = useMemo(() => {
    if (!hasLocation) return "";
    const { latitude, longitude } = location;
    const delta = 0.006;
    const bbox = [
      longitude - delta,
      latitude - delta,
      longitude + delta,
      latitude + delta,
    ].join(",");
    return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${latitude},${longitude}`;
  }, [hasLocation, location]);

  function updateReview(field, value) {
    if (!selected) return;
    setReviewValues((current) => ({
      ...current,
      [selected.id]: { ...current[selected.id], [field]: value },
    }));
  }

  async function submitReview(event) {
    event.preventDefault();
    if (!selected) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/reports/${selected.id}/review`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reviewStatus,
          verifiedSeverity: reviewStatus === "APPROVED" ? verifiedSeverity : null,
          notes,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not save report review.");
      await loadReport();
      setReviewValues((current) => {
        const next = { ...current };
        delete next[selected.id];
        return next;
      });
      setNotice("Review saved and added to the review history.");
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  const imageWidth = location?.imageWidth;
  const imageHeight = location?.imageHeight;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-7xl">
        <Link className="text-sm font-medium text-emerald-700 hover:underline" href="/reports">Back to reports</Link>
        {!report ? (
          <p role="alert" className="mt-6 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{error}</p>
        ) : (
          <>
            <header className="mt-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Report details</p>
                <h1 className="mt-2 break-all text-2xl font-semibold tracking-tight sm:text-3xl">{report.id}</h1>
                <p className="mt-2 text-sm text-slate-600">
                  Uploaded by {location.uploadedBy.name} · {new Date(location.uploadedAt).toLocaleString()} · {location.processingStatus}
                </p>
              </div>
              <p className="rounded-full bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-900">
                AI results are advisory until reviewed
              </p>
            </header>

            {error && <p role="alert" className="mt-5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{error}</p>}
            {notice && <p role="status" className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{notice}</p>}

            <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(19rem,0.8fr)]">
              <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                <h2 className="text-lg font-semibold">Original photograph and detections</h2>
                <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                  <div className="relative mx-auto w-full">
                    <Image
                      alt="Original road photograph"
                      className="h-auto w-full"
                      height={imageHeight || 600}
                      priority
                      src={`/api/reports/${report.id}/image`}
                      unoptimized
                      width={imageWidth || 900}
                    />
                    {imageWidth > 0 && imageHeight > 0 && (
                      <svg
                        aria-label="Pothole detection bounding boxes"
                        className="pointer-events-none absolute inset-0 h-full w-full"
                        role="img"
                        viewBox={`0 0 ${imageWidth} ${imageHeight}`}
                      >
                        {detections.map((detection, index) => {
                          const box = detection.boundingBox;
                          const selectedDetection = detection.id === selected?.id;
                          return (
                            <g key={detection.id}>
                              <rect
                                fill="none"
                                height={box.y_max - box.y_min}
                                stroke={severityColor(detection.verifiedSeverity || detection.severity)}
                                strokeWidth={selectedDetection ? Math.max(imageWidth / 300, 4) : Math.max(imageWidth / 500, 2)}
                                width={box.x_max - box.x_min}
                                x={box.x_min}
                                y={box.y_min}
                              />
                              <text
                                fill="white"
                                fontSize={Math.max(imageWidth / 40, 16)}
                                fontWeight="bold"
                                stroke="black"
                                strokeWidth={Math.max(imageWidth / 500, 2)}
                                x={box.x_min}
                                y={Math.max(20, box.y_min - 5)}
                              >
                                {index + 1}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    )}
                  </div>
                </div>
                {!(imageWidth > 0 && imageHeight > 0) && (
                  <p className="mt-3 text-sm text-amber-800">Detection overlay is unavailable because image dimensions were not stored for this earlier report.</p>
                )}
                <p className="mt-3 text-xs text-slate-500">The original upload is displayed unchanged. Box colors reflect the current verified severity when available, otherwise the AI estimate.</p>
              </section>

              <div className="space-y-6">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h2 className="text-lg font-semibold">Detections ({detections.length})</h2>
                  <div className="mt-3 space-y-2">
                    {detections.map((detection, index) => (
                      <button
                        aria-pressed={detection.id === selected?.id}
                        className={`w-full rounded-xl border p-3 text-left transition ${detection.id === selected?.id ? "border-emerald-500 bg-emerald-50" : "border-slate-200 hover:bg-slate-50"}`}
                        key={detection.id}
                        onClick={() => {
                          setSelectedId(detection.id);
                          setNotice("");
                        }}
                        type="button"
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="font-medium">Detection {index + 1}</span>
                          <span className="text-xs text-slate-500">{(detection.confidence * 100).toFixed(1)}% confidence</span>
                        </span>
                        <span className="mt-1 block text-sm text-slate-600">
                          AI {detection.severity} · {detection.reviewStatus === "PENDING" ? "Pending review" : detection.reviewStatus}
                          {detection.verifiedSeverity && ` · Verified ${detection.verifiedSeverity}`}
                        </span>
                      </button>
                    ))}
                    {detections.length === 0 && <p className="text-sm text-slate-500">No potholes were detected in this photograph.</p>}
                  </div>

                  {selected && (
                    <div className="mt-5 border-t border-slate-200 pt-4">
                      <h3 className="font-semibold">Detection {detections.findIndex((item) => item.id === selected.id) + 1} details</h3>
                      <dl className="mt-3 space-y-2 text-sm">
                        <div className="flex justify-between gap-4"><dt className="text-slate-500">AI severity</dt><dd className="font-medium">{selected.severity}</dd></div>
                        <div className="flex justify-between gap-4"><dt className="text-slate-500">Confidence</dt><dd>{(selected.confidence * 100).toFixed(1)}%</dd></div>
                        <div className="flex justify-between gap-4"><dt className="text-slate-500">Review status</dt><dd>{selected.reviewStatus === "PENDING" ? "Pending review" : selected.reviewStatus}</dd></div>
                        {selected.verifiedSeverity && <div className="flex justify-between gap-4"><dt className="text-slate-500">Verified severity</dt><dd className="font-medium">{selected.verifiedSeverity}</dd></div>}
                        {selected.reviewedBy && <div className="flex justify-between gap-4"><dt className="text-slate-500">Reviewed by</dt><dd>{selected.reviewedBy.name}</dd></div>}
                        {selected.reviewedAt && <div className="flex justify-between gap-4"><dt className="text-slate-500">Reviewed at</dt><dd>{new Date(selected.reviewedAt).toLocaleString()}</dd></div>}
                      </dl>
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h2 className="text-lg font-semibold">GPS location</h2>
                  {hasLocation ? (
                    <>
                      <dl className="mt-3 space-y-2 text-sm">
                        <div className="flex justify-between gap-4"><dt className="text-slate-500">Latitude</dt><dd>{location.latitude}</dd></div>
                        <div className="flex justify-between gap-4"><dt className="text-slate-500">Longitude</dt><dd>{location.longitude}</dd></div>
                        {location.gpsAccuracy !== null && <div className="flex justify-between gap-4"><dt className="text-slate-500">GPS accuracy (DOP)</dt><dd>{location.gpsAccuracy}</dd></div>}
                      </dl>
                      <iframe
                        className="mt-4 h-56 w-full rounded-lg border border-slate-200"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        src={mapUrl}
                        title="OpenStreetMap location preview"
                      />
                      <a
                        className="mt-3 inline-block text-sm font-medium text-emerald-700 hover:underline"
                        href={`https://www.openstreetmap.org/?mlat=${location.latitude}&mlon=${location.longitude}#map=16/${location.latitude}/${location.longitude}`}
                        rel="noreferrer"
                        target="_blank"
                      >
                        Open location in OpenStreetMap
                      </a>
                    </>
                  ) : (
                    <p className="mt-3 text-sm text-slate-600">Location unavailable — photograph does not contain valid GPS metadata.</p>
                  )}
                </section>

                {selected && isAdmin && (
                  <section className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
                    <h2 className="text-lg font-semibold">Human review</h2>
                    <p className="mt-1 text-sm text-slate-600">AI severity and confidence remain unchanged. Review this detection using the original image.</p>
                    <form className="mt-4 space-y-4" onSubmit={submitReview}>
                      <fieldset className="space-y-2">
                        <legend className="text-sm font-medium">Decision</legend>
                        <label className="flex items-center gap-2 text-sm">
                          <input checked={reviewStatus === "APPROVED"} name="reviewStatus" onChange={() => updateReview("reviewStatus", "APPROVED")} type="radio" />
                          Approve detection
                        </label>
                        <label className="flex items-center gap-2 text-sm">
                          <input checked={reviewStatus === "REJECTED"} name="reviewStatus" onChange={() => updateReview("reviewStatus", "REJECTED")} type="radio" />
                          Reject detection
                        </label>
                      </fieldset>
                      {reviewStatus === "APPROVED" && (
                        <label className="block text-sm font-medium">
                          Verified severity
                          <select
                            className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3"
                            onChange={(event) => updateReview("verifiedSeverity", event.target.value)}
                            required
                            value={verifiedSeverity}
                          >
                            {severities.map((severity) => <option key={severity} value={severity}>{severity}</option>)}
                          </select>
                        </label>
                      )}
                      <label className="block text-sm font-medium">
                        Review notes
                        <textarea
                          className="mt-1 min-h-24 w-full rounded-lg border border-slate-300 p-3 font-normal"
                          maxLength={4000}
                          onChange={(event) => updateReview("notes", event.target.value)}
                          placeholder="Record the reason for this decision or correction."
                          value={notes}
                        />
                      </label>
                      <button
                        className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                        disabled={saving}
                        type="submit"
                      >
                        {saving ? "Saving review…" : "Save review"}
                      </button>
                    </form>
                  </section>
                )}

                {selected && (
                  <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <h2 className="text-lg font-semibold">Review history</h2>
                    <DetectionHistory entries={selected.reviewHistory || []} />
                  </section>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
