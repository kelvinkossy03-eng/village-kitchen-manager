import { NextResponse } from "next/server";
import { query } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  try {
    const result = await query<{ now: Date; branches: string[] }>(
      "SELECT now() AS now, COALESCE((SELECT array_agg(id ORDER BY id) FROM branches), ARRAY[]::text[]) AS branches",
    );
    return NextResponse.json({ configured: true, connected: true, checkedAt: result.rows[0].now, branches: result.rows[0].branches });
  } catch {
    return NextResponse.json({ configured: Boolean(process.env.DATABASE_URL), connected: false, error: "PostgreSQL is not configured or the schema has not been applied." }, { status: 503 });
  }
}
