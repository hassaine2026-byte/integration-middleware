// Data layer. Every route and the sync engine go through readTable and
// writeTable only. Two backends sit behind this one interface:
// - Blob backend when BLOB_READ_WRITE_TOKEN is set (used on Vercel).
// - In-memory store otherwise (module-level Map). The app keeps working
//   without a Blob token, including on Vercel; the memory store lives for
//   the life of this server instance and is seeded from lib/seed.ts on
//   first access.
// A Postgres backend can be added later behind the same interface.

import { list, put } from "@vercel/blob";

// One JSON file per table in Vercel Blob.
const BLOB_PREFIX = "integration-middleware/tables";

function useBlob(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

// ---- In-memory fallback (no Blob token) ----

const memoryTables = new Map<string, any[]>();
let memorySeeded = false;
let memorySeedPromise: Promise<void> | null = null;

function deepCopy<T>(rows: T[]): T[] {
  return JSON.parse(JSON.stringify(rows)) as T[];
}

// Seed the memory store from lib/seed.ts on first access. The seed data is
// copied in directly (not through seedAll/writeTable) so seeding can never
// recurse back into this function.
async function ensureMemorySeeded(): Promise<void> {
  if (memorySeeded) return;
  if (memorySeedPromise) return memorySeedPromise;
  memorySeedPromise = (async () => {
    const s = await import("./seed");
    memoryTables.set("settings", [s.defaultSettings()]);
    memoryTables.set("mappings", deepCopy(s.SEED_MAPPINGS));
    memoryTables.set("xrefs", deepCopy(s.SEED_XREFS));
    memoryTables.set("runs", []);
    memorySeeded = true;
  })();
  return memorySeedPromise;
}

// Read one table. Returns an empty array when the table does not exist yet.
export async function readTable<T = Record<string, unknown>>(
  name: string
): Promise<T[]> {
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
  await ensureMemorySeeded();
  return deepCopy((memoryTables.get(name) ?? []) as T[]);
}

// Save one table, replacing its whole contents.
export async function writeTable<T = Record<string, unknown>>(
  name: string,
  rows: T[]
): Promise<void> {
  if (useBlob()) {
    const key = `${BLOB_PREFIX}/${name}.json`;
    await put(key, JSON.stringify(rows, null, 2), {
      access: "public",
      addRandomSuffix: false,
      contentType: "application/json",
    });
    return;
  }
  await ensureMemorySeeded();
  memoryTables.set(name, deepCopy(rows));
}
