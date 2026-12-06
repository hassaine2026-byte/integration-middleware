"use client";

import { useEffect, useState } from "react";
import type { Xref } from "@/lib/types";

// Employee cross-reference: Deltek ID -> ADP associate ID. Editable.
// Tom (E-1004) starts missing; adding E-1004 -> A-1004 is part of the fix loop.
export default function XrefsPage() {
  const [rows, setRows] = useState<Xref[]>([]);
  const [deltekId, setDeltekId] = useState("");
  const [adpId, setAdpId] = useState("");
  const [msg, setMsg] = useState("");

  async function load() {
    const d = await fetch("/api/xrefs").then((r) => r.json());
    setRows(Array.isArray(d) ? d : []);
  }
  useEffect(() => {
    load();
  }, []);

  async function saveOne(deltekId: string, adpAssociateId: string) {
    const res = await fetch("/api/xrefs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deltekId, adpAssociateId }),
    });
    if (res.ok) {
      setRows(await res.json());
      setMsg("Saved.");
    } else setMsg("Save failed.");
  }

  async function remove(deltekId: string) {
    const res = await fetch("/api/xrefs", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deltekId }),
    });
    if (res.ok) setRows(await res.json());
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!deltekId.trim() || !adpId.trim()) return;
    await saveOne(deltekId, adpId);
    setDeltekId("");
    setAdpId("");
  }

  return (
    <div>
      <h2 className="text-xl font-bold mb-2">Employee cross-reference</h2>
      <p className="text-sm text-gray-600 mb-4">
        Links each Deltek employee ID to the matching ADP associate ID. A line
        whose employee has no link fails the sync and is never sent to ADP.
        The middleware never guesses an associate ID.
      </p>
      <div className="bg-white border rounded p-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 border-b">
              <th className="py-2">Deltek ID</th>
              <th>ADP associate ID</th>
              <th></th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <XrefRow
                key={x.deltekId}
                x={x}
                onSave={saveOne}
                onRemove={remove}
              />
            ))}
          </tbody>
        </table>
        <form onSubmit={add} className="flex gap-2 mt-4">
          <input
            className="border rounded px-3 py-2 w-32"
            placeholder="Deltek, e.g. E-1004"
            value={deltekId}
            onChange={(e) => setDeltekId(e.target.value)}
          />
          <input
            className="border rounded px-3 py-2 w-32"
            placeholder="ADP, e.g. A-1004"
            value={adpId}
            onChange={(e) => setAdpId(e.target.value)}
          />
          <button
            type="submit"
            className="bg-blue-700 text-white px-4 py-2 rounded"
          >
            Add link
          </button>
          {msg && <span className="text-sm text-gray-600 self-center">{msg}</span>}
        </form>
      </div>
    </div>
  );
}

function XrefRow({
  x,
  onSave,
  onRemove,
}: {
  x: Xref;
  onSave: (deltekId: string, adpAssociateId: string) => void;
  onRemove: (deltekId: string) => void;
}) {
  const [adpId, setAdpId] = useState(x.adpAssociateId);
  return (
    <tr className="border-b">
      <td className="py-2 font-medium">{x.deltekId}</td>
      <td>
        <input
          className="border rounded px-2 py-1 w-24"
          value={adpId}
          onChange={(e) => setAdpId(e.target.value)}
        />
      </td>
      <td>
        <button
          className="text-blue-700 underline"
          onClick={() => onSave(x.deltekId, adpId)}
        >
          Save
        </button>
      </td>
      <td>
        <button
          className="text-red-700 underline"
          onClick={() => onRemove(x.deltekId)}
        >
          Delete
        </button>
      </td>
    </tr>
  );
}
