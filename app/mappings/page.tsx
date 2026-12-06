"use client";

import { useEffect, useState } from "react";
import type { Mapping } from "@/lib/types";

// Paycode mapping table. Editable: add a row or change the ADP paycode.
// TRV starts unmapped; adding TRV -> TRVL is part of the fix loop.
export default function MappingsPage() {
  const [rows, setRows] = useState<Mapping[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [msg, setMsg] = useState("");

  async function load() {
    const d = await fetch("/api/mappings").then((r) => r.json());
    setRows(Array.isArray(d) ? d : []);
  }
  useEffect(() => {
    load();
  }, []);

  async function saveOne(deltekPaycode: string, adpPaycode: string) {
    const res = await fetch("/api/mappings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deltekPaycode, adpPaycode }),
    });
    if (res.ok) {
      setRows(await res.json());
      setMsg("Saved.");
    } else setMsg("Save failed.");
  }

  async function remove(deltekPaycode: string) {
    const res = await fetch("/api/mappings", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deltekPaycode }),
    });
    if (res.ok) setRows(await res.json());
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!from.trim() || !to.trim()) return;
    await saveOne(from, to);
    setFrom("");
    setTo("");
  }

  return (
    <div>
      <h2 className="text-xl font-bold mb-2">Paycode mapping</h2>
      <p className="text-sm text-gray-600 mb-4">
        Each Deltek pay type maps to one ADP paycode. A line whose pay type
        has no mapping fails the sync and is never sent to ADP.
      </p>
      <div className="bg-white border rounded p-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 border-b">
              <th className="py-2">Deltek pay type</th>
              <th>ADP paycode</th>
              <th></th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <MappingRow
                key={m.deltekPaycode}
                m={m}
                onSave={saveOne}
                onRemove={remove}
              />
            ))}
          </tbody>
        </table>
        <form onSubmit={add} className="flex gap-2 mt-4">
          <input
            className="border rounded px-3 py-2 w-32"
            placeholder="Deltek, e.g. TRV"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <input
            className="border rounded px-3 py-2 w-32"
            placeholder="ADP, e.g. TRVL"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
          <button
            type="submit"
            className="bg-blue-700 text-white px-4 py-2 rounded"
          >
            Add mapping
          </button>
          {msg && <span className="text-sm text-gray-600 self-center">{msg}</span>}
        </form>
      </div>
    </div>
  );
}

function MappingRow({
  m,
  onSave,
  onRemove,
}: {
  m: Mapping;
  onSave: (from: string, to: string) => void;
  onRemove: (from: string) => void;
}) {
  const [to, setTo] = useState(m.adpPaycode);
  return (
    <tr className="border-b">
      <td className="py-2 font-medium">{m.deltekPaycode}</td>
      <td>
        <input
          className="border rounded px-2 py-1 w-24"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
      </td>
      <td>
        <button
          className="text-blue-700 underline"
          onClick={() => onSave(m.deltekPaycode, to)}
        >
          Save
        </button>
      </td>
      <td>
        <button
          className="text-red-700 underline"
          onClick={() => onRemove(m.deltekPaycode)}
        >
          Delete
        </button>
      </td>
    </tr>
  );
}
