"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const STATUSES = ["OPEN", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "CANCELLED"];
const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];
const inputClass = "min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900";

export default function TicketsDashboard({ isAdmin }) {
  const router = useRouter();
  const [filters, setFilters] = useState({ status: "", priority: "", teamId: "", from: "", to: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [teams, setTeams] = useState([]);
  const [approvedReports, setApprovedReports] = useState([]);
  const [reportId, setReportId] = useState("");
  const [priority, setPriority] = useState("MEDIUM");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadTickets() {
      setLoading(true);
      setError("");
      try {
        const query = new URLSearchParams({ page: String(page), pageSize: "20" });
        for (const [key, value] of Object.entries(filters)) {
          if (value) query.set(key, value);
        }
        const response = await fetch(`/api/maintenance/tickets?${query}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not load maintenance tickets.");
        setData(body);
        if (!isAdmin) {
          setTeams((current) => {
            const available = new Map(current.map((team) => [team.id, team]));
            for (const ticket of body.tickets) {
              if (ticket.assignedTeam) available.set(ticket.assignedTeam.id, ticket.assignedTeam);
            }
            return [...available.values()];
          });
        }
      } catch (loadError) {
        if (loadError.name !== "AbortError") {
          setData(null);
          setError(loadError.message);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    loadTickets();
    return () => controller.abort();
  }, [filters, isAdmin, page]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadOptions() {
      try {
        if (isAdmin) {
          const teamResponse = await fetch("/api/maintenance/teams", {
            cache: "no-store",
            signal: controller.signal,
          });
          const teamBody = await teamResponse.json();
          if (!teamResponse.ok) throw new Error(teamBody.error || "Could not load maintenance teams.");
          setTeams(teamBody.teams);
          const reportResponse = await fetch("/api/reports?reviewStatus=APPROVED&pageSize=100", {
            cache: "no-store",
            signal: controller.signal,
          });
          const reportBody = await reportResponse.json();
          if (!reportResponse.ok) throw new Error(reportBody.error || "Could not load approved reports.");
          setApprovedReports(reportBody.reports);
        }
      } catch (loadError) {
        if (loadError.name !== "AbortError") setError(loadError.message);
      }
    }
    loadOptions();
    return () => controller.abort();
  }, [isAdmin]);

  function updateFilter(event) {
    setPage(1);
    setFilters((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function createTicket(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/maintenance/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId, priority, notes }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not create ticket.");
      router.push(`/maintenance/tickets/${body.ticket.id}`);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  const tickets = data?.tickets || [];

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-7xl">
        <Link className="text-sm font-medium text-emerald-700 hover:underline" href="/dashboard">
          Back to dashboard
        </Link>
        <header className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Operations workspace</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Maintenance tickets</h1>
            <p className="mt-2 text-sm text-slate-600">
              {isAdmin ? "Create and manage work from approved pothole reports." : "Tickets linked to your reports."}
            </p>
          </div>
          {isAdmin && (
            <Link className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-100" href="/maintenance/teams">
              Manage teams
            </Link>
          )}
        </header>

        {isAdmin && (
          <form onSubmit={createTicket} className="mt-6 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600 lg:col-span-2">
              Approved report
              <select className={inputClass} onChange={(event) => setReportId(event.target.value)} required value={reportId}>
                <option value="">Select a report</option>
                {approvedReports.map((report) => (
                  <option key={report.id} value={report.id}>
                    {report.id} · {report.verifiedSeverity || report.severity}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Priority
              <select className={inputClass} onChange={(event) => setPriority(event.target.value)} value={priority}>
                {PRIORITIES.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Initial notes
              <input className={inputClass} maxLength={4000} onChange={(event) => setNotes(event.target.value)} value={notes} />
            </label>
            <div className="flex items-end sm:col-span-2 lg:col-span-4">
              <button className="min-h-10 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50" disabled={saving || !reportId} type="submit">
                {saving ? "Creating…" : "Create ticket"}
              </button>
            </div>
          </form>
        )}

        <section aria-label="Ticket filters" className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Status
              <select className={inputClass} name="status" onChange={updateFilter} value={filters.status}>
                <option value="">All statuses</option>
                {STATUSES.map((value) => <option key={value} value={value}>{value.replace("_", " ")}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Priority
              <select className={inputClass} name="priority" onChange={updateFilter} value={filters.priority}>
                <option value="">All priorities</option>
                {PRIORITIES.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Team
              <select className={inputClass} name="teamId" onChange={updateFilter} value={filters.teamId}>
                <option value="">All teams</option>
                {teams.map((team) => <option key={team.id} value={team.id}>{team.teamName}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Created from
              <input className={inputClass} name="from" onChange={updateFilter} type="date" value={filters.from} />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Created through
              <input className={inputClass} name="to" onChange={updateFilter} type="date" value={filters.to} />
            </label>
          </div>
        </section>

        {error && <p role="alert" className="mt-5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{error}</p>}

        <section aria-label="Tickets" className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {loading ? (
            <p className="p-8 text-sm text-slate-600" role="status">Loading tickets…</p>
          ) : tickets.length === 0 ? (
            <p className="p-8 text-sm text-slate-600">No maintenance tickets match these filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Ticket / report</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Priority</th>
                    <th className="px-4 py-3 font-semibold">Team</th>
                    <th className="px-4 py-3 font-semibold">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tickets.map((ticket) => (
                    <tr key={ticket.id}>
                      <td className="px-4 py-3">
                        <Link className="font-medium text-emerald-800 hover:underline" href={`/maintenance/tickets/${ticket.id}`}>
                          <span className="block">{ticket.id}</span>
                          <span className="mt-1 block max-w-sm break-all text-xs font-normal text-slate-500">{ticket.reportId}</span>
                        </Link>
                      </td>
                      <td className="px-4 py-3">{ticket.status.replace("_", " ")}</td>
                      <td className="px-4 py-3">{ticket.priority}</td>
                      <td className="px-4 py-3">{ticket.assignedTeam?.teamName || "Unassigned"}</td>
                      <td className="px-4 py-3 text-slate-600">{new Date(ticket.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm">
            <p className="text-slate-500">{loading ? " " : `${data?.pagination?.total || 0} tickets`}</p>
            <div className="flex items-center gap-3">
              <button className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40" disabled={loading || page <= 1} onClick={() => setPage((current) => current - 1)} type="button">Previous</button>
              <span className="text-slate-600">Page {page} of {Math.max(1, data?.pagination?.pageCount || 0)}</span>
              <button className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40" disabled={loading || page >= (data?.pagination?.pageCount || 0)} onClick={() => setPage((current) => current + 1)} type="button">Next</button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
