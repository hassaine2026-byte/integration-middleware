"use client";

import { useEffect, useState } from "react";
import type { Settings, SyncRun } from "@/lib/types";

// Run sync page: run the sync, re-send failed lines only, see the
// step-by-step log, flip the failure switches, reset to the seed data.
export default function SyncPage() {
  const [runs, setRuns] = useState<SyncRun[]>([]);
  const [current, setCurrent] = useState<SyncRun | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function loadRuns() {
    const d = await fetch("/api/sync/runs").then((r) => r.json());
    if (Array.isArray(d)) {
      setRuns(d);
      if (d.length > 0 && !current) setCurrent(d[0]);
    }
  }
  async function loadSettings() {
    const d = await fetch("/api/settings").then((r) => r.json());
    setSettings(d);
  }
  useEffect(() => {
    loadRuns();
    loadSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run(url: string, label: string) {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch(url, { method: "POST" });
      const run = (await res.json()) as SyncRun;
      setCurrent(run);
      await loadRuns();
      setMsg(`${label} finished: ${run.sent} sent, ${run.failed} failed, ${run.waiting} waiting.`);
    } catch {
      setMsg(`${label} failed to start.`);
    }
    setBusy(false);
  }

  async function toggleSwitch(key: "simulateExpiredToken" | "simulateAdpOutage") {
    if (!settings) return;
    const next = { ...settings, [key]: !settings[key] };
    setSettings(next);
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    });
  }

  async function reset() {
    if (!confirm("Reset the middleware tables to the seed data? Deltek and ADP are not touched.")) return;
    const res = await fetch("/api/reset", { method: "POST" });
    if (res.ok) {
      setCurrent(null);
      setRuns([]);
      setMsg("Reset done. Tables are back to the seed data.");
    }
  }

  return (
    <div>
      <h2 className="text-xl font-bold mb-2">Run sync</h2>
      <p className="text-sm text-gray-600 mb-4">
        Reads approved time from Deltek, maps paycodes, resolves associate
        IDs, and posts the lines to ADP. Every request and response is logged
        below with its status code and the start and end time of each line.
      </p>

      <div className="flex gap-2 flex-wrap mb-4">
        <button
          className="bg-blue-700 text-white px-4 py-2 rounded disabled:opacity-50"
          disabled={busy}
          onClick={() => run("/api/sync/run", "Sync")}
        >
          {busy ? "Running..." : "Run sync now"}
        </button>
        <button
          className="bg-white border px-4 py-2 rounded disabled:opacity-50"
          disabled={busy}
          onClick={() => run("/api/sync/resend-failed", "Re-send failed")}
        >
          Re-send failed lines only
        </button>
        <button
          className="bg-white border px-4 py-2 rounded text-red-700"
          disabled={busy}
          onClick={reset}
        >
          Reset to practice data
        </button>
      </div>
      {msg && <p className="text-sm mb-4">{msg}</p>}

      <div className="bg-white border rounded p-4 mb-6">
        <h3 className="font-bold mb-2">Failure switches</h3>
        <label className="flex gap-2 items-center text-sm">
          <input
            type="checkbox"
            checked={settings?.simulateExpiredToken || false}
            onChange={() => toggleSwitch("simulateExpiredToken")}
          />
          Expired token: the first Deltek call answers 401, then the
          middleware logs in again and retries once.
        </label>
        <label className="flex gap-2 items-center text-sm mt-2">
          <input
            type="checkbox"
            checked={settings?.simulateAdpOutage || false}
            onChange={() => toggleSwitch("simulateAdpOutage")}
          />
          ADP outage: ADP calls fail with 500, lines stay WAITING.
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white border rounded p-4">
          <h3 className="font-bold mb-2">Runs</h3>
          {runs.length === 0 && (
            <p className="text-sm text-gray-500">No runs yet.</p>
          )}
          <ul className="text-sm space-y-1">
            {runs.map((r) => (
              <li key={r.id}>
                <button
                  className={`underline ${current?.id === r.id ? "font-bold" : "text-blue-700"}`}
                  onClick={() => setCurrent(r)}
                >
                  {new Date(r.startedAt).toLocaleString()} - {r.mode} -{" "}
                  {r.status} ({r.sent} sent, {r.failed} failed)
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white border rounded p-4">
            <h3 className="font-bold mb-2">Run log</h3>
            {!current && <p className="text-sm text-gray-500">Pick a run.</p>}
            {current && (
              <div className="text-sm font-mono space-y-1 max-h-96 overflow-auto">
                {current.log.map((l, i) => (
                  <p key={i} className="border-b pb-1">
                    <span className="text-gray-500">
                      {new Date(l.time).toLocaleTimeString()}
                    </span>{" "}
                    <span className="font-bold">[{l.step}]</span> {l.message}
                    {l.status !== undefined && (
                      <span> (status {l.status})</span>
                    )}
                    {l.start_time && (
                      <span>
                        {" "}
                        {l.start_time}-{l.end_time}
                      </span>
                    )}
                  </p>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border rounded p-4">
            <h3 className="font-bold mb-2">Per-line results</h3>
            {!current && <p className="text-sm text-gray-500">Pick a run.</p>}
            {current && current.lines.length === 0 && (
              <p className="text-sm text-gray-500">No lines in this run.</p>
            )}
            {current && current.lines.length > 0 && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 border-b">
                    <th className="py-2">Line</th>
                    <th>Employee</th>
                    <th>Date</th>
                    <th>Time</th>
                    <th>Paycode</th>
                    <th>Hours</th>
                    <th>Status</th>
                    <th>Error</th>
                  </tr>
                </thead>
                <tbody>
                  {current.lines.map((l) => (
                    <tr key={l.sourceRef} className="border-b">
                      <td className="py-2">{l.sourceRef}</td>
                      <td>{l.employeeName || l.deltekId}</td>
                      <td>{l.workDate}</td>
                      <td>
                        {l.start_time} - {l.end_time}
                      </td>
                      <td>
                        {l.paycode}
                        {l.mappedPaycode ? ` -> ${l.mappedPaycode}` : ""}
                      </td>
                      <td>{l.hours}</td>
                      <td>{l.status}{l.action && l.action !== "failed" ? ` (${l.action})` : ""}</td>
                      <td className="text-red-700">
                        {l.errorCode ? `${l.httpStatus} ${l.errorCode}` : ""}
                        {l.error && !l.errorCode ? l.error : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
