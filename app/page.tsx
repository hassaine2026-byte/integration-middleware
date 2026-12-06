"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { SyncRun } from "@/lib/types";

function Card({
  label,
  value,
  note,
}: {
  label: string;
  value: number;
  note: string;
}) {
  return (
    <div className="bg-white border rounded p-4">
      <p className="text-sm text-gray-500">{label}</p>
      <p className="text-4xl font-bold mt-1">{value}</p>
      <p className="text-sm text-gray-500 mt-1">{note}</p>
    </div>
  );
}

// Dashboard: pipeline counts from the last run, and the last run summary.
// The middleware holds no time entries of its own. Hours live only in
// Deltek until a sync runs, so before any run this page shows no entries
// at all, only the counts (all zero) and the setup links.
export default function DashboardPage() {
  const [runs, setRuns] = useState<SyncRun[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    fetch("/api/sync/runs")
      .then((r) => r.json())
      .then((d) => {
        setRuns(Array.isArray(d) ? d : []);
        setLoaded(true);
      });
  }, []);

  const last = runs[0];
  const waiting = last
    ? last.lines.filter((l) => l.status === "WAITING").length
    : 0;
  const sent = last ? last.lines.filter((l) => l.status === "SENT").length : 0;
  const failedLast = last
    ? last.lines.filter((l) => l.status === "FAILED").length
    : 0;

  return (
    <div>
      <h2 className="text-xl font-bold mb-4">Dashboard</h2>
      {!loaded && <p className="text-gray-500">Loading...</p>}
      {loaded && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card label="WAITING" value={waiting} note="Lines not in ADP yet, from the last run" />
            <Card label="IN ADP" value={sent} note="Lines accepted by ADP, from the last run" />
            <Card
              label="FAILED LAST RUN"
              value={failedLast}
              note="Lines that failed in the most recent run"
            />
          </div>

          <div className="bg-white border rounded p-4 mt-6">
            <h3 className="font-bold mb-2">Last run</h3>
            {last ? (
              <div className="text-sm space-y-1">
                <p>
                  <span className="text-gray-500">Run:</span> {last.id} (
                  {last.mode === "resend"
                    ? "re-send failed only"
                    : "full sync"}
                  )
                </p>
                <p>
                  <span className="text-gray-500">Started:</span>{" "}
                  {new Date(last.startedAt).toLocaleString()}
                </p>
                <p>
                  <span className="text-gray-500">Status:</span> {last.status}
                </p>
                <p>
                  <span className="text-gray-500">Result:</span> {last.sent}{" "}
                  sent, {last.failed} failed, {last.waiting} waiting
                </p>
                <Link className="text-blue-700 underline" href="/sync">
                  Open the run log
                </Link>
              </div>
            ) : (
              <p className="text-sm text-gray-500">
                No runs yet. Time entries live in Deltek; they show up here
                only inside a run, after the first sync. Go to{" "}
                <Link className="text-blue-700 underline" href="/sync">
                  Run sync
                </Link>{" "}
                to start.
              </p>
            )}
          </div>

          <div className="bg-white border rounded p-4 mt-6">
            <h3 className="font-bold mb-2">Setup</h3>
            <ul className="text-sm space-y-1">
              <li>
                <Link className="text-blue-700 underline" href="/connections">
                  Connections
                </Link>{" "}
                <span className="text-gray-500">
                  - Deltek and ADP base URLs and logins
                </span>
              </li>
              <li>
                <Link className="text-blue-700 underline" href="/mappings">
                  Paycode mapping
                </Link>{" "}
                <span className="text-gray-500">
                  - Deltek pay type to ADP paycode
                </span>
              </li>
              <li>
                <Link className="text-blue-700 underline" href="/xrefs">
                  Employee cross-reference
                </Link>{" "}
                <span className="text-gray-500">
                  - Deltek ID to ADP associate ID
                </span>
              </li>
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
