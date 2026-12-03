"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";

const summaryLabels = [
  ["totalDetections", "Total detections"],
  ["pendingReviews", "Pending review"],
  ["approvedDetections", "Approved"],
  ["rejectedDetections", "Rejected"],
];

function reviewLabel(status) {
  return {
    PENDING: "Pending review",
    APPROVED: "Approved",
    REJECTED: "Rejected",
    DUPLICATE: "Duplicate",
  }[status] || status;
}

export default function ReportsDashboard({ isAdmin }) {
  const [filters, setFilters] = useState({
    search: "",
    severity: "",
    reviewStatus: "",
    processingStatus: "",
    from: "",
    to: "",
  });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadReports() {
      setLoading(true);
      setError("");
      try {
        const query = new URLSearchParams({ page: String(page), pageSize: "20" });
        for (const [key, value] of Object.entries(filters)) {
          if (value) query.set(key, value);
        }
        const response = await fetch(`/api/reports?${query}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not load reports.");
        setData(body);
      } catch (loadError) {
        if (loadError.name !== "AbortError") {
          setData(null);
          setError(loadError.message);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    loadReports();
    return () => controller.abort();
  }, [filters, page]);

  function updateFilter(event) {
    setPage(1);
    setFilters((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  const inputClass = "min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900";
  const reports = data?.reports || [];

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-7xl">
        <Link className="text-sm font-medium text-emerald-700 hover:underline" href="/dashboard">
          Back to dashboard
        </Link>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">
              Operations workspace
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Pothole reports</h1>
            <p className="mt-2 text-sm text-slate-600">
              {isAdmin ? "Review AI detections before they inform maintenance work." : "Reports from your uploaded photographs."}
            </p>
          </div>
          <Link className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-100" href="/photos">
            Upload photos
          </Link>
        </div>

        <section aria-label="Report totals" className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {summaryLabels.map(([key, label]) => (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" key={key}>
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-2 text-2xl font-semibold">{loading ? "—" : data?.summary?.[key] ?? 0}</p>
            </div>
          ))}
        </section>

        <section aria-label="Report filters" className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 lg:col-span-2">
              Search report ID
              <input className={inputClass} name="search" onChange={updateFilter} placeholder="Paste report UUID" value={filters.search} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Severity
              <select className={inputClass} name="severity" onChange={updateFilter} value={filters.severity}>
                <option value="">All severities</option>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Review status
              <select className={inputClass} name="reviewStatus" onChange={updateFilter} value={filters.reviewStatus}>
                <option value="">All reviews</option>
                <option value="PENDING">Pending review</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
                <option value="DUPLICATE">Duplicate</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Processing status
              <select className={inputClass} name="processingStatus" onChange={updateFilter} value={filters.processingStatus}>
                <option value="">All processing</option>
                <option value="PENDING">Pending</option>
                <option value="PROCESSING">Processing</option>
                <option value="COMPLETED">Completed</option>
                <option value="FAILED">Failed</option>
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3 sm:col-span-2 lg:col-span-6 lg:grid-cols-6">
              <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                Uploaded from
                <input className={inputClass} name="from" onChange={updateFilter} type="date" value={filters.from} />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                Uploaded through
                <input className={inputClass} name="to" onChange={updateFilter} type="date" value={filters.to} />
              </label>
            </div>
          </div>
        </section>

        {error && (
          <p role="alert" className="mt-5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            {error}
          </p>
        )}

        <section aria-label="Reports" className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {loading ? (
            <p className="p-8 text-sm text-slate-600" role="status">Loading reports…</p>
          ) : reports.length === 0 ? (
            <p className="p-8 text-sm text-slate-600">No reports match these filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Report</th>
                    <th className="px-4 py-3 font-semibold">Detection</th>
                    <th className="px-4 py-3 font-semibold">Severity</th>
                    <th className="px-4 py-3 font-semibold">Location</th>
                    <th className="px-4 py-3 font-semibold">Uploaded by</th>
                    <th className="px-4 py-3 font-semibold">Uploaded at</th>
                    <th className="px-4 py-3 font-semibold">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reports.map((report) => (
                    <tr className="align-middle" key={report.id}>
                      <td className="px-4 py-3">
                        <Link className="flex items-center gap-3 font-medium text-emerald-800 hover:underline" href={`/reports/${report.id}`}>
                          <Image
                            alt=""
                            className="size-14 rounded-lg border border-slate-200 object-cover"
                            height={56}
                            src={`/api/reports/${report.id}/image`}
                            unoptimized
                            width={56}
                          />
                          <span className="max-w-40 break-all">{report.id}</span>
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {report.photo._count.reports} total
                        <span className="block text-xs text-slate-500">{(report.confidence * 100).toFixed(1)}% confidence</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium">{report.verifiedSeverity || report.severity}</span>
                        {report.verifiedSeverity && <span className="block text-xs text-slate-500">AI: {report.severity}</span>}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {report.photo.latitude === null || report.photo.longitude === null
                          ? "Unavailable"
                          : `${report.photo.latitude}, ${report.photo.longitude}`}
                      </td>
                      <td className="px-4 py-3">{report.photo.uploadedBy.name}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {new Date(report.photo.uploadedAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <span className={report.reviewStatus === "PENDING" ? "rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800" : "rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"}>
                          {reviewLabel(report.reviewStatus)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm">
            <p className="text-slate-500">
              {loading ? " " : `${data?.pagination?.total || 0} reports`}
            </p>
            <div className="flex items-center gap-3">
              <button
                className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40"
                disabled={loading || page <= 1}
                onClick={() => setPage((current) => current - 1)}
                type="button"
              >
                Previous
              </button>
              <span className="text-slate-600">Page {page} of {Math.max(1, data?.pagination?.pageCount || 0)}</span>
              <button
                className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40"
                disabled={loading || page >= (data?.pagination?.pageCount || 0)}
                onClick={() => setPage((current) => current + 1)}
                type="button"
              >
                Next
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
