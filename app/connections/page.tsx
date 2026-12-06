"use client";

import { useEffect, useState } from "react";
import type { Settings } from "@/lib/types";

const empty: Settings = {
  deltekBaseUrl: "",
  deltekUser: "",
  deltekPass: "",
  adpBaseUrl: "",
  adpUser: "",
  adpPass: "",
  simulateExpiredToken: false,
  simulateAdpOutage: false,
};

// Connections: the real Deltek and ADP base URLs and logins. The sync calls
// these URLs, never a local copy. Defaults come from env vars.
export default function ConnectionsPage() {
  const [s, setS] = useState<Settings>(empty);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setS({ ...empty, ...d }));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(s),
    });
    setMsg(res.ok ? "Saved." : "Save failed.");
  }

  const field = "w-full border rounded px-3 py-2";
  const label = "block text-sm font-medium mb-1";

  return (
    <div>
      <h2 className="text-xl font-bold mb-2">Connections</h2>
      <p className="text-sm text-gray-600 mb-4">
        The sync calls these real URLs. Enter the Deltek and ADP base URLs
        (for example https://deltek-timekeeping.vercel.app) and the login for
        each side.
      </p>
      <form onSubmit={save} className="bg-white border rounded p-4 space-y-4 max-w-xl">
        <div>
          <h3 className="font-bold mb-3">Deltek</h3>
          <label className={label}>Base URL</label>
          <input
            className={field}
            value={s.deltekBaseUrl}
            onChange={(e) => setS({ ...s, deltekBaseUrl: e.target.value })}
            placeholder="https://deltek-timekeeping.vercel.app"
          />
          <label className={label + " mt-3"}>Username</label>
          <input
            className={field}
            value={s.deltekUser}
            onChange={(e) => setS({ ...s, deltekUser: e.target.value })}
          />
          <label className={label + " mt-3"}>Password</label>
          <input
            className={field}
            type="password"
            value={s.deltekPass}
            onChange={(e) => setS({ ...s, deltekPass: e.target.value })}
          />
        </div>
        <div>
          <h3 className="font-bold mb-3">ADP</h3>
          <label className={label}>Base URL</label>
          <input
            className={field}
            value={s.adpBaseUrl}
            onChange={(e) => setS({ ...s, adpBaseUrl: e.target.value })}
            placeholder="https://adp-payroll.vercel.app"
          />
          <label className={label + " mt-3"}>Username</label>
          <input
            className={field}
            value={s.adpUser}
            onChange={(e) => setS({ ...s, adpUser: e.target.value })}
          />
          <label className={label + " mt-3"}>Password</label>
          <input
            className={field}
            type="password"
            value={s.adpPass}
            onChange={(e) => setS({ ...s, adpPass: e.target.value })}
          />
        </div>
        <button
          type="submit"
          className="bg-blue-700 text-white px-4 py-2 rounded"
        >
          Save connections
        </button>
        {msg && <span className="text-sm text-gray-600 ml-3">{msg}</span>}
      </form>
    </div>
  );
}
