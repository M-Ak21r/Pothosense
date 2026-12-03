"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];
const ALLOWED_NEXT = {
  OPEN: ["CANCELLED"],
  ASSIGNED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["RESOLVED", "CANCELLED"],
  RESOLVED: [],
  CANCELLED: [],
};
const inputClass = "min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900";

function TicketHistory({ entries, teams, assignedTeam }) {
  if (!entries.length) return <p className="mt-3 text-sm text-slate-500">No ticket history is available.</p>;
  const teamNames = new Map(teams.map((team) => [team.id, team.teamName]));
  if (assignedTeam) teamNames.set(assignedTeam.id, assignedTeam.teamName);
  return (
    <ol className="mt-4 space-y-4">
      {entries.map((entry) => (
        <li className="border-l-2 border-emerald-200 pl-3 text-sm" key={entry.id}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">
              {entry.previousStatus && entry.newStatus
                ? `${entry.previousStatus.replace("_", " ")} → ${entry.newStatus.replace("_", " ")}`
                : entry.newStatus
                  ? `Created · ${entry.newStatus}`
                  : "Ticket updated"}
            </p>
            <p className="text-xs text-slate-500">{entry.updatedBy.name} · {new Date(entry.createdAt).toLocaleString()}</p>
          </div>
          {entry.previousTeamId !== entry.newTeamId && (
            <p className="mt-1 text-slate-600">
              Team: {entry.previousTeamId ? teamNames.get(entry.previousTeamId) || entry.previousTeamId : "Unassigned"}
              {" → "}
              {entry.newTeamId ? teamNames.get(entry.newTeamId) || entry.newTeamId : "Unassigned"}
            </p>
          )}
          {entry.previousPriority && entry.newPriority && (
            <p className="mt-1 text-slate-600">Priority: {entry.previousPriority} → {entry.newPriority}</p>
          )}
          {entry.notes && <p className="mt-1 whitespace-pre-wrap text-slate-700">{entry.notes}</p>}
        </li>
      ))}
    </ol>
  );
}

export default function TicketDetails({ initialTicket, isAdmin }) {
  const [ticket, setTicket] = useState(initialTicket);
  const [teams, setTeams] = useState([]);
  const [priority, setPriority] = useState(initialTicket.priority);
  const [notes, setNotes] = useState(initialTicket.notes || "");
  const [teamId, setTeamId] = useState("");
  const [nextStatus, setNextStatus] = useState("");
  const [actionNotes, setActionNotes] = useState("");
  const [loadingTeams, setLoadingTeams] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const location = ticket.report.photo;
  const hasLocation = Number.isFinite(location.latitude) && Number.isFinite(location.longitude) &&
    location.latitude >= -90 && location.latitude <= 90 &&
    location.longitude >= -180 && location.longitude <= 180;
  const mapUrl = useMemo(() => {
    if (!hasLocation) return "";
    const delta = 0.006;
    const bounds = [
      location.longitude - delta,
      location.latitude - delta,
      location.longitude + delta,
      location.latitude + delta,
    ].join(",");
    return `https://www.openstreetmap.org/export/embed.html?bbox=${bounds}&layer=mapnik&marker=${location.latitude},${location.longitude}`;
  }, [hasLocation, location.latitude, location.longitude]);

  useEffect(() => {
    if (!isAdmin) return;
    const controller = new AbortController();
    async function loadTeams() {
      try {
        const response = await fetch("/api/maintenance/teams", {
          cache: "no-store",
          signal: controller.signal,
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not load maintenance teams.");
        setTeams(body.teams);
      } catch (loadError) {
        if (loadError.name !== "AbortError") setError(loadError.message);
      } finally {
        if (!controller.signal.aborted) setLoadingTeams(false);
      }
    }
    loadTeams();
    return () => controller.abort();
  }, [isAdmin]);

  async function refreshTicket() {
    const response = await fetch(`/api/maintenance/tickets/${ticket.id}`, { cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Could not reload ticket.");
    setTicket(body.ticket);
    setPriority(body.ticket.priority);
    setNotes(body.ticket.notes || "");
  }

  async function mutate(url, body, method = "PATCH") {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not update ticket.");
      await refreshTicket();
      setActionNotes("");
      setTeamId("");
      setNotice("Ticket saved and history updated.");
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveTicketDetails(event) {
    event.preventDefault();
    await mutate(`/api/maintenance/tickets/${ticket.id}`, { priority, notes });
  }

  async function assignTeam(event) {
    event.preventDefault();
    await mutate(`/api/maintenance/tickets/${ticket.id}/assignment`, {
      teamId,
      ...(actionNotes.trim() ? { notes: actionNotes } : {}),
    });
  }

  async function changeStatus(event) {
    event.preventDefault();
    await mutate(`/api/maintenance/tickets/${ticket.id}/status`, {
      status: nextStatus,
      ...(actionNotes.trim() ? { notes: actionNotes } : {}),
    });
  }

  const selectableTeams = teams.filter((team) => team.isActive);
  const assignedTeam = ticket.assignedTeam;
  const box = ticket.report.boundingBox;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-7xl">
        <Link className="text-sm font-medium text-emerald-700 hover:underline" href="/maintenance/tickets">
          Back to tickets
        </Link>
        <header className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Maintenance ticket</p>
            <h1 className="mt-2 break-all text-2xl font-semibold tracking-tight sm:text-3xl">{ticket.id}</h1>
            <p className="mt-2 text-sm text-slate-600">Created {new Date(ticket.createdAt).toLocaleString()}</p>
          </div>
          <div className="flex gap-2 text-sm font-semibold">
            <span className="rounded-full bg-sky-50 px-3 py-1.5 text-sky-900">{ticket.status.replace("_", " ")}</span>
            <span className="rounded-full bg-amber-50 px-3 py-1.5 text-amber-900">{ticket.priority}</span>
          </div>
        </header>
        {error && <p role="alert" className="mt-5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{error}</p>}
        {notice && <p role="status" className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{notice}</p>}

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(20rem,0.8fr)]">
          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
              <h2 className="text-lg font-semibold">Linked pothole report</h2>
              <p className="mt-1 break-all text-sm">
                <Link className="font-medium text-emerald-800 hover:underline" href={`/reports/${ticket.report.id}`}>
                  {ticket.report.id}
                </Link>
              </p>
              <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                <div className="relative">
                  <Image
                    alt="Original road photograph with detection bounding box"
                    className="h-auto w-full"
                    height={location.imageHeight || 600}
                    src={`/api/reports/${ticket.report.id}/image`}
                    unoptimized
                    width={location.imageWidth || 900}
                  />
                  {location.imageWidth > 0 && location.imageHeight > 0 && (
                    <svg aria-label="Pothole detection bounding box" className="pointer-events-none absolute inset-0 h-full w-full" role="img" viewBox={`0 0 ${location.imageWidth} ${location.imageHeight}`}>
                      <rect
                        fill="none"
                        height={box.y_max - box.y_min}
                        stroke="#ef4444"
                        strokeWidth={Math.max(location.imageWidth / 300, 4)}
                        width={box.x_max - box.x_min}
                        x={box.x_min}
                        y={box.y_min}
                      />
                    </svg>
                  )}
                </div>
              </div>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <div><dt className="text-slate-500">AI severity</dt><dd className="font-medium">{ticket.report.severity}</dd></div>
                <div><dt className="text-slate-500">Verified severity</dt><dd className="font-medium">{ticket.report.verifiedSeverity || "Not recorded"}</dd></div>
                <div><dt className="text-slate-500">Detection confidence</dt><dd className="font-medium">{(ticket.report.confidence * 100).toFixed(1)}%</dd></div>
                <div><dt className="text-slate-500">Reported by</dt><dd className="font-medium">{ticket.report.photo.uploadedBy.name}</dd></div>
                <div><dt className="text-slate-500">GPS coordinates</dt><dd className="font-medium">{hasLocation ? `${location.latitude}, ${location.longitude}` : "Unavailable"}</dd></div>
              </dl>
              {mapUrl && (
                <iframe
                  className="mt-4 h-56 w-full rounded-xl border border-slate-200"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  src={mapUrl}
                  title="Pothole report location map"
                />
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold">Ticket history</h2>
              <TicketHistory assignedTeam={ticket.assignedTeam} entries={ticket.updates} teams={teams} />
            </section>
          </div>

          <div className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold">Assignment</h2>
              <p className="mt-3 text-sm text-slate-500">Assigned team</p>
              <p className="font-medium">{assignedTeam?.teamName || "Unassigned"}</p>
              {ticket.assignedAt && <p className="mt-1 text-xs text-slate-500">Assigned {new Date(ticket.assignedAt).toLocaleString()}</p>}
              {isAdmin && ticket.status !== "RESOLVED" && ticket.status !== "CANCELLED" && (
                <form className="mt-4 space-y-3" onSubmit={assignTeam}>
                  <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                    Assign or reassign team
                    <select className={inputClass} onChange={(event) => setTeamId(event.target.value)} required value={teamId}>
                      <option value="">Select an active team</option>
                      {selectableTeams.map((team) => (
                        <option key={team.id} value={team.id}>{team.teamName}{team.id === ticket.assignedTeamId ? " (current)" : ""}</option>
                      ))}
                    </select>
                  </label>
                  <button className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50" disabled={saving || loadingTeams || !teamId} type="submit">
                    Assign team
                  </button>
                </form>
              )}
            </section>

            {isAdmin ? (
              <>
                <form className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" onSubmit={saveTicketDetails}>
                  <h2 className="text-lg font-semibold">Ticket details</h2>
                  <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                    Priority
                    <select className={inputClass} onChange={(event) => setPriority(event.target.value)} value={priority}>
                      {PRIORITIES.map((value) => <option key={value} value={value}>{value}</option>)}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                    Notes
                    <textarea className="min-h-24 rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900" maxLength={4000} onChange={(event) => setNotes(event.target.value)} value={notes} />
                  </label>
                  <button className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50" disabled={saving} type="submit">
                    Save ticket details
                  </button>
                </form>
                {ALLOWED_NEXT[ticket.status].length > 0 && (
                  <form className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" onSubmit={changeStatus}>
                    <h2 className="text-lg font-semibold">Change status</h2>
                    <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                      Next status
                      <select className={inputClass} onChange={(event) => setNextStatus(event.target.value)} required value={nextStatus}>
                        <option value="">Select status</option>
                        {ALLOWED_NEXT[ticket.status].map((value) => <option key={value} value={value}>{value.replace("_", " ")}</option>)}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                      Action note (optional)
                      <textarea className="min-h-20 rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900" maxLength={4000} onChange={(event) => setActionNotes(event.target.value)} value={actionNotes} />
                    </label>
                    <button className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50" disabled={saving || !nextStatus} type="submit">
                      Save status
                    </button>
                  </form>
                )}
              </>
            ) : (
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold">Ticket notes</h2>
                <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{ticket.notes || "No notes recorded."}</p>
                <p className="mt-4 text-xs text-slate-500">Read-only view for inspectors.</p>
              </section>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
