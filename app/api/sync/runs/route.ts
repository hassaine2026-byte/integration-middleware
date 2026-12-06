import { NextResponse } from "next/server";
import { readTable } from "@/lib/db";
import type { SyncRun } from "@/lib/types";

export const dynamic = "force-dynamic";

// GET /api/sync/runs - all runs, newest first.
export async function GET() {
  const rows = await readTable<SyncRun>("runs");
  return NextResponse.json(rows);
}
