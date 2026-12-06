import { NextResponse } from "next/server";
import { seedAll } from "@/lib/seed";

export const dynamic = "force-dynamic";

// POST /api/reset - restore the middleware tables to the seed data.
// This only touches this app's tables. It does not touch Deltek or ADP.
export async function POST() {
  const counts = await seedAll();
  return NextResponse.json({ reset: true, counts });
}
