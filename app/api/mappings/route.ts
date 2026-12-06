import { NextResponse } from "next/server";
import { readTable, writeTable } from "@/lib/db";
import type { Mapping } from "@/lib/types";

export const dynamic = "force-dynamic";

// GET /api/mappings - all paycode mappings.
export async function GET() {
  const rows = await readTable<Mapping>("mappings");
  return NextResponse.json(rows);
}

// POST /api/mappings - add or update one mapping.
// Body: { deltekPaycode, adpPaycode }
export async function POST(req: Request) {
  const body = (await req.json()) as Partial<Mapping>;
  const deltekPaycode = (body.deltekPaycode || "").trim().toUpperCase();
  const adpPaycode = (body.adpPaycode || "").trim().toUpperCase();
  if (!deltekPaycode || !adpPaycode) {
    return NextResponse.json(
      { error: "deltekPaycode and adpPaycode are required." },
      { status: 400 }
    );
  }
  const rows = await readTable<Mapping>("mappings");
  const i = rows.findIndex((m) => m.deltekPaycode === deltekPaycode);
  if (i >= 0) rows[i] = { deltekPaycode, adpPaycode };
  else rows.push({ deltekPaycode, adpPaycode });
  await writeTable("mappings", rows);
  return NextResponse.json(rows);
}

// DELETE /api/mappings - remove one mapping. Body: { deltekPaycode }
export async function DELETE(req: Request) {
  const body = (await req.json()) as Partial<Mapping>;
  const deltekPaycode = (body.deltekPaycode || "").trim().toUpperCase();
  const rows = await readTable<Mapping>("mappings");
  const next = rows.filter((m) => m.deltekPaycode !== deltekPaycode);
  await writeTable("mappings", next);
  return NextResponse.json(next);
}
