"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { filterMapReports, summarizeMapReports } from "@/lib/map-data";

const MapView = dynamic(() => import("./map-view"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[min(70vh,680px)] min-h-96 items-center justify-center bg-slate-100 text-sm text-slate-600">
      Loading interactive map…
    </div>
  ),
});

const severityColors = {
  LOW: "bg-green-500",
  MEDIUM: "bg-yellow-400",
  HIGH: "bg-orange-500",
  CRITICAL: "bg-red-600",
};

const emptyFilters = { severity: "", reviewStatus: "", maintenanceStatus: "" };
const inputClass = "min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900";

async function loadMapPage(page, signal) {
  const response = await fetch(`/api/map?page=${page}&pageSize=500`, {
    cache: "no-store",
    signal,
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Could not load map reports.");
  return body;
}

export default function MapDashboard() {
  const [reports, setReports] = useState([]);
  const [filters, setFilters] = useState(emptyFilters);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadAllMapReports() {
      setLoading(true);
      setError("");
      setReports([]);
      setProgress("");
      try {
        const firstPage = await loadMapPage(1, controller.signal);
        const allReports = [...firstPage.reports];
        const pageCount = firstPage.pagination.pageCount;
        for (let start = 2; start <= pageCount; start += 4) {
          const pages = Array.from(
            { length: Math.min(4, pageCount - start + 1) },
            (_, index) => start + index,
          );
          const results = await Promise.all(
            pages.map((page) => loadMapPage(page, controller.signal)),
          );
          for (const result of results) allReports.push(...result.reports);
          setProgress(`Loaded ${allReports.length.toLocaleString()} of ${firstPage.pagination.total.toLocaleString()} mapped reports`);
        }
        if (!controller.signal.aborted) setReports(allReports);
      } catch (loadError) {
        if (loadError.name !== "AbortError") {
          setReports([]);
          setError(loadError.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setProgress("");
          setLoading(false);
        }
      }
    }
    loadAllMapReports();
    return () => controller.abort();
  }, []);

  const visibleReports = useMemo(
    () => filterMapReports(reports, filters),
    [reports, filters],
  );
  const summary = useMemo(() => summarizeMapReports(reports), [reports]);
  function updateFilter(event) {
    setFilters((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  const summaries = [
    ["Total mapped reports", summary.totalMapped, "text-slate-900"],
    ...Object.entries(summary.severity).map(([severity, count]) => [
      `${severity} severity`,
      count,
      "text-slate-900",
    ]),
    ["Without maintenance ticket", summary.withoutTicket, "text-slate-900"],
    ["Active maintenance tickets", summary.activeTickets, "text-slate-900"],
  ];

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-7xl">
        <Link className="text-sm font-medium text-emerald-700 hover:underline" href="/dashboard">
          Back to dashboard
        </Link>
        <header className="mt-5">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">
            Operations workspace
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">GIS monitoring map</h1>
          <p className="mt-2 text-sm text-slate-600">
            Explore geotagged reports, review progress, and linked maintenance work.
          </p>
        </header>

        <section aria-label="Map summary" className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
          {summaries.map(([label, count]) => (
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4" key={label}>
              <p className="text-xs leading-5 text-slate-500">{label}</p>
              <p className="mt-1 text-xl font-semibold">{loading ? "—" : count.toLocaleString()}</p>
            </div>
          ))}
        </section>

        <section aria-label="Map filters" className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(3,minmax(0,1fr))_auto] lg:items-end">
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Effective severity
              <select className={inputClass} name="severity" onChange={updateFilter} value={filters.severity}>
                <option value="">All severities</option>
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Review status
              <select className={inputClass} name="reviewStatus" onChange={updateFilter} value={filters.reviewStatus}>
                <option value="">All review statuses</option>
                <option value="PENDING">PENDING</option>
                <option value="APPROVED">APPROVED</option>
                <option value="REJECTED">REJECTED</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Maintenance status
              <select className={inputClass} name="maintenanceStatus" onChange={updateFilter} value={filters.maintenanceStatus}>
                <option value="">All maintenance statuses</option>
                <option value="NO_TICKET">No ticket</option>
                <option value="OPEN">OPEN</option>
                <option value="ASSIGNED">ASSIGNED</option>
                <option value="IN_PROGRESS">IN_PROGRESS</option>
                <option value="RESOLVED">RESOLVED</option>
                <option value="CANCELLED">CANCELLED</option>
              </select>
            </label>
            <button
              className="min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
              disabled={!filters.severity && !filters.reviewStatus && !filters.maintenanceStatus}
              onClick={() => setFilters(emptyFilters)}
              type="button"
            >
              Reset filters
            </button>
          </div>
        </section>

        <div aria-live="polite" className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="font-medium text-slate-700">
            {loading ? progress || "Loading mapped reports…" : `${visibleReports.length.toLocaleString()} currently visible of ${summary.totalMapped.toLocaleString()} mapped reports`}
          </p>
        </div>

        {error ? (
          <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            {error}
          </p>
        ) : loading ? (
          <div className="mt-4 flex h-72 items-center justify-center rounded-2xl border border-slate-200 bg-white text-sm text-slate-600" role="status">
            {progress || "Loading authorized map reports…"}
          </div>
        ) : reports.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
            No reports with valid GPS coordinates are available in your authorized report scope.
          </div>
        ) : visibleReports.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
            No mapped reports match these filters.
          </div>
        ) : (
          <section aria-label="Pothole report map" className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="h-[min(70vh,680px)] min-h-96 w-full">
              <MapView reports={visibleReports} />
            </div>
            <div aria-label="Severity legend" className="flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-200 px-4 py-3">
              {Object.entries(severityColors).map(([severity, color]) => (
                <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-700" key={severity}>
                  <span aria-hidden="true" className={`size-3 rounded-full ${color}`} />
                  {severity}
                </span>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
