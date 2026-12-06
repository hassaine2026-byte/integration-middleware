// Data layer. Every route and the sync engine go through readTable and
// writeTable only. Two backends sit behind this one interface:
// - Blob backend when BLOB_READ_WRITE_TOKEN is set (used on Vercel).
// - Local JSON files under data/tables/ otherwise (local dev only).
// A Postgres backend can be added later behind the same interface.

import { promises as fs } from "fs";
import path from "path";
import { list, put } from "@vercel/blob";

// One JSON file per table in Vercel Blob.
const BLOB_PREFIX = "integration-middleware/tables";

// Local JSON files live here.
const LOCAL_DIR = path.join(process.cwd(), "data", "tables");

function useBlob(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function failIfVercelWithoutToken(): void {
  // On Vercel the Blob token is required. Fail loudly, never fall back.
  if (process.env.VERCEL === "1" && !process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error(
      "BLOB_READ_WRITE_TOKEN is required on Vercel. Connect the Blob store to this project."
    );
  }
}

// Read one table. Returns an empty array when the table does not exist yet.
export async function readTable<T = Record<string, unknown>>(
  name: string
): Promise<T[]> {
  failIfVercelWithoutToken();
  if (useBlob()) {
    const key = `${BLOB_PREFIX}/${name}.json`;
    const { blobs } = await list({ prefix: key });
    const match = blobs.find((b) => b.pathname === key);
    if (!match) return [];
    const res = await fetch(match.url, { cache: "no-store" });
    if (!res.ok) return [];
    const data = (await res.json()) as T[];
    return Array.isArray(data) ? data : [];
  }
  const file = path.join(LOCAL_DIR, `${name}.json`);
  try {
    const raw = await fs.readFile(file, "utf-8");
    const data = JSON.parse(raw) as T[];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

// Save one table, replacing its whole contents.
export async function writeTable<T = Record<string, unknown>>(
  name: string,
  rows: T[]
): Promise<void> {
  failIfVercelWithoutToken();
  if (useBlob()) {
    const key = `${BLOB_PREFIX}/${name}.json`;
    await put(key, JSON.stringify(rows, null, 2), {
      access: "public",
      addRandomSuffix: false,
      contentType: "application/json",
    });
    return;
  }
  await fs.mkdir(LOCAL_DIR, { recursive: true });
  const file = path.join(LOCAL_DIR, `${name}.json`);
  await fs.writeFile(file, JSON.stringify(rows, null, 2), "utf-8");
}
