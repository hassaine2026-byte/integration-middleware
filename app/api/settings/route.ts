import { NextResponse } from "next/server";
import { readTable, writeTable } from "@/lib/db";
import { defaultSettings } from "@/lib/seed";
import type { Settings } from "@/lib/types";

export const dynamic = "force-dynamic";

// GET /api/settings - current connection settings (no password masking here;
// this is a sample-data app with no real secrets in it).
export async function GET() {
  const rows = await readTable<Settings>("settings");
  return NextResponse.json(rows[0] || defaultSettings(), { headers: { "Cache-Control": "no-store" } });
}

// POST /api/settings - save connection settings and switches.
export async function POST(req: Request) {
  const body = (await req.json()) as Partial<Settings>;
  const current = (await readTable<Settings>("settings"))[0] || defaultSettings();
  const next: Settings = {
    deltekBaseUrl: body.deltekBaseUrl ?? current.deltekBaseUrl,
    deltekUser: body.deltekUser ?? current.deltekUser,
    deltekPass: body.deltekPass ?? current.deltekPass,
    adpBaseUrl: body.adpBaseUrl ?? current.adpBaseUrl,
    adpUser: body.adpUser ?? current.adpUser,
    adpPass: body.adpPass ?? current.adpPass,
    simulateExpiredToken:
      body.simulateExpiredToken ?? current.simulateExpiredToken,
    simulateAdpOutage: body.simulateAdpOutage ?? current.simulateAdpOutage,
  };
  await writeTable("settings", [next]);
  return NextResponse.json(next, { headers: { "Cache-Control": "no-store" } });
}
