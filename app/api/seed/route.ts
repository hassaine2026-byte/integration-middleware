import { NextResponse } from "next/server";
import { seedAll } from "@/lib/seed";

export const dynamic = "force-dynamic";

// POST /api/seed - load the seed data. Idempotent: safe to run again.
export async function POST() {
  const counts = await seedAll();
  return NextResponse.json({ seeded: true, counts });
}
