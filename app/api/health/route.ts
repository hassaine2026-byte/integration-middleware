import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// GET /api/health - quick liveness check.
export async function GET() {
  return NextResponse.json({
    ok: true,
    app: "integration-middleware",
    time: new Date().toISOString(),
  });
}
