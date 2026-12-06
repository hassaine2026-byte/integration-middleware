import { NextResponse } from "next/server";
import { readTable } from "@/lib/db";
import type { SyncRun } from "@/lib/types";

export const dynamic = "force-dynamic";

// GET /api/sync/runs/:id - one run with its full log and per-line results.
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const rows = await readTable<SyncRun>("runs");
  const run = rows.find((r) => r.id === id);
  if (!run) {
    return NextResponse.json({ error: "Run not found." }, { status: 404 });
  }
  return NextResponse.json(run);
}
