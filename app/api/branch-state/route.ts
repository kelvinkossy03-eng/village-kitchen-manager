import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireAppSession } from "@/lib/postgres-auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const session = await requireAppSession(request);
    if (!session) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    const requested = new URL(request.url).searchParams.get("branchId");
    const branchId = session.role === "Director" ? requested : session.branchId;
    if (!branchId || !["village-kitchen-1", "village-kitchen-2"].includes(branchId)) {
      return NextResponse.json({ error: "Choose a valid restaurant branch." }, { status: 400 });
    }
    if (session.role === "Waiter" && requested && requested !== session.branchId) {
      return NextResponse.json({ error: "You cannot access another branch." }, { status: 403 });
    }
    const result = await query<{ state: unknown; revision: string }>(
      "SELECT state, revision FROM branch_state WHERE branch_id=$1",
      [branchId],
    );
    return NextResponse.json({
      branchId,
      state: result.rows[0]?.state ?? null,
      revision: result.rows[0]?.revision ?? null,
    });
  } catch {
    return NextResponse.json({ error: "Database is not configured or unavailable." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  try {
    const session = await requireAppSession(request);
    if (!session) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
    if (session.role === "Waiter") {
      return NextResponse.json({ error: "Waiters cannot replace branch records in bulk." }, { status: 403 });
    }
    const body = await request.json();
    const branchId = session.role === "Director" ? String(body.branchId || "") : session.branchId;
    const state = body.state;
    if (!branchId || !["village-kitchen-1", "village-kitchen-2"].includes(branchId) ||
        !state || typeof state !== "object" || Array.isArray(state)) {
      return NextResponse.json({ error: "Invalid branch data." }, { status: 400 });
    }
    const json = JSON.stringify(state);
    if (json.length > 2_000_000) return NextResponse.json({ error: "Branch data is too large." }, { status: 413 });
    const result = await query<{ revision: string }>(
      `INSERT INTO branch_state (branch_id,state,revision,updated_by,updated_at)
       VALUES ($1,$2::jsonb,1,$3,now())
       ON CONFLICT (branch_id) DO UPDATE SET
         state=EXCLUDED.state, revision=branch_state.revision+1,
         updated_by=EXCLUDED.updated_by, updated_at=now()
       RETURNING revision`,
      [branchId, json, session.id],
    );
    await query(
      "INSERT INTO audit_logs (actor_id,branch_id,action,entity_type,entity_id,details) VALUES ($1,$2,'branch_state_saved','branch_state',$2,$3::jsonb)",
      [session.id, branchId, JSON.stringify({ revision: result.rows[0].revision })],
    );
    return NextResponse.json({ success: true, revision: result.rows[0].revision });
  } catch {
    return NextResponse.json({ error: "Could not save branch data. Check the database connection and schema." }, { status: 503 });
  }
}
