import { NextResponse } from "next/server";
import { readTable, writeTable } from "@/lib/db";
import type { Xref } from "@/lib/types";

export const dynamic = "force-dynamic";

// GET /api/xrefs - all employee cross-references.
export async function GET() {
  const rows = await readTable<Xref>("xrefs");
  return NextResponse.json(rows);
}

// POST /api/xrefs - add or update one cross-reference.
// Body: { deltekId, adpAssociateId }
export async function POST(req: Request) {
  const body = (await req.json()) as Partial<Xref>;
  const deltekId = (body.deltekId || "").trim().toUpperCase();
  const adpAssociateId = (body.adpAssociateId || "").trim().toUpperCase();
  if (!deltekId || !adpAssociateId) {
    return NextResponse.json(
      { error: "deltekId and adpAssociateId are required." },
      { status: 400 }
    );
  }
  const rows = await readTable<Xref>("xrefs");
  const i = rows.findIndex((x) => x.deltekId === deltekId);
  if (i >= 0) rows[i] = { deltekId, adpAssociateId };
  else rows.push({ deltekId, adpAssociateId });
  await writeTable("xrefs", rows);
  return NextResponse.json(rows);
}

// DELETE /api/xrefs - remove one cross-reference. Body: { deltekId }
export async function DELETE(req: Request) {
  const body = (await req.json()) as Partial<Xref>;
  const deltekId = (body.deltekId || "").trim().toUpperCase();
  const rows = await readTable<Xref>("xrefs");
  const next = rows.filter((x) => x.deltekId !== deltekId);
  await writeTable("xrefs", next);
  return NextResponse.json(next);
}
