import { NextResponse } from "next/server";
import { runSync } from "@/lib/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST /api/sync/run - run a full sync: Deltek -> map -> xref -> ADP.
export async function POST() {
  const run = await runSync("sync");
  return NextResponse.json(run);
}
