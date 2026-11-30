"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const emptyTeam = { teamName: "", description: "", contactEmail: "", contactPhone: "" };
const inputClass = "min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900";

export default function TeamsManagement() {
  const [teams, setTeams] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [newTeam, setNewTeam] = useState(emptyTeam);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadTeams(signal) {
    const response = await fetch("/api/maintenance/teams", { cache: "no-store", signal });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Could not load maintenance teams.");
    setTeams(body.teams);
    setDrafts(Object.fromEntries(body.teams.map((team) => [team.id, {
      teamName: team.teamName,
      description: team.description || "",
      contactEmail: team.contactEmail || "",
      contactPhone: team.contactPhone || "",
    }])));
  }

  useEffect(() => {
    const controller = new AbortController();
    async function loadInitialTeams() {
      try {
        const response = await fetch("/api/maintenance/teams", {
          cache: "no-store",
          signal: controller.signal,
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not load maintenance teams.");
        setTeams(body.teams);
        setDrafts(Object.fromEntries(body.teams.map((team) => [team.id, {
          teamName: team.teamName,
          description: team.description || "",
          contactEmail: team.contactEmail || "",
          contactPhone: team.contactPhone || "",
        }])));
      } catch (loadError) {
        if (loadError.name !== "AbortError") setError(loadError.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    loadInitialTeams();
    return () => controller.abort();
  }, []);

  async function save(path, body, successMessage, method = "POST") {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save maintenance team.");
      await loadTeams();
      setNotice(successMessage);
      return true;
    } catch (saveError) {
      setError(saveError.message);
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function createTeam(event) {
    event.preventDefault();
    if (await save("/api/maintenance/teams", newTeam, "Maintenance team created.")) {
      setNewTeam(emptyTeam);
    }
  }

  async function saveTeam(event, id) {
    event.preventDefault();
    await save(`/api/maintenance/teams/${id}`, drafts[id], "Maintenance team details saved.", "PATCH");
  }

  async function toggleTeam(team) {
    await save(
      `/api/maintenance/teams/${team.id}`,
      { isActive: !team.isActive },
      team.isActive ? "Maintenance team deactivated." : "Maintenance team activated.",
      "PATCH",
    );
  }

  function updateDraft(id, field, value) {
    setDrafts((current) => ({ ...current, [id]: { ...current[id], [field]: value } }));
  }

  function updateNewTeam(field, value) {
    setNewTeam((current) => ({ ...current, [field]: value }));
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-6xl">
        <Link className="text-sm font-medium text-emerald-700 hover:underline" href="/maintenance/tickets">Back to tickets</Link>
        <header className="mt-5">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-700">Administrator workspace</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">Maintenance teams</h1>
          <p className="mt-2 text-sm text-slate-600">Manage municipal crews available for ticket assignment.</p>
        </header>
        {error && <p role="alert" className="mt-5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{error}</p>}
        {notice && <p role="status" className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{notice}</p>}

        <form className="mt-6 grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2" onSubmit={createTeam}>
          <h2 className="text-lg font-semibold sm:col-span-2">Create a team</h2>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Team name
            <input className={inputClass} maxLength={120} onChange={(event) => updateNewTeam("teamName", event.target.value)} required value={newTeam.teamName} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Description
            <input className={inputClass} maxLength={1000} onChange={(event) => updateNewTeam("description", event.target.value)} value={newTeam.description} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Contact email
            <input className={inputClass} maxLength={254} onChange={(event) => updateNewTeam("contactEmail", event.target.value)} type="email" value={newTeam.contactEmail} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Contact phone
            <input className={inputClass} maxLength={40} onChange={(event) => updateNewTeam("contactPhone", event.target.value)} value={newTeam.contactPhone} />
          </label>
          <div className="sm:col-span-2">
            <button className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50" disabled={saving} type="submit">
              {saving ? "Saving…" : "Create team"}
            </button>
          </div>
        </form>

        <section aria-label="Maintenance teams" className="mt-6 space-y-4">
          {loading ? (
            <p role="status" className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Loading maintenance teams…</p>
          ) : teams.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">No maintenance teams have been created.</p>
          ) : teams.map((team) => (
            <form className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2" key={team.id} onSubmit={(event) => saveTeam(event, team.id)}>
              <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
                <h2 className="text-lg font-semibold">{team.teamName}</h2>
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${team.isActive ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
                  {team.isActive ? "Active" : "Inactive"} · {team._count.tickets} tickets
                </span>
              </div>
              {[
                ["teamName", "Team name", 120],
                ["description", "Description", 1000],
                ["contactEmail", "Contact email", 254],
                ["contactPhone", "Contact phone", 40],
              ].map(([field, label, maxLength]) => (
                <label className="flex flex-col gap-1 text-xs font-medium text-slate-600" key={field}>
                  {label}
                  <input
                    className={inputClass}
                    maxLength={maxLength}
                    onChange={(event) => updateDraft(team.id, field, event.target.value)}
                    required={field === "teamName"}
                    type={field === "contactEmail" ? "email" : "text"}
                    value={drafts[team.id]?.[field] || ""}
                  />
                </label>
              ))}
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <button className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50" disabled={saving} type="submit">Save team</button>
                <button className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50" disabled={saving} onClick={() => toggleTeam(team)} type="button">
                  {team.isActive ? "Deactivate" : "Activate"}
                </button>
              </div>
            </form>
          ))}
        </section>
      </div>
    </main>
  );
}
