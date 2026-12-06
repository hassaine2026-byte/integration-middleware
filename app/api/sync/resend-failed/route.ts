import { NextResponse } from "next/server";
import { runSync } from "@/lib/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST /api/sync/resend-failed - send only the lines that failed last run.
// Lines already sent are never resent.
export async function POST() {
  const run = await runSync("resend");
  return NextResponse.json(run);
}
